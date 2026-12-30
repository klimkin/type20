import { type NonEmpty, integerInRange, checkShape, describeInput } from "./identity";
import type { ThingPart,DataEntry } from "./document";
import { Scope, scriptBindings, nestedNamespace, UninitializedProcedureLocal, read, key, checkTest, absent, compareText, present, type Test, type Text, type Target, type Selection, type ParameterBinding } from "./expressions";
import { renderEffects, renderScript, type Procedure, type Effects } from "./effects";

// Raw IDs accepted by Classic, in evaluation order (docs/simulator.md).
export const phases = ["First", "PreLevel", "Level", "PostLevel", "PreAttr", "Attr", "PostAttr", "Final", "Validation", "Render"] as const;
export type Phase = typeof phases[number];
export type Schedule = { phase: Phase; priority?: number };
export const procedureCalls = (body: string) => Array.from(body.matchAll(/^\s*call\s+(\w+)/gim), match => match[1]!);
export const callsProcedure = (body: string) => procedureCalls(body).length > 0;
export type Options = { index?: number; leadingNewline?: boolean; explicitIndex?: boolean };
export type Program =
  | { kind: "run"; stage: Schedule; body: Effects; options: Options }
  | { kind: "require"; message: string; test: Test }
  | { kind: "prerequisite" | "validate"; message: string; tests: readonly Test[]; index?: number; summary?: string; priority?: number };

function checkPriority(priority?: number) {
  if (priority !== undefined && !Number.isSafeInteger(priority)) throw Error("Expected an integer priority, received " + describeInput(priority));
}

export function checkSchedule(stage: Schedule) {
  checkShape(stage, { phase: "string", priority: "value?" }, "Script stage");
  if (!phases.includes(stage.phase)) throw Error("Unknown script phase: " + stage.phase);
  checkPriority(stage.priority);
}

export function at(stage: Schedule,body: Effects,options: Options = {}): Program {
  checkSchedule(stage);
  checkShape(options, { index: "value?", leadingNewline: "boolean?", explicitIndex: "boolean?" }, "Script");
  return { kind: "run",stage,body,options };
}
export const requireThat = (message: string,test: Test): Program => ({ kind: "require",message,test });
export const prerequisite = <T extends Test[]>(message: string,...tests: NonEmpty<T>): Program => ({ kind: "prerequisite",message,tests });
export function validate<const T extends readonly Test[]>(message: string,tests: NonEmpty<T>,options: { index?: number; summary?: string; priority?: number } = {}): Program {
  checkShape(options, { index: "value?", summary: "string?", priority: "value?" }, "Validation");
  checkPriority(options.priority);
  return { kind: "validate",message,tests,...options };
}
export const required = (field: Selection,message: string,...unless: Test[]) =>
  validate(message,[...unless,present(field.selected)]);
export function distinct(fields: readonly Selection[],name: (pick: Target) => Text,
  message: (first: number,second: number) => string,options: {
    sequential?: boolean; unless?: (first: number,second: number) => readonly Test[];
  } = {}) {
  checkShape(options, { sequential: "boolean?", unless: "function?" }, "Distinct choices");
  const { sequential, unless } = options;
  const rules: Program[] = [];
  fields.forEach((b,j) => fields.slice(0,j).forEach((a,i) => {
    rules.push(validate(message(i,j),[
      ...(unless?.(i,j) ?? []),
      ...(sequential ? [] : [absent(a.selected)]),absent(b.selected),
      present(compareText(name(a.chosen),name(b.chosen))),
    ]));
  }));
  return rules;
}

function checkProgram(rule: Program) {
  if (!rule || typeof rule !== "object") throw Error("Expected a program, received " + describeInput(rule));
  if (!["run", "require", "prerequisite", "validate"].includes(rule.kind))
    throw Error("Unknown program kind, received " + describeInput(rule.kind));
  if (rule.kind === "run") {
    checkShape(rule, { kind: "string", stage: "value", body: "array", options: "value" }, "Program");
    at(rule.stage, rule.body, rule.options);
  } else if (rule.kind === "require") {
    checkShape(rule, { kind: "string", message: "string", test: "value" }, "Prerequisite program");
  } else {
    checkShape(rule, { kind: "string", message: "string", tests: "array", index: "value?", summary: "string?", priority: "value?" },
      "Validation program");
    checkPriority(rule.priority);
  }
}

