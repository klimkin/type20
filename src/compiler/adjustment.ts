import type { Action, Adjustment, Amount, Collection, Control, Filter, PickRef, Predicate, Stat, Step } from "../adjustment";
import type { Thing, ThingPart } from "./document";
import { validateIdentity } from "./plan";

const timing: Record<Step, [string, number]> = {
  equipment: ["First", 20000],
  checks: ["PreLevel", 10000],
  difficulty: ["Final", 20000],
  enhancement: ["First", 10000],
  critical: ["Final", 50000],
  replaceType: ["PreLevel", 25000],
  extendType: ["PreLevel", 25050],
};

function identifier(value: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value)) throw Error("Invalid identifier: " + value);
  return value;
}
function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw Error("Expected integer");
  return String(value);
}

function tagName(filter: Filter) {
  return identifier(filter.group) + "." + identifier(filter.tag);
}

function query(from: Collection) {
  return (from.filters ?? []).map(filter => (filter.exclude ? "!" : "") + tagName(filter)).join(" & ");
}

class Context {
  readonly fields: ThingPart[] = [];
  readonly tags: ThingPart[] = [];
  readonly guards: string[] = ["doneif (field[pIsOn].value = 0)"];
  readonly bindings = new Map<Control, string>();
  scripts = new Map<Step, string[]>();
  member: PickRef | undefined;

  constructor(inputs: readonly Control[], id: string) {
    let menus = 0;
    let hasCounter = false;
    for (const input of inputs) {
      if (this.bindings.has(input)) throw Error("Duplicate input");
      if (input.kind === "choice") {
        if (++menus > 2) throw Error("Only two selections fit on an adjustment");
        const group = menus === 1 ? "Adjustment" : "Adjust2nd";
        const field = menus === 1 ? "field[pChosen]" : "field[pChosen2]";
        const filter = query(input.from);
        if (filter) {
          const suffix = menus === 1 ? "" : "2";
          const value = "component." + identifier(input.from.component) + " & " + filter;
          this.fields.push(["fieldval", { field: "pCandExpr" + suffix, value }],
            ["fieldval", { field: "pUsePicks" + suffix, value: 1 }]);
          this.tags.push(["tag", { group, tag: id, name: input.from.type }]);
        } else {
          this.tags.push(["tag", { group, tag: identifier(input.from.menu) }]);
        }
        this.guards.push(`doneif (${field}.ischosen = 0)`);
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

  stat(stat: Stat) {
    return this.pick(stat.target) + `.field[${identifier(stat.field)}].value`;
  }

  number(expr: Amount): string {
    if (typeof expr === "number") return integer(expr);
    switch (expr.kind) {
      case "counter": return this.binding(expr);
      case "stat": return this.stat(expr);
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

  condition(test: Predicate): string {
    switch (test.kind) {
      case "compare": {
        const op = { equal: "=", above: ">", below: "<" }[test.op];
        return `${this.number(test.left)} ${op} ${this.number(test.right)}`;
      }
      case "matches": return `${this.pick(test.target)}.tagis[${tagName(test.filter)}] ${test.filter.exclude ? "=" : "<>"} 0`;
      case "exists": return `hero.childlives[${identifier(test.id)}] <> 0`;
      case "all":
      case "any":
        if (!test.terms.length) throw Error("Empty predicate");
        return test.terms.map(term => "(" + this.condition(term) + ")").join(test.kind === "all" ? " & " : " | ");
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

  action(effect: Action): void {
    switch (effect.kind) {
      case "when":
        return this.block(`if (${this.condition(effect.test)}) then`, effect.effects, "endif");
      case "each": {
        if (this.member) throw Error("Nested collection loops are unsupported");
        const from = effect.item.from;
        const filter = query(from);
        const suffix = filter ? ` where "${filter}"` : "";
        this.member = effect.item;
        this.block(`foreach pick in hero from ${identifier(from.component)}${suffix}`, effect.effects, "nexteach");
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
        return this.emit(effect.step, `perform ${pick}.${op}str["${group}." & ${this.number(effect.tag)}]`);
      }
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
    return [...this.scripts].map(([step, lines], i) => {
      const [phase, priority] = timing[step];
      return ["eval", { phase, priority, index: i + 1 }, [...this.guards, ...lines].join("\n")];
    });
  }
}

export function adjustmentEntries(rule: Adjustment): Thing[] {
  validateIdentity(rule);
  if (!rule.effects.length) throw Error("Empty adjustment");
  const ctx = new Context(rule.inputs ?? [], rule.id);
  for (const effect of rule.effects) ctx.action(effect);
  if (rule.placement === "spell" || rule.placement === "conferred") {
    ctx.tags.push(["tag", { group: "Helper", tag: rule.placement === "spell" ? "AdjSpell" : "AdjConfer" }]);
  }
  const category = rule.category ?? (rule.placement === "spell" ? "Spell" : undefined);
  if (category) ctx.tags.push(["tag", { group: "OthAdjCat", tag: identifier(category) }]);
  return [["thing", {
    id: rule.id, name: rule.source.name, compset: "InPlay", description: rule.help ?? rule.source.name,
  }, ...ctx.fields, ...ctx.tags, ...ctx.evaluations()]];
}
