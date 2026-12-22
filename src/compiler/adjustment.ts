import type {
  Action, Adjustment, Amount, Collection, Control, DefinitionChoice, Feature, Filter, Grant, Label,
  Gizmo, Minion, PickRef, Predicate, Prerequisite, Procedure, Stat, Step, ThingRef,
} from "../adjustment";
import { reserve, type Bootstrap, type Thing, type ThingPart } from "./document";
import { validateIdentity } from "./plan";
import { ownerEntity } from "./owner-form";
import { instances, parameter } from "./instances";
import { savedState } from "./saved-state";
import { isDeepStrictEqual } from "node:util";

const timing: Record<Step, [string, number]> = {
  selectForm: ["First", 50],
  beforeForm: ["First", 900],
  reach: ["Render", 1000],
  form: ["First", 1000],
  weight: ["PreLevel", 1000],
  gear: ["PreLevel", 11000],
  equipment: ["First", 20000],
  checks: ["PreLevel", 10000],
  damage: ["PreAttr", 10000],
  difficulty: ["PostAttr", 20000],
  enhancement: ["First", 10000],
  critical: ["Final", 50000],
  replaceType: ["PreLevel", 25000],
  extendType: ["PreLevel", 25050],
  presentation: ["Render", 99999999],
  actorSummary: ["Final", 999999],
  damageNote: ["Final", 20500],
  situational: ["Final", 25000],
};

function identifier(value: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value)) throw Error("Invalid identifier: " + value);
  return value;
}
function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw Error("Expected integer");
  return String(value);
}

function invoke(procedure: Procedure) {
  return "call " + identifier(procedure.id);
}

function tagName(filter: Filter) {
  return identifier(filter.group) + "." + identifier(filter.tag);
}

function query(from: Collection) {
  return (from.filters ?? []).map(filter => (filter.exclude ? "!" : "") + tagName(filter)).join(" & ");
}

function definitionQuery(input: DefinitionChoice) {
  const clauses = ["component." + identifier(input.component)];
  for (const [key, tags] of Object.entries(input.groups ?? {})) {
    if (!tags.length) throw Error("Empty definition filter");
    const terms = tags.map(tag => identifier(key) + "." + identifier(tag));
    clauses.push(terms.length === 1 ? terms[0]! : "(" + terms.join(" | ") + ")");
  }
  for (const { group, tag } of input.exclude ?? []) clauses.push("!" + identifier(group) + "." + identifier(tag));
  return clauses.join(" & ");
}

class Context {
  readonly fields: ThingPart[] = [];
  readonly tags: ThingPart[] = [];
  readonly guards: string[];
  readonly menuSetup: string[] = [];
  readonly actorSetup: { priority: number; body: string }[] = [];
  readonly bindings = new Map<Control, string>();
  scripts = new Map<Step, string[]>();
  member: PickRef | undefined;
  bootstrap: ThingRef | undefined;
  private sequences = 0;
  private tagChanges = 0;
  private numbers = 0;
  private conditions = 0;
  private parameterized = false;
  editor?: NonNullable<Adjustment["editor"]>;

  constructor(inputs: readonly Control[], id: string, parent?: Context, readonly minion?: Minion,
    readonly gizmo?: Gizmo) {
    if (parent) {
      this.guards = ["doneif (root.field[pIsOn].value = 0)"];
      for (const [input, field] of parent.bindings) {
        this.bindings.set(input, "root." + field);
        if (input.kind === "choice" || input.kind === "definitionChoice") this.guards.push(selectionGuard("root." + field));
      }
      return;
    }
    this.guards = ["doneif (field[pIsOn].value = 0)"];
    let menus = 0;
    let texts = 0;
    let hasCounter = false;
    for (const input of inputs) {
      if (this.bindings.has(input)) throw Error("Duplicate input");
      if (input.kind === "text") {
        const field = ["pSource", "pDuration"][texts++];
        if (!field) throw Error("Only two text inputs fit on an adjustment");
        this.fields.push(["fieldval", { field, value: input.initial }]);
        this.bindings.set(input, `field[${field}].text`);
      } else if (input.kind === "choice" || input.kind === "definitionChoice") {
        if (input.kind === "choice" && (input.from.minion || input.from.gizmo)) throw Error("Pick menus require the current hero");
        if (++menus > 2) throw Error("Only two selections fit on an adjustment");
        const group = menus === 1 ? "Adjustment" : "Adjust2nd";
        const field = menus === 1 ? "field[pChosen]" : "field[pChosen2]";
        const suffix = menus === 1 ? "" : "2";
        if (input.kind === "definitionChoice") {
          // Static fields alone gave an empty menu. Initialize even while off or unselected.
          this.menuSetup.push(`field[pUsePicks${suffix}].value = 0`,
            `field[pCandExpr${suffix}].text = "${definitionQuery(input)}"`);
          this.tags.push(["tag", { group, tag: id, name: input.component }]);
        } else if (input.from.filters?.length) {
          const value = "component." + identifier(input.from.component) + " & " + query(input.from);
          this.fields.push(["fieldval", { field: "pCandExpr" + suffix, value }],
            ["fieldval", { field: "pUsePicks" + suffix, value: 1 }]);
          this.tags.push(["tag", { group, tag: id, name: input.from.type }]);
        } else {
          if (!input.from.menu) throw Error("Collection has no selection menu");
          this.tags.push(["tag", { group, tag: identifier(input.from.menu) }]);
        }
        this.guards.push(selectionGuard(field + ".chosen"));
        this.bindings.set(input, field + ".chosen");
      } else {
        if (hasCounter) throw Error("Only one adjustment counter is available");
        hasCounter = true;
        if (input.initial < input.min || input.initial > input.max) throw Error("Invalid counter range");
        for (const [field, value] of Object.entries({
          pMinimum: input.min, pMaximum: input.max, pAdjust: input.initial,
        })) this.fields.push(["fieldval", { field, value: integer(value) }]);
        this.bindings.set(input, "field[pAdjust].value");
      }
    }
    if (!hasCounter) this.tags.push(["tag", { group: "Helper", tag: "NoIncr" }]);
  }