function indices(explicit: (number | undefined)[]) {
  const used = new Set<number>();
  for (const id of explicit) {
    if (id === undefined) continue;
    if (!integerInRange(id, 1) || used.has(id)) throw Error("Invalid or duplicate script index: "+id);
    used.add(id);
  }
  let next = 1;
  return (id?: number) => {
    if (id !== undefined) return id;
    while (used.has(next)) next++;
    return next++;
  };
}

export type Evaluation = Extract<ThingPart,readonly ["eval",...unknown[]]>;

// Sharing is decided after records have been assembled. Keep the source
// for that decision without adding compiler metadata to the XML tuples.
const evaluationBodies = new WeakMap<Evaluation,Effects>();

export function compilePrograms(programs: readonly Program[]): ThingPart[] {
  for (const rule of programs) checkProgram(rule);
  const evaluation = indices(programs.map(p => p.kind === "run" ? p.options.index : undefined));
  const validation = indices(programs.map(p => p.kind === "validate" ? p.index : undefined));
  return programs.map((rule): ThingPart => {
    if (rule.kind === "run") {
      const id = evaluation(rule.options.index);
      const timing = { ...rule.stage,...(id !== 1 || rule.options.index || rule.options.explicitIndex ? { index: id } : {}) };
      const effects = rule.body;
      const { scope, code } = renderScript(effects,"eval");
      const body = (rule.options.leadingNewline ? "\n" : "") + code;
      const script: Evaluation = ["eval",timing,body];
      evaluationBodies.set(script,effects);
      return scope.remember(script);
    }
    const s = new Scope(({ require:"exprreq", prerequisite:"validate", validate:"evalrule" } as const)[rule.kind]);
    const { message } = rule;
    if (typeof message !== "string" || !message.trim())
      throw Error(rule.kind === "validate" ? "Empty validation message" : "Empty prerequisite message");
    if (rule.kind === "require") {
      checkTest(rule.test, "Prerequisite condition");
      const { setup, code } = s.prepare(() => read(rule.test,s));
      if (setup.length)
        return ["prereq",{ message },["validate",{},[...setup, `validif (${code})`].join("\n")]];
      return ["exprreq",{ message },code];
    }
    if (!rule.tests.length) throw Error("Empty validation: "+message);
    for (const condition of rule.tests) checkTest(condition, "Validation condition");
    const code = rule.tests.map(t => s.statement(() => `validif (${read(t,s)})`)).join("\n");
    if (rule.kind === "prerequisite") return ["prereq",{ message },["validate",{},code]];
    const index = validation(rule.index);
    return ["evalrule",{ phase: "Validation",...(rule.priority !== undefined && { priority: rule.priority }),
      ...(index !== 1 && { index }),message,...(rule.summary && { summary: rule.summary }) },code];
  });
}

type ProcedureEntry = Extract<DataEntry,readonly ["procedure",...unknown[]]>;

function declarations(body: string) {
  return Array.from(body.matchAll(/^[ \t]*var[ \t]+(\w+)[ \t]+as[ \t]+(?:number|string)\s*$/gim), match => match[1]!);
}

function freshInput(binding: ParameterBinding, code: string) {
  return !binding.referenced && binding.assignments > 0 &&
    binding.assignments === procedureCalls(code).filter(call => binding.owners.has(call.toLowerCase())).length;
}

// Through a wrapper, one common owner does not imply every result is
// shared intentionally. Accept one repeated owner or independent inputs.
function canShare(binding: ParameterBinding, code: string, target: ProcedureEntry, other?: ParameterBinding) {
  const id = target[1].id.toLowerCase();
  if (!other || other.owners.has(id)) return binding.owners.has(id);
  if (binding.kind !== other.kind) return false;
  if (binding.owners.size === 1 && other.owners.size === 1 && other.owners.has([...binding.owners.keys()][0]!))
    return true;
  return freshInput(binding,code) && freshInput(other,target[2]);
}

