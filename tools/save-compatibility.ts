import { argumentsFor } from "./arguments";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { companion, compile, type Input } from "../src/herolab";
import { savedState } from "../src/compiler/saved-state";
import { spellPlan } from "../src/pf1/spells";
import { purchaseRanges } from "../src/pf1/bonus-items/ranges";
import { poolPlan } from "../src/pf1/pool-plan";
import { textSlots } from "../src/pf1/adjustment-entries";
import { Analysis, analyzeAdjustment } from "../src/pf1/analysis";
import { inspect, type Action, type Control } from "../src/adjustment/nodes";
import type { CatalogRecord } from "../src/compiler/records";
import { compilePrograms, type Program } from "../src/compiler/program";
import { expandEvaluations, parseXml, type Element } from "./xml";

// Keep one entry per persisted identity or slot. Labels, script priorities
// and default amounts can change without reinterpreting an existing save.
type Layout = Record<string, string>;
export type Snapshot = Record<string, Layout>;

type Role = [operation: string, slots: string, amount: string];

// Read the predicate tree before the compiler replaces any/all with
// numbered variables. Keep each input tied to its position in the expression.
// Keep the ordering used by saved snapshots independent of the host locale.
function compareBindings(a: readonly unknown[], b: readonly unknown[]) {
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

type Pattern = [expression: string, slots: number[]];

function pattern(value: unknown, inputs: readonly Control[], key = ""): Pattern {
  if (value === null || typeof value !== "object") return [JSON.stringify(value), []];
  const index = inputs.findIndex(input => input === value);
  if (index >= 0) return [inputs[index]!.kind, [index + 1]];
  if (Array.isArray(value)) {
    const parts = value.map(v => pattern(v, inputs));
    // The operands of any/all commute. Sort them together with their bindings.
    if (key === "terms") parts.sort(compareBindings);
    return ["[" + parts.map(([part]) => part).join(",") + "]", parts.flatMap(([, slots]) => slots)];
  }
  if (key === "minion" && "id" in value) return [String(value.id), []];
  if (key === "gizmo" && "entity" in value) return [String(value.entity), []];
  const fields: string[] = [], bindings: number[] = [];
  for (const [name, child] of Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) {
    // A leaf's enclosing blocks matter, their other effects do not.
    if (["kind", "effects", "displayName", "step", "initial"].includes(name)) continue;
    const [part, slots] = pattern(child, inputs, name);
    fields.push(name + "=" + part);
    bindings.push(...slots);
  }
  const kind = "kind" in value ? String(value.kind) : "";
  return [kind + "(" + fields.join(",") + ")", bindings];
}

function effectRoles(analysis: Analysis, inputs: readonly Control[]): Role[] {
  const roles: Role[] = [];
  // Analysis visits leaves in declaration order. Only number steps that
  // use these inputs, once per child even when a guard has several leaves.
  const positions = new Map<Action, Map<Action, number>>();
  for (const { owner, parents, action } of analysis.effects.values()) {
    const amount = "amount" in action && typeof action.amount === "number" ? action.amount : undefined;
    const effect = amount === undefined ? action : { ...action, amount: "#" };
    if (!pattern([...parents, effect], inputs)[1].length) continue;
    const path = parents.map((block, i) => {
      if (block.kind !== "ordered") return block;
      const step = parents[i + 1] ?? action;
      const used = positions.get(block) ?? new Map<Action, number>();
      positions.set(block, used);
      if (!used.has(step)) used.set(step, used.size + 1);
      return { kind: block.kind, position: used.get(step) };
    });
    const [operation, slots] = pattern([...path, effect], inputs);
    const role = [owner.entry, owner.profile, operation].filter(Boolean).join(" / ");
    roles.push([role, slots.join(","), String(amount ?? "")]);
  }
  return roles;
}

function authoredRoles(layout: Layout, analysis: Analysis, inputs: readonly Control[],
  scripts: { setup?: readonly Program[]; programs?: readonly Program[] }) {
  // Render explicit programs in isolation. Scanning the whole generated
  // record here would count ordinary effects twice and expose temporary
  // variables from compound predicates as part of a saved binding.
  const explicit = [
    ...programRoles("setup", scripts.setup),
    ...programRoles("programs", scripts.programs),
  ];
  const menus = inputs.filter(input => input.kind === "choice" || input.kind === "definitionChoice");
  if (menus.length) {
    const roles = [...effectRoles(analysis, menus), ...explicit.flatMap(r => r.menu)];
    layout[analysis.id + "/menu roles"] = JSON.stringify(roles.sort(compareBindings));
  }
  const texts = inputs.filter(input => input.kind === "text");
  if (!texts.length) return;
  const roles = [...effectRoles(analysis, texts), ...explicit.flatMap(r => r.text)];
  texts.forEach(({ initial }, i) => {
    const field = textSlots[i]!;
    layout[analysis.id + "/text " + (i + 1)] = field;
    roles.push(["default", field, initial]);
  });
  layout[analysis.id + "/text roles"] = JSON.stringify(roles.sort(compareBindings));
}

// Use the compiler's indentation to keep enclosing tests and loops
// without making sibling order part of a saved input's identity.
function* scopedLines(script: string) {
  const parents: { indent: number; statement: string }[] = [];
  for (const line of script.split("\n")) {
    const statement = line.trimStart();
    if (!statement) continue;
    const indent = line.length - statement.length;
    while (parents.length && parents.at(-1)!.indent > indent) parents.pop();
    const prior = parents.at(-1)?.indent === indent ? parents.pop() : undefined;
    // Each alternative depends on all earlier tests in this chain failing.
    const branch = prior && /^else(?:if)?\b/.test(statement)
      ? prior.statement + " / " + statement : statement;
    parents.push({ indent, statement: branch });
    yield parents.map(p => p.statement).join(" / ");
  }
}

function references(owner: string, code: string, child = false) {
  const menu: Role[] = [], text: Role[] = [];
  const reference = /"[^"]*"|(?<![\w.])(root\.)?field\[(pChosen2?|usrChosen[12]|pSource|pDuration)\]\.(chosen|ischosen|text)\b/g;
  for (const line of scopedLines(code)) {
    const slots: string[] = [];
    let usesMenu = false, usesText = false;
    const operation = line.replace(reference, (match, root, field, access) => {
      if (!field || !!root !== child) return match;
      slots.push(field);
      if (access === "text") usesText = true;
      else usesMenu = true;
      return access;
    });
    if (!slots.length) continue;
    const amount = /[+-]= (-?\d+)$/.exec(operation)?.[1] ?? "";
    const role = owner + " " + operation.replace(/([+-]= )-?\d+$/, "$1#");
    // Preserve pairings when a single expression reads both kinds of input.
    const binding: Role = [role, slots.join(","), amount];
    if (usesMenu) menu.push(binding);
    if (usesText) text.push(binding);
  }
  return { menu, text };
}