  // Child abilities share the parent's controls. Only their activation and optional
  // In-Play counter belong to the child itself.
  ability(grant: Extract<Grant, { kind: "activation" | "ability" }>): Thing {
    if (!grant.effects.length) throw Error("Empty " + grant.kind);
    const child = new Context([], grant.id, this, this.minion);
    child.tags.push(["tag", { group: "Helper", tag: "ShowSpec" }]);
    if (grant.kind === "activation") {
      child.guards.unshift("doneif (field[abilActive].value = 0)");
      child.parameterized = !!grant.instances;
      if (!grant.instances) child.fields.push(["fieldval", { field: "actName", value: grant.name }]);
      child.tags.push(["tag", { group: "Helper", tag: "SpecUp" }], ["tag", { group: "User", tag: "Activation" }]);
    }
    if (grant.kind === "activation" && grant.amount) {
      const n = grant.amount;
      if (child.bindings.has(n)) throw Error("Counter already owned by parent");
      if (n.initial < n.min || n.initial > n.max) throw Error("Invalid activation range");
      child.fields.push(["fieldval", { field: "actUserMin", value: integer(n.min) }],
        ["fieldval", { field: "actUserMax", value: integer(n.max) }],
        ["fieldval", { field: "actUser", value: integer(n.initial) }]);
      child.tags.push(["tag", { group: "Helper", tag: "UserAdjust" }]);
      child.bindings.set(n, "field[actUser].value");
    }
    child.actions(grant.effects);
    return ["thing", { id: grant.id, name: grant.name, compset: "Ability",
      ...(grant.help ? { description: grant.help } : {}) },
      ...child.fields, ...child.tags, ...child.evaluations(), ...requirements(grant.prerequisites)];
  }

  actor(minion?: Minion) {
    if (!minion) return "hero";
    if (minion !== this.minion) throw Error("Undeclared minion");
    return `hero.minion[${identifier(minion.id)}]`;
  }

  binding(input: Control) {
    const binding = this.bindings.get(input);
    if (!binding) throw Error("Undeclared adjustment input");
    return binding;
  }

  pick(ref: PickRef): string {
    if (ref.kind === "member") {
      if (ref !== this.member) throw Error("Collection member outside its loop");
      return "eachpick";
    }
    return ref.kind === "fixed" ? `hero.child[${identifier(ref.id)}]` : this.binding(ref);
  }

  reference(ref: ThingRef | PickRef): string {
    switch (ref.kind) {
      case "definition": return `state.thing[${identifier(ref.id)}]`;
      case "definitionChoice": return this.binding(ref);
      case "bootstrap":
        if (ref !== this.bootstrap) throw Error("Bootstrap outside its loop");
        return "eachthing";
      default: return this.pick(ref);
    }
  }

  stat(stat: Stat) {
    return this.pick(stat.target) + `.field[${identifier(stat.field)}].value`;
  }