// Resolve across the whole output, including procedures defined in other
// catalogs. A call into a separately installed file has no body to inspect.
export function checkProcedureCalls(entries: readonly DataEntry[]) {
  const definitions = new Map<string,ProcedureEntry>();
  for (const entry of entries) if (entry[0] === "procedure") definitions.set(entry[1].id.toLowerCase(),entry);
  const complete = new Set<ProcedureEntry>();
  const path: ProcedureEntry[] = [];
  function visit(entry: ProcedureEntry) {
    if (complete.has(entry)) return;
    const start = path.indexOf(entry);
    if (start !== -1)
      throw Error("Recursive procedure call " + [...path.slice(start),entry].map(p => p[1].id).join(" -> "));
    path.push(entry);
    for (const call of procedureCalls(entry[2])) {
      const target = definitions.get(call.toLowerCase());
      if (!target) continue;
      visit(target);
      // Even a parameter omitted from a callable's signature can leak
      // through matching declarations in two adjacent procedure bodies.
      const nested = scriptBindings.get(target);
      for (const [key, binding] of scriptBindings.get(entry) ?? []) {
        const other = nested?.get(key);
        if (other?.name === binding.name && !canShare(binding,entry[2],target,other))
          throw Error(`Procedures ${entry[1].id} and ${target[1].id} share parameter ${binding.name}. Rename one parameter.`);
      }
    }
    path.pop();
    complete.add(entry);
  }
  for (const entry of definitions.values()) visit(entry);
  // Classic resolves both the call and the shared variable by exact
  // spelling. Check all script locations, including form controls.
  function check(node: readonly unknown[]) {
    for (const child of node.slice(2)) {
      if (Array.isArray(child)) check(child);
      if (typeof child !== "string") continue;
      for (const call of procedureCalls(child)) {
        const target = definitions.get(call.toLowerCase());
        if (!target) continue;
        const id = target[1].id;
        if (id !== call) throw Error(`Procedure ${call} must be called as ${id}.`);
        const caller = scriptBindings.get(node);
        const callee = scriptBindings.get(target);
        // Without a signature on either side a case difference can
        // simply mean two independent locals, as it does in Classic.
        if (!caller && !callee) continue;
        const locals = declarations(child);
        const names = declarations(target[2]);
        for (const name of names) {
          const key = name.toLowerCase();
          const binding = caller?.get(key);
          if (caller && locals.includes(name) && !binding)
            throw Error(`Private local ${name} would be shared with procedure ${id}. Rename the local.`);
          // Classic exchanges all matching variables, including those a
          // procedure declares solely to call another procedure.
          const other = callee?.get(key);
          if (binding?.name === name && !canShare(binding,child,target,other))
            throw Error(`Parameter ${name} of ${[...binding.owners.values()].join(" and ")} would be shared with ${id}. Rename it or use separate scripts.`);
          // Only public parameters participate in spelling checks.
          if (callee && !other?.owners.has(id.toLowerCase())) continue;
          if (locals.includes(name)) continue;
          const argument = caller ? binding?.owners.has(id.toLowerCase()) && binding.name
            : locals.find(local => local.toLowerCase() === key);
          if (argument && !names.includes(argument))
            throw Error(`Procedure ${id} expects parameter ${name}, received ${argument}.`);
        }
      }
    }
  }
  if (definitions.size) for (const entry of entries) check(entry);
}

export function compileProcedure(p: Procedure & { shared?: string }): ProcedureEntry {
  return renderProcedure(p, "script");
}

function renderProcedure(p: Procedure & { shared?: string }, caller: "script" | "stub"): ProcedureEntry {
  checkShape(p, { id: "string", context: "string", body: "array", shared: "string?" }, "Procedure");
  if (p.context !== "pick" && p.context !== "label")
    throw Error("Unknown procedure context, received " + describeInput(p.context));
  const id = key(p.id);
  const kind = p.context === "label" ? "label" : "procedure";
  const scope = new Scope(kind, id, caller === "stub" ? "" : undefined);
  let code = renderEffects(p.body, scope);
  // The sharing checks below assume one exact spelling per binding.
  scope.checkParameterSpelling();
  const calls = procedureCalls(code);
  // A sibling input is safe only if every call supplies it. Include
  // calls made through a second, incomplete callable signature.
  for (const { name, owners, assignments } of scope.parameters.values()) {
    if (owners.size === 1) continue;
    const users = calls.flatMap(call => owners.get(call.toLowerCase()) ?? []);
    if (owners.has(id.toLowerCase()) || !users.length)
      throw Error(`Procedures ${[...owners.values()].join(" and ")} share parameter ${name}. Rename one parameter.`);
    if (assignments !== users.length)
      throw Error(`Procedure ${id} must supply ${name} on every call to ${[...new Set(users)].join(" and ")}.`);
  }
  if (calls.length) {
    // Leaf procedures can reuse the same short names. A procedure
    // that calls another needs names disjoint from all its callees.
    const namespace = nestedNamespace(id);
    for (const callee of calls) {
      if (callee.toLowerCase() === id.toLowerCase()) throw Error("Recursive procedure call " + id);
      if (namespace === nestedNamespace(callee))
        throw Error("Private name collision between procedures " + id + " and " + callee + ". Rename one procedure.");
    }
    code = renderEffects(p.body, new Scope(kind, id, namespace));
  }
  const entry: ProcedureEntry = ["procedure",{ id,...(p.context === "label" ? { scripttype: "label" } : { context: "pick" }) },code];
  return scope.remember(entry);
}