function programRoles(channel: string, programs: readonly Program[] = []) {
  return compilePrograms(programs).map(part => {
    const code = part[0] === "prereq" ? part[2][2] : part[2];
    if (typeof code !== "string") throw Error("Expected a compiled program");
    return references(channel + "/" + part[0], code);
  });
}

// Native menus without DSL controls have only the emitted script to inspect.
function scriptRoles(thing: Element, records: Map<string, Element>) {
  const children = thing.all("bootstrap").map(b => records.get(b.attr("thing")));
  const roles: Role[] = [];
  for (const owner of new Set([thing, ...children])) {
    if (!owner) continue;
    for (const script of owner.walk()) {
      if (!["eval", "exprreq", "evalrule", "validate"].includes(script.tag)) continue;
      roles.push(...references(owner.attr("id") + "/" + script.tag, script.text, owner !== thing).menu);
    }
  }
  return roles;
}

// A changed amount alone is safe. A surviving amount moving between
// otherwise identical operations distinguishes a swap from reordered code.
function retainedRoles(previous: string, next: string) {
  const before: Role[] = JSON.parse(previous);
  const after: Role[] = JSON.parse(next);
  function take([role, slots, amount]: Role, exact: boolean) {
    const i = after.findIndex(([key, binding, value]) =>
      key === role && binding === slots && (!exact || value === amount));
    if (i < 0) return false;
    after.splice(i, 1);
    return true;
  }
  // Reserve exact matches first. Otherwise a changed amount can take
  // the only match for another occurrence of the same award.
  const unmatched = before.filter(role => !take(role, true));
  if (unmatched.some(([role, , amount]) => after.some(([key, , value]) => key === role && value === amount)))
    return false;
  return unmatched.every(role => take(role, false));
}