  number(expr: Amount): string {
    if (typeof expr === "number") return integer(expr);
    switch (expr.kind) {
      case "savedCount":
        if (expr.editor !== this.editor) throw Error("Undeclared saved counter");
        return "(" + savedState(expr.editor.labels.length).digit(expr.index) + ")";
      case "parameter":
        if (!this.parameterized) throw Error("Unbound activation parameter");
        return parameter;
      case "counter": return this.binding(expr);
      case "stat": return this.stat(expr);
      case "tagMax": return `${this.reference(expr.target)}.tagmax[${identifier(expr.group)}.?]`;
      case "definitionValue": return `${this.reference(expr.target)}.field[${identifier(expr.field)}].value`;
      case "heroField": return `herofield[${identifier(expr.id)}].value`;
      case "indexed":
        return `${this.pick(expr.stat.target)}.field[${identifier(expr.stat.field)}].arrayvalue[${this.number(expr.index)}]`;
      case "quotient":
        if (expr.divisor <= 0) throw Error("Expected positive divisor");
        return `round(${this.number(expr.value)} / ${integer(expr.divisor)},0,-1)`;
      case "minimum":
      case "maximum": return `${expr.kind}(${this.number(expr.left)},${this.number(expr.right)})`;
      default: {
        const op = { plus: "+", minus: "-", times: "*" }[expr.kind];
        return `(${this.number(expr.left)} ${op} ${this.number(expr.right)})`;
      }
    }
  }

  emit(step: Step, line: string) {
    const lines = this.scripts.get(step) ?? [];
    lines.push(line);
    this.scripts.set(step, lines);
  }

  // Classic rejects parenthesized arithmetic inside string concatenations
  // and signed(). Evaluate the number separately before switching to text.
  numericArgument(value: Amount, step: Step) {
    let expression = this.number(value);
    if (typeof value !== "number") {
      if (value.kind === "quotient") {
        const numerator = this.numericArgument(value.value, step);
        expression = `round(${numerator} / ${integer(value.divisor)},0,-1)`;
      } else if (value.kind === "maximum" || value.kind === "minimum") {
        const left = this.numericArgument(value.left, step);
        const right = this.numericArgument(value.right, step);
        expression = `${value.kind}(${left},${right})`;
      } else if (!expression.startsWith("(")) return expression;
    } else return expression;
    const name = "num" + ++this.numbers;
    this.emit(step, `var ${name} as number`);
    this.emit(step, `${name} = ${expression}`);
    return name;
  }