export function compileSharedEvaluation(id: string, script: Evaluation) {
  const body = evaluationBodies.get(script);
  if (!body) return;
  let procedure;
  try {
    // Extraction replaces the entire script with a call. Its caller
    // declares no variables, so the original names are already private.
    procedure = renderProcedure({ id, context: "pick", body }, "stub");
  } catch (error) {
    // Inline evaluations start with fresh locals. A procedure can retain
    // them across calls, so relying on that initial value prevents sharing.
    if (error instanceof UninitializedProcedureLocal) return;
    throw error;
  }
  const [tag,attributes,code] = procedure;
  // Preserve the caller's optional leading newline. If the script would
  // otherwise change in procedure context, leave the evaluations inline.
  if (code === script[2] || "\n"+code === script[2]) return [tag,attributes,script[2]] as const;
}

export const scheduled = (phase: Phase,priority: number,body: Effects,index?: number) =>
  at({ phase,priority },body,index === undefined ? { explicitIndex: true } : { index });

// Explicit programs can access a selected pick without a DSL input handle.
// A test of ischosen alone is safe even when the menu is empty.
export function collectMenuReads(programs: readonly Program[], fields: Set<string>) {
  for (const program of programs) {
    checkProgram(program);
    if (program.kind !== "run") continue;
    renderScript(program.body,"eval",fields);
  }
}

export function guarded(programs: readonly Program[],guards: Effects): Program[] {
  for (const rule of programs) checkProgram(rule);
  return programs.map(p => p.kind === "run" ? { ...p,body: [...guards,...p.body] } : p);
}

// Classic rejects large scripts near 64 branches. Keep each action with its locals.
function batches(phase: Phase,priority: number,blocks: Effects[],guards: Effects) {
  const programs: Program[] = [];
  let batch: Effects = [],conditions = 0;
  const cost = (body: Effects) => renderEffects(body).match(/^ *(?:else)?if *\(/gm)?.length ?? 0;
  const limit = 60-cost(guards);
  function flush() {
    programs.push(scheduled(phase,priority++,[...guards,...batch]));
    batch = [];
    conditions = 0;
  }
  for (const block of blocks) {
    const size = cost(block);
    if (size > limit) throw Error("Too many conditions in a single action");
    if (conditions+size > limit) flush();
    batch = [...batch,...block];
    conditions += size;
  }
  if (batch.length) flush();
  return programs;
}

// A logical priority can expand to several scripts. Parallel entries may
// share a start, but the next logical priority must follow the longest run.
export class BatchSchedule {
  private readonly groups = new Map<string, Map<number, Schedule[][]>>();

  emit(phase: Phase, priority: number, blocks: Effects[], guards: Effects) {
    const programs = batches(phase, priority, blocks, guards);
    const groups = this.groups.get(phase) ?? new Map<number, Schedule[][]>();
    const runs = groups.get(priority) ?? [];
    runs.push(programs.flatMap(p => p.kind === "run" ? [p.stage] : []));
    groups.set(priority, runs);
    this.groups.set(phase, groups);
    return programs;
  }

  finish() {
    const moved = new Map<string, number>();
    for (const [phase, groups] of this.groups) {
      let next = -Infinity;
      for (const [priority, runs] of [...groups].sort(([a], [b]) => a - b)) {
        const start = Math.max(next, priority);
        if (start !== priority) moved.set(phase + "/" + priority, start);
        for (const stages of runs) {
          stages.forEach((stage, i) => { stage.priority = start + i; });
          next = Math.max(next, start + stages.length);
        }
      }
    }
    return moved;
  }
}
