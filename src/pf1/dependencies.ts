import type { Action, Amount, Label, Predicate, Stat, Step } from "../adjustment";
import { timing } from "./timing";

// Pathfinder timing.xml: class BAB is finalized at PostLevel 7500,
// attributes in Attributes and external skill ranks at PostAttr 11000.
// Attributes finish at Attributes/100002. BaseArmor adds arBonus at PostAttr 5000.
// Specific weapons inherit damage at PostAttr 15000 and attacks at 21000.
export type Read = { step: Step; source: string } | undefined;
const phases = ["First", "PreLevel", "PostLevel", "PreAttr", "PostAttr", "Final", "Render"];
function later(a: Step, b: Step) {
  const [x, p] = timing[a], [y, q] = timing[b];
  return x === y ? p > q : phases.indexOf(x) > phases.indexOf(y);
}

function latest(a: Read, b: Read): Read {
  return !a || (b && later(b.step, a.step)) ? b : a;
}

export function reads(value: Amount | Label | Predicate, onStat?: (stat: Stat) => Read): Read {
  const read = (part: Amount | Label | Predicate) => reads(part, onStat);
  if (typeof value !== "object") return;
  switch (value.kind) {
    case "macro": {
      switch (value.name) {
        case "levelcount": case "totallevelcount": case "BAB":
          return { step: "afterLevels", source: value.name };
        case "attrmod": case "attrbonus1": case "attrvalue":
          return { step: "scoresReady", source: value.name };
        case "skillranks": return { step: "afterAttributes", source: value.name };
      }
      return;
    }
    case "sourceLevel": return { step: "afterLevels", source: "sourceClassLevel" };
    case "stat":
      if (value.step === "attributeBonus") return { step: "scoresReady", source: "abilityScore" };
      if (value.step === "presentation" || value.step === "actorSummary")
        return { step: value.step, source: value.field };
      if (value.field === "aModBonus") return { step: "scoresReady", source: value.field };
      return onStat?.(value);
    case "indexed": return latest(read(value.stat), read(value.index));
    case "plus": case "minus": case "times": case "minimum": case "maximum": case "compare":
      return latest(read(value.left), read(value.right));
    case "quotient": case "signed": case "numberText": return read(value.value);
    case "sequence": return latest(read(value.first), read(value.count));
    case "join": return value.parts.map(read).reduce(latest, undefined);
    case "any": case "all": return value.terms.map(read).reduce(latest, undefined);
  }
}

export function schedule(step: Step, input: Read, id: string): Step {
  if (!input || !later(input.step, step)) {
    // These bonuses share the checks script unless an input delays them.
    return step === "naturalArmor" || step === "conditionBonus" ? "checks" : step;
  }
  switch (step) {
    case "checks": case "damage": case "weaponAttack":
      if (!later(input.step, "afterAttributes")) return input.step;
      break;
    case "naturalArmor":
      if (!later(input.step, "scoresReady")) return input.step;
      break;
    case "conditionBonus": case "attributeBonus":
      if (!later(input.step, "afterLevels")) return input.step;
      break;
  }
  throw Error(`${id}: ${step} runs at ${timing[step].join(" ")} but ${input.source} needs ${timing[input.step].join(" ")} or later`);
}

// Two independently constructed references can write the same Hero Lab field.
// A selection or loop can overlap any fixed pick of the same type.
type Field = Pick<Stat, "target" | "field">;
class Accesses {
  private readonly previous = new Map<string, Read>();

  merge(branch: Accesses) {
    for (const [key, input] of branch.previous)
      this.previous.set(key, latest(this.previous.get(key), input));
  }

  private keys({ target, field }: Field) {
    const type = "from" in target ? target.from.type : target.type;
    const group = type + "." + field;
    const fixed = target.kind === "fixed";
    return { group, key: group + "." + (fixed ? target.id : "*"), overlaps: fixed ? group + ".*" : group };
  }

  prior(stat: Field) {
    const { key, overlaps } = this.keys(stat);
    return latest(this.previous.get(key), this.previous.get(overlaps));
  }

  record(stat: Field, step: Step, kind: "read" | "write") {
    const { group, key } = this.keys(stat);
    const access = { step, source: "earlier " + kind + " of " + group };
    this.previous.set(key, latest(this.previous.get(key), access));
    this.previous.set(group, latest(this.previous.get(group), access));
  }
}

export type Inputs = { ready: Read; fields: readonly Stat[] };

export class FieldOrder {
  private readonly reads = new Accesses();
  private readonly writes = new Accesses();

  merge(branch: FieldOrder) {
    this.reads.merge(branch.reads);
    this.writes.merge(branch.writes);
  }

  inputs(action: Action, guard: Inputs = { ready: undefined, fields: [] }): Inputs {
    const value = "amount" in action ? action.amount : "label" in action ? action.label :
      action.kind === "when" ? action.test : "tag" in action ? action.tag : undefined;
    if (value === undefined) return guard;
    const fields = [...guard.fields];
    const ready = reads(value, stat => {
      fields.push(stat);
      return this.writes.prior(stat);
    });
    return { ready: latest(guard.ready, ready), fields };
  }

  schedule(action: Action, step: Step, input: Inputs, id: string): Step {
    const stat: Field | undefined = "stat" in action ? action.stat : action.kind === "bonus" ? action :
      action.kind === "skillBonus" ? { target: { kind: "fixed", type: "skill", id: action.id }, field: "Bonus" } : undefined;
    // Only a write must wait for prior reads. Independent readers can run early.
    const prior = stat && latest(this.writes.prior(stat), this.reads.prior(stat));
    const result = schedule(step, latest(input.ready, prior), id);
    for (const field of input.fields) this.reads.record(field, result, "read");
    if (stat) this.writes.record(stat, result, "write");
    return result;
  }
}