  label(value: Label, step: Step): string {
    if (typeof value === "string") {
      if (/["\r\n\x00-\x1f]/.test(value)) throw Error("Unsafe label literal");
      return `"${value}"`;
    }
    switch (value.kind) {
      case "text": return this.binding(value);
      case "signed": return `signed(${this.numericArgument(value.value, step)})`;
      case "numberText": return `"" & ${this.numericArgument(value.value, step)}`;
      case "name": return this.reference(value.target) + ".field[name].text";
      case "id": return this.reference(value.target) + ".idstring";
      case "definitionCount": {
        if (this.bootstrap) throw Error("Cannot count definitions inside a bootstrap loop");
        const count = "total" + ++this.numbers;
        this.emit(step, [
          `var ${count} as number`, `${count} = 0`,
          `foreach thing in ${identifier(value.query.component)} where "${definitionQuery(value.query)}"`,
          `  ${count} += 1`, "nexteach",
        ].join("\n"));
        return `"" & ${count}`;
      }
      case "tagIds":
      case "tagNames": return `${this.reference(value.target)}.${value.kind.toLowerCase()}[${identifier(value.group)}.?,"/"]`;
      case "join":
        if (!value.parts.length) throw Error("Empty label");
        return value.parts.map(p => this.label(p, step)).join(" & ");
      case "sequence": {
        const id = ++this.sequences;
        const index = "ix" + id;
        const result = "seq" + id;
        const current = "term" + id;
        this.emit(step, [
          `var ${index} as number`, `var ${result} as string`, `${index} = 0`, `${result} = ""`,
          `var ${current} as number`, `${current} = ${this.number(value.first)}`,
          `while (${index} < ${this.number(value.count)})`,
          `  if (${index} > 0) then`, `    ${result} &= "/"`, "  endif",
          `  ${result} &= signed(${current})`,
          `  ${current} += ${integer(value.increment)}`,
          `  ${index} += 1`, "loop",
        ].join("\n"));
        return result;
      }
    }
  }

  condition(test: Predicate, setup: string[]): string {
    switch (test.kind) {
      case "compare": {
        const op = { equal: "=", above: ">", below: "<" }[test.op];
        return `${this.number(test.left)} ${op} ${this.number(test.right)}`;
      }
      case "matches": return `${this.pick(test.target)}.tagis[${tagName(test.filter)}] ${test.filter.exclude ? "=" : "<>"} 0`;
      case "hasBootstrap": return `${this.reference(test.target)}.isbootstrap[${identifier(test.id)}] <> 0`;
      case "definitionIs": return `compare(${this.reference(test.target)}.idstring,"${identifier(test.id)}") = 0`;
      case "exists": return `${this.actor(test.minion)}.childlives[${identifier(test.id)}] <> 0`;
      case "all":
      case "any": {
        if (!test.terms.length) throw Error("Empty predicate");
        // Classic accepts one relational comparison per if. Count satisfied
        // terms independently so an OR never applies the same effect twice.
        const hits = "hits" + ++this.conditions;
        setup.push(`var ${hits} as number`, `${hits} = 0`);
        for (const term of test.terms) {
          const condition = this.condition(term, setup);
          setup.push(`if (${condition}) then`, `  ${hits} += 1`, "endif");
        }
        return hits + (test.kind === "all" ? " = " + test.terms.length : " > 0");
      }
    }
  }

  // A logical block may affect several phases. Keep its scope around each phase's statements.
  block(open: string, effects: readonly Action[], close: string) {
    if (!effects.length) throw Error("Empty effect block");
    const outer = this.scripts;
    this.scripts = new Map();
    for (const child of effects) this.action(child);
    const inner = this.scripts;
    this.scripts = outer;
    for (const [step, lines] of inner) {
      this.emit(step, open + "\n  " + lines.join("\n").replaceAll("\n", "\n  ") + "\n" + close);
    }
  }

  // Keep each top-level action together, including its temporary variables.
  actions(effects: readonly Action[]) {
    const outer = this.scripts;
    for (const effect of effects) {
      this.scripts = new Map();
      this.action(effect);
      const inner = this.scripts;
      this.scripts = outer;
      for (const [step, lines] of inner) this.emit(step, lines.join("\n"));
    }
  }

  action(effect: Action): void {
    switch (effect.kind) {
      case "call": return this.emit(effect.step, invoke(effect.procedure));
      case "appendDescription": {
        // An attached actor's movement values are still zero during PreLevel.
        const step = this.minion ? "actorSummary" : "checks";
        return this.emit(step, 'field[DescAppend].text &= "{br}" & ' + this.label(effect.label, step));
      }
      case "eachBootstrap": {
        if (this.bootstrap) throw Error("Nested bootstrap loops are unsupported");
        const target = effect.target;
        this.bootstrap = effect.item;
        // Classic rejects "foreach bootstrap in state.thing[id]". Resolve
        // the definition by component and ID, then traverse its direct links.
        const suffix = effect.component === undefined ? "" : ` where "component.${identifier(effect.component)}"`;
        if (target.kind === "definitionChoice") {
          this.block("foreach bootstrap in " + this.reference(target) + suffix, effect.effects, "nexteach");
        } else {
          const lookup = `foreach thing in ${identifier(target.component)} where "thingid.${identifier(target.id)}"`;
          this.block(lookup + "\n  foreach bootstrap in eachthing" + suffix, effect.effects, "  nexteach\nnexteach");
        }
        this.bootstrap = undefined;
        return;
      }
      case "title":
        return this.emit("presentation", "field[livename].text = " + this.label(effect.label, "presentation"));
      case "annotate":
        return this.emit("presentation", this.pick(effect.target) + ".field[livename].text &= " +
          this.label(effect.label, "presentation"));
      case "situational":
      case "damageNote": {
        const macro = effect.kind === "situational" ? "situational" : "extradamage";
        const label = this.label(effect.label, effect.kind);
        return this.emit(effect.kind, `#${macro}[${this.pick(effect.target)},${label},field[name].text]`);
      }
      case "when": {
        const setup: string[] = [];
        const condition = this.condition(effect.test, setup);
        return this.block([...setup, `if (${condition}) then`].join("\n"), effect.effects, "endif");
      }
      case "each": {
        if (this.member) throw Error("Nested collection loops are unsupported");
        const from = effect.item.from;
        const filter = query(from);
        const suffix = filter ? ` where "${filter}"` : "";
        this.member = effect.item;
        if (from.gizmo && (from.minion || from.gizmo !== this.gizmo)) throw Error("Undeclared gizmo");
        const container = from.gizmo ? "gizmo" : this.actor(from.minion);
        this.block(`foreach pick in ${container} from ${identifier(from.component)}${suffix}`, effect.effects, "nexteach");
        this.member = undefined;
        return;
      }
      case "mark":
      case "unmark": {
        const pick = this.pick(effect.target);
        const group = identifier(effect.group);
        const op = effect.kind === "mark" ? "assign" : "delete";
        if (typeof effect.tag === "string") {
          const tag = effect.tag === "?" && op === "delete" ? "?" : identifier(effect.tag);
          return this.emit(effect.step, `perform ${pick}.${op}[${group}.${tag}]`);
        }
        const key = "tagkey" + ++this.tagChanges;
        this.emit(effect.step, `var ${key} as string`);
        this.emit(effect.step, `${key} = "${group}." & ${this.numericArgument(effect.tag, effect.step)}`);
        return this.emit(effect.step, `perform ${pick}.${op}str[${key}]`);
      }
      case "heroValue":
        return this.emit(effect.step, `herofield[${identifier(effect.id)}].value = ${this.number(effect.amount)}`);
      case "abilityValue":
        return this.emit(effect.step, `#value[${identifier(effect.id)}] += ${this.number(effect.amount)}`);
      case "skillBonus":
        return this.emit("checks", `#skillbonus[${identifier(effect.id)}] += ${this.number(effect.amount)}`);
      case "bonus":
        return this.emit(effect.step,
          `#applybonus[${identifier(effect.field)},${this.pick(effect.target)},${this.number(effect.amount)}]`);
      default: {
        const lhs = this.stat(effect.stat);
        const rhs = this.number(effect.amount);
        const operation = {
          add: "+= " + rhs, set: "= " + rhs, multiply: `= ${lhs} * ${rhs}`,
          floorAt: `= maximum(${lhs},${rhs})`, capAt: `= minimum(${lhs},${rhs})`,
        }[effect.kind];
        this.emit(effect.stat.step, lhs + " " + operation);
      }
    }
  }

  evaluations(): ThingPart[] {
    const scripts: ThingPart[] = [];
    for (const [step, blocks] of this.scripts) {
      const [phase, priority] = timing[step];
      // Classic rejected a large lookup near 64 conditions. Leave room for guards.
      let offset = 0, conditions = 0;
      let batch: string[] = [];
      const flush = () => {
        scripts.push(["eval", { phase, priority: priority + offset++, index: scripts.length + 1 },
          [...this.guards, ...batch].join("\n")]);
        conditions = 0;
        batch = [];
      };
      for (const block of blocks) {
        const cost = block.match(/^ *if \(/gm)?.length ?? 0;
        if (cost > 60) throw Error("Too many conditions in a single action");
        if (conditions + cost > 60) flush();
        batch.push(block);
        conditions += cost;
      }
      if (batch.length) flush();
    }
    if (this.menuSetup.length) {
      scripts.push(["eval", { phase: "PreLevel", priority: 11000, index: scripts.length + 1 }, this.menuSetup.join("\n")]);
    }
    for (const { priority, body } of this.actorSetup) {
      scripts.push(["eval", { phase: "First", priority, index: scripts.length + 1 }, body]);
    }
    return scripts;
  }
}

function selectionGuard(path: string) {
  return `doneif (${path.replace(/\.chosen$/, ".ischosen")} = 0)`;
}

function bootstrap(id: string, condition = "", properties: Feature["properties"] = {}): ThingPart {
  const requirement = condition || "fieldval:pIsOn <> 0";
  const tags = Object.entries(properties).map(([group, tag]) => {
    if (!/^[a-zA-Z0-9_]{1,10}$/.test(tag)) throw Error("Invalid granted property");
    return ["autotag", { group: identifier(group), tag }] as const;
  });
  return ["bootstrap", { thing: identifier(id) },
    ["containerreq", { phase: "First", priority: 500 }, requirement], ...tags];
}

// Factor profile scripts by step and position. Two identical actions at different
// positions must still run twice. Match emitted statements so input identity,
// nested guards, and the ordering of each profile survive the factoring.
function catalog(rule: Adjustment, ctx: Context, grants: ThingPart[], children: Thing[], reserved: Set<string>) {
  if (!rule.profiles) return;
  if (!rule.profiles.length) throw Error("Empty profile catalog");
  if (rule.inputs?.some(input => input.kind === "choice" || input.kind === "definitionChoice")) throw Error("Profiles own the selection menu");
  ctx.fields.push(["fieldval", { field: "pUsePicks", value: 0 }],
    ["fieldval", { field: "pCandExpr", value: "component.SelectHelp & Custom." + rule.id }]);
  ctx.tags.push(["tag", { group: "Adjustment", tag: rule.id, name: "Form" }]);
  ctx.guards.push("doneif (field[pChosen].ischosen = 0)");
  if (rule.exclusive) {
    const tag = "Custom." + identifier(rule.exclusive);
    ctx.tags.push(["tag", { group: "Custom", tag: rule.exclusive, name: rule.exclusive }]);
    ctx.guards.push(`if (hero.tagis[${tag}] <> 0) then\n  doneif (hero.tagis[Custom.${rule.id}] = 0)\nendif`);
  }
  ctx.emit("selectForm", "perform field[pChosen].chosen.pulltags[Custom.?]");
  ctx.emit("selectForm", "perform forward[Custom.?]");
  ctx.emit("presentation", 'field[livename].text = field[name].text & " - " & field[pChosen].chosen.field[name].text');

  const tags = new Map<string, ThingPart[]>();
  const groups = new Map<string, string>();
  // Every bootstrap checks one tag, even for a grant shared by hundreds of forms.
  function selector(ids: string[]) {
    if (ids.length === 1) return "Custom." + ids[0];
    const signature = ids.join(",");
    const existing = groups.get(signature);
    if (existing) return existing;
    const tag = "tG" + Bun.SHA256.hash(rule.id + ":" + signature, "hex").slice(0, 8);
    reserve(reserved, "Custom tag", tag);
    for (const id of ids) tags.get(id)!.push(["tag", { group: "Custom", tag, name: tag }]);
    groups.set(signature, "Custom." + tag);
    return "Custom." + tag;
  }

  const shared = new Map<string, { feature: Feature; ids: string[] }>();
  const scripts = new Map<Step, Map<string, string[]>[]>();
  const outer = ctx.scripts;
  for (const profile of rule.profiles) {
    const id = identifier(profile.id);
    if (!profile.effects?.length && !profile.grants?.length) throw Error("Empty profile: " + id);
    tags.set(id, [
      ["tag", { group: "Custom", tag: rule.id, name: rule.source.name }],
      ["tag", { group: "Custom", tag: id, name: profile.name }],
    ]);
    ctx.scripts = new Map();
    for (const action of profile.effects ?? []) ctx.action(action);
    for (const [step, lines] of ctx.scripts) {
      const slots = scripts.get(step) ?? [];
      lines.forEach((line, i) => {
        const slot = slots[i] ??= new Map<string, string[]>();
        const ids = slot.get(line) ?? [];
        ids.push(id);
        slot.set(line, ids);
      });
      scripts.set(step, slots);
    }
    const counts = new Map<string, number>();
    for (const feature of profile.grants ?? []) {
      const key = JSON.stringify([feature.id, Object.entries(feature.properties ?? {}).sort()]);
      const occurrence = (counts.get(key) ?? 0) + 1;
      counts.set(key, occurrence);
      const signature = key + occurrence;
      const entry = shared.get(signature) ?? { feature, ids: [] };
      entry.ids.push(id);
      shared.set(signature, entry);
    }
  }
  ctx.scripts = outer;
  for (const [step, slots] of scripts) {
    for (const slot of slots) {
      for (const [line, ids] of slot) {
        ctx.emit(step, `if (tagis[${selector(ids)}] <> 0) then\n  ${line.replaceAll("\n", "\n  ")}\nendif`);
      }
    }
  }
  for (const { feature, ids } of shared.values()) {
    grants.push(bootstrap(feature.id, "hero#" + selector(ids), feature.properties));
  }
  for (const { id, name, help } of rule.profiles) {
    children.push(["thing", { id, name, compset: "SelectHelp", ...(help ? { description: help } : {}) }, ...tags.get(id)!]);
  }
}

function attachedActor(ctx: Context, reserved: Set<string>): ThingPart[] {
  if (!ctx.minion) return [];
  const { id, race } = ctx.minion;
  reserve(reserved, "minion", identifier(id));
  if (race === undefined) return [["minion", { id }]];
  const races: Bootstrap[] = [];
  if (typeof race === "string") {
    races.push(["bootstrap", { thing: identifier(race) }]);
  } else {
    const { input, directSpeeds } = race;
    const ids = input.groups?.thingid;
    if (input.component !== "BaseRace" || !ids?.length) throw Error("Expected race choices");
    if (new Set(ids.map(value => value.toLowerCase())).size !== ids.length) throw Error("Duplicate race choice");
    const chosen = ctx.binding(input);
    const actor = ctx.actor(ctx.minion);
    // The minion exists even while the adjustment is off. Bind its race before
    // the conditional bootstraps run, independently of the readout's guards.
    for (let start = 0; start < ids.length; start += 60) {
      const lines = [selectionGuard(chosen)];
      for (const raceId of ids.slice(start, start + 60)) {
        const tag = "tR" + Bun.SHA256.hash(id + ":" + identifier(raceId), "hex").slice(0, 8);
        reserve(reserved, "Custom tag", tag);
        ctx.tags.push(["tag", { group: "Custom", tag, name: tag }]);
        lines.push(`if (compare(${chosen}.idstring,"${raceId}") = 0) then`,
          `  perform ${actor}.assign[Custom.${tag}]`, "endif");
        races.push(["bootstrap", { thing: raceId },
          ["containerreq", { phase: "First", priority: 2 }, "hero#Custom." + tag]]);
      }
      ctx.actorSetup.push({ priority: 1, body: lines.join("\n") });
    }
    // Inactive race bootstraps still populate the actor's shared movement picks.
    if (directSpeeds.length) {
      const clear = [selectionGuard(chosen)];
      for (const speed of directSpeeds) {
        clear.push(`if (${chosen}.isbootstrap[${identifier(speed)}] = 0) then`,
          `  perform ${actor}.childfound[${speed}].delete[Value.?]`, "endif");
      }
      ctx.actorSetup.push({ priority: 3, body: clear.join("\n") });
    }
  }
  return [["minion", { id }, ["tag", { group: "Hero", tag: "FixedRace" }], ...races]];
}

function nativeForm(rule: Adjustment, ctx: Context, scripts: ThingPart[]) {
  const form = rule.polyForm;
  if (!form) return;
  if (form.source.id.toLowerCase() === rule.id.toLowerCase()) throw Error("PolyForm cannot inherit itself");
  ctx.fields.push(["fieldval", { field: "pDuration", value: form.duration }]);
  ctx.tags.push(["tag", { group: "Helper", tag: "AdjPolymor" }]);
  const first = (priority: number, body: string) =>
    scripts.push(["eval", { phase: "First", priority, index: scripts.length + 1 }, body]);
  // The wrench also needs the native procedures while the effect is disabled.
  // Classic allows tagids on an uninstantiated thing, but rejects pulltags.
  first(100, `var allowed as string
var cut as number
allowed = ${ctx.reference(form.source)}.tagids[PolyAllow.?,","] & ","
cut = pos(allowed,",")
while (cut > 0)
  perform assignstr[left(allowed,cut)]
  allowed = right(allowed,length(allowed)-cut-1)
  cut = pos(allowed,",")
loop`);
  const { abilities, modifiers, eligibility } = form.procedures;
  first(200, invoke(abilities));
  first(250, invoke(modifiers));
  first(10000, invoke(eligibility));
}

function requirements(prerequisites: readonly Prerequisite[] = []): ThingPart[] {
  return prerequisites.map(({ message, test }) => {
    if (!message.trim()) throw Error("Empty prerequisite message");
    // Validation runs outside the adjustment's eval scripts and has no input bindings.
    const setup: string[] = [];
    const condition = new Context([], "").condition(test, setup);
    return ["prereq", { message }, ["validate", {}, [...setup, `validif (${condition})`].join("\n")]];
  });
}

// Write only while enabled. A disabled pick can then report what survived
// reevaluation or a real portfolio round trip without recreating the markers.
function storageTrial(rule: Adjustment): Thing {
  const entries = Object.entries(rule.storageTrial!);
  if (!entries.length || rule.effects.length || rule.grants.length || rule.inputs || rule.gizmo || rule.polyForm || rule.minion || rule.profiles)
    throw Error("Expected an isolated storage trial");
  const write = ["doneif (state.isload <> 0)", "doneif (field[pIsOn].value = 0)", "trustme"];
  const read = ['field[livename].text = "Stored"'];
  for (const [field, value] of entries) {
    const ref = `field[${identifier(field)}]`;
    if (typeof value === "string") {
      if (!/^[a-zA-Z0-9]+$/.test(value)) throw Error("Expected an alphanumeric marker");
      write.push(`${ref}.text = "${value}"`);
      read.push(`field[livename].text &= " " & length(${ref}.text)`);
    } else {
      write.push(`${ref}.value = ${integer(value)}`);
      read.push(`field[livename].text &= " " & ${ref}.value`);
    }
  }
  return ["thing", { id: rule.id, name: rule.source.name, compset: "InPlay", description: entries.map(([k]) => k).join(" ") },
    ["fieldval", { field: "pIsOn", value: 0 }],
    ["tag", { group: "Helper", tag: "NoIncr" }],
    ["eval", { phase: "PreLevel", priority: 9900, index: 1 }, write.join("\n")],
    ["eval", { phase: "Render", priority: 150000, index: 2 }, read.join("\n")]];
}

export function adjustmentEntries(rule: Adjustment, reserved: Set<string>, shared: Map<string, Thing>): Thing[] {
  validateIdentity(rule);
  if (rule.editor && (rule.gizmo || rule.polyForm || rule.storageTrial)) throw Error("Conflicting adjustment editors");
  if (rule.storageTrial) return [storageTrial(rule)];
  if (rule.polyForm && (rule.gizmo || rule.minion || rule.profiles || rule.inputs?.length)) throw Error("PolyForm owns the form controls");
  const gizmo = rule.polyForm?.gizmo ?? rule.gizmo;
  if (!rule.effects.length && !rule.grants.length && !rule.profiles && !gizmo && !rule.editor) throw Error("Empty adjustment");
  const specials = new Map<string, NonNullable<Feature["special"]>>();
  const features = [...rule.grants, ...(rule.profiles ?? []).flatMap(p => p.grants ?? [])];
  for (const feature of features) {
    if (feature.kind !== "grant" || !feature.special) continue;
    const previous = specials.get(feature.id);
    if (previous && !isDeepStrictEqual(previous, feature.special)) {
      throw Error("Conflicting special: " + feature.id);
    }
    specials.set(feature.id, feature.special);
  }
  const ctx = new Context(rule.inputs ?? [], rule.id, undefined, rule.minion, gizmo);
  if (rule.editor && "labels" in rule.editor) {
    ctx.editor = rule.editor;
    const state = savedState(rule.editor.labels.length);
    ctx.guards.push(state.check());
  }
  const attached = attachedActor(ctx, reserved);
  if (rule.editor) attached.push(["child", { entity: ownerEntity(rule.editor.prefix)[1].id }]);
  if (gizmo) {
    attached.push(["child", { entity: identifier(gizmo.entity) },
      ...gizmo.contents.map(ref => ["bootstrap", { thing: identifier(ref.id) }] as const)]);
  }
  const grants: ThingPart[] = [];
  const children: Thing[] = [];
  // Compare compiled records too. A reused activation can bind different parent controls.
  function define(thing: Thing) {
    const id = thing[1].id;
    const previous = shared.get(id.toLowerCase());
    if (previous) {
      if (!isDeepStrictEqual(previous, thing)) throw Error("Conflicting definition: " + id);
      return;
    }
    shared.set(id.toLowerCase(), thing);
    children.push(thing);
  }
  if (rule.exclusive && !rule.profiles) throw Error("Exclusive adjustments require profiles");
  catalog(rule, ctx, grants, children, reserved);
  for (const [id, { name, description, label }] of specials) {
    const scripts: ThingPart[] = [];
    if (label !== undefined) {
      // A passive special is already gated by its bootstrap requirement.
      const passive = new Context([], id);
      passive.guards.length = 0;
      passive.action({ kind: "title", label });
      scripts.push(...passive.evaluations());
    }
    define(["thing", { id, compset: "RaceSpec", name, description },
      ["tag", { group: "Helper", tag: "ShowSpec" }], ["tag", { group: "SpecType", tag: "Attack" }],
      ["tag", { group: "Universal", tag: "Universal" }], ...scripts]);
  }
  ctx.actions(rule.effects);
  if (rule.placement === "spell" || rule.placement === "conferred") {
    ctx.tags.push(["tag", { group: "Helper", tag: rule.placement === "spell" ? "AdjSpell" : "AdjConfer" }]);
  }
  const category = rule.category ?? (rule.placement === "spell" ? "Spell" : undefined);
  if (category) ctx.tags.push(["tag", { group: "OthAdjCat", tag: identifier(category) }]);
  for (const grant of rule.grants) {
    if (grant.kind === "activation" && grant.instances) grants.push(...instances(grant.id, grant.instances));
    else grants.push(bootstrap(grant.id, "", grant.kind === "grant" ? grant.properties : undefined));
    if (grant.kind === "activation" || grant.kind === "ability") define(ctx.ability(grant));
    if (grant.kind === "resource") {
      if (grant.daily <= 0) throw Error("Expected positive daily uses");
      define(["thing", { id: grant.id, name: grant.name, compset: "Tracker",
        ...(grant.help ? { description: grant.help } : {}) },
        ["fieldval", { field: "trkMax", value: integer(grant.daily) }],
        ["tag", { group: "Usage", tag: "Day" }], ["tag", { group: "User", tag: "Tracker" }],
        ...requirements(grant.prerequisites)]);
    }
  }
  const scripts = ctx.evaluations();
  if (rule.editor && "labels" in rule.editor) {
    scripts.push(["eval", { phase: "First", priority: 50, index: scripts.length + 1 },
      "trustme\n" + savedState(rule.editor.labels.length).init]);
  }
  nativeForm(rule, ctx, scripts);
  return [["thing", {
    id: rule.id, name: rule.source.name, compset: "InPlay", description: rule.help ?? rule.source.name,
    ...(rule.profiles || rule.minion ? { uniqueness: "useronce" } : {}),
  }, ...ctx.fields, ...ctx.tags, ...grants, ...scripts, ...requirements(rule.prerequisites), ...attached], ...children];
}