function controls(thing: Element, layout: Layout, records: Map<string, Element>) {
  const id = thing.attr("id");
  layout[id] = thing.attr("compset");
  const fields = new Map(thing.all("fieldval").map(f => [f.attr("field"), f.attr("value")]));
  for (const script of thing.all("eval")) {
    // Definition menus must initialize their criteria at run time.
    for (const [, field, value] of script.text.matchAll(/^field\[(pUsePicks2?|pCandExpr2?)\]\.(?:text|value) = (.+)$/gm))
      fields.set(field!, value!);
  }
  for (const tag of thing.all("tag")) {
    const group = tag.attr("group");
    const slot = /^ChooseSrc([12])$/.exec(group)?.[1];
    if (layout[id] === "Feat" && slot) {
      const filter = fields.get("usrCandid" + slot) ?? "";
      layout[id + "/menu " + slot] = [tag.attr("tag"), filter].join(" ").trim();
      continue;
    }
    if (group !== "Adjustment" && group !== "Adjust2nd") continue;
    const suffix = group === "Adjustment" ? "" : "2";
    const mode = fields.get("pUsePicks" + suffix) ?? "native";
    const filter = fields.get("pCandExpr" + suffix) ?? "";
    layout[id + "/menu " + (suffix || "1")] = [tag.attr("tag"), mode, filter].join(" ").trim();
  }
  if (layout[id + "/menu 1"] && !layout[id + "/menu roles"])
    layout[id + "/menu roles"] = JSON.stringify(scriptRoles(thing, records).sort(compareBindings));
  for (const [min, max] of [["pMinimum","pMaximum"], ["actUserMin","actUserMax"]] as const)
    if (fields.has(min) || fields.has(max)) layout[id + "/" + min] = fields.get(min) + ".." + fields.get(max);
  for (const child of thing.all("child")) layout[id + "/child"] = child.attr("entity");
  const instances = thing.all("bootstrap").flatMap(b => b.all("assignval")
    .filter(a => a.attr("field") === "abValue2").map(a => b.attr("thing") + "=" + a.attr("value")));
  if (instances.length) layout[id + "/activations"] = instances.join(" ");
}

function definitions(xml: string, layout: Layout) {
  const root = parseXml(xml);
  expandEvaluations(root);
  const records = new Map(root.all("thing").map(t => [t.attr("id"), t]));
  for (const thing of records.values()) controls(thing, layout, records);
  for (const entity of root.all("entity")) layout["entity/" + entity.attr("id")] = entity.attr("form");
  for (const parent of root.children) for (const portal of parent.all("portal")) {
    for (const menu of portal.children) {
      if (!menu.tag.startsWith("menu_") && menu.tag !== "incrementer") continue;
      const { field, component, usepicks } = menu.attributes;
      const criteria = menu.all("candidate").map(c => c.text);
      const options = menu.all("choice").map(c => c.attr("value"));
      layout[parent.attr("id") + "/" + portal.attr("id")] =
        [field, menu.tag, component, usepicks, ...criteria, ...options].filter(Boolean).join(" ");
    }
  }
}

export function saveLayout(input: Input): Layout {
  const layout: Layout = {};
  const xml = compile(input);

  // Read authored controls and packed cells before falling back to the
  // emitted script for native menus without declared controls.
  for (const rule of "kind" in input ? [input] : input) {
    if (rule.kind === "adjustment" && rule.inputs?.length)
      authoredRoles(layout, analyzeAdjustment(rule).analysis, inspect(rule.inputs), rule);
    if (rule.kind === "data" && "records" in rule && Array.isArray(rule.records)) {
      for (const { identity, analysis } of rule.records as CatalogRecord[]) {
        if (analysis instanceof Analysis && "inputs" in identity && Array.isArray(identity.inputs))
          authoredRoles(layout, analysis, identity.inputs, identity);
      }
    }
    if (rule.kind === "adjustment" && rule.editor && "labels" in rule.editor) {
      const { backing, empty } = savedState(rule.editor.labels.length);
      layout[rule.id + "/counters"] = JSON.stringify([backing.id, empty, ...rule.editor.labels]);
    }
    if (rule.kind === "data")
      for (const { id, min, max } of purchaseRanges(rule)) layout[id + "/purchase range"] = min + ".." + max;
    if (rule.kind !== "rows") continue;
    const plan = spellPlan(rule);
    layout[rule.id + "/keys"] = [plan.n, ...plan.checks.map(c => plan.targetCode(c.key) + "=" + c.key).sort(),
      ...plan.mods.map(m => plan.modifierCode(m.key) + "=" + m.key).sort()].join(" ");
    if (!plan.prefix) {
      // Each saved row carries a lifetime flag and a two-character pair.
      // A draw can offer the same pair with both lifetimes in any order.
      for (const { keys, flags } of plan.cases) for (const [i, flag] of Array.from(flags).entries()) {
        const pair = keys.slice(2 * i, 2 * i + 2);
        const lifetime = flag === "P" ? "persistent" : "consumable";
        layout[rule.id + "/row " + pair + " " + lifetime] = "allowed";
      }
      continue;
    }
    const { state, pools, choices, policy } = poolPlan(plan);
    choices.forEach((input,i) => { layout[rule.id + "/choice " + (i+1)] = input; });
    if (pools.some(p => p.consumable)) {
      layout[rule.id + "/activation policy"] = [
        policy.cost, policy.prepaid ? "activate" : "deactivate",
        policy.exclusive ? "exclusive" : "independent", policy.pause ? "pause" : "release",
      ].join(" ");
    }
    const { backing, empty } = state.layout;
    const offsets = [state.counts, state.status, state.spent].map(cell => cell.start + ":" + cell.count);
    layout[rule.id + "/storage"] = [backing.id, empty, state.codec.alphabet, state.statuses, ...offsets].join(" ");
    layout[rule.id + "/pools"] = pools.map(p => p.key + ":" + p.slot).join(" ");
  }
  definitions(xml, layout);
  const extra = companion(input);
  if (extra) definitions(compile(extra), layout);
  return layout;
}

export function incompatibilities(previous: Snapshot, next: Snapshot) {
  const errors: string[] = [];
  for (const [file, layout] of Object.entries(previous)) {
    if (!Object.hasOwn(next, file)) {
      errors.push(file + " is missing");
      continue;
    }
    for (const [slot, expected] of Object.entries(layout)) {
      const actual = next[file]![slot];
      if (slot.endsWith("/menu roles") || slot.endsWith("/text roles")) {
        // Only two text inputs or two menus with identical candidates
        // need their roles compared. Distinct menus identify themselves.
        const first = slot.replace(/roles$/, "1"), second = slot.replace(/roles$/, "2");
        const ambiguous = (entry: Layout) => !!entry[second] &&
          (slot.endsWith("/text roles") || entry[first] === entry[second]);
        if (!ambiguous(layout) && !ambiguous(next[file]!)) continue;
        if (actual && retainedRoles(expected, actual)) continue;
      }
      if (actual !== expected)
        errors.push(`${file} ${slot}: expected ${expected}, found ${actual ?? "missing"}`);
    }
  }
  return errors;
}

export async function currentSnapshot(): Promise<Snapshot> {
  const snapshot: Snapshot = {};
  for (const path of [...new Bun.Glob("{diagnostics,examples,rules}/**/*.ts").scanSync()].sort()) {
    const { default: rule }: { default?: Input } = await import(pathToFileURL(resolve(path)).href);
    if (rule) snapshot[path.replaceAll("\\", "/")] = saveLayout(rule);
  }
  return snapshot;
}

export const baseline = new URL("../verify/fixtures/save-layouts.json", import.meta.url);
if (import.meta.main) {
  const { values } = argumentsFor({ options: { write: { type: "boolean" } } });
  if (Bun.argv.length > 3) throw Error("Expected only --write or no options");
  const next = await currentSnapshot();
  if (values.write) {
    await Bun.write(baseline, JSON.stringify(next, null, 2) + "\n");
  } else {
    const errors = incompatibilities(await Bun.file(baseline).json(), next);
    if (errors.length) throw Error("Saved character compatibility failed\n" + errors.join("\n"));
    console.log("Saved character layouts verified");
  }
}
