import type { Action, Amount, Label, PickRef, Predicate, Stat, Step } from "../adjustment";
import { timing } from "./timing";

// Pathfinder timing.xml: class BAB is finalized at PostLevel 7500,
// attributes in Attributes and external skill ranks at PostAttr 11000.
// Attributes finish at Attributes/100002. BaseArmor adds arBonus at PostAttr 5000.
// Specific weapons inherit damage at PostAttr 15000 and attacks at 21000.
export type Read = { step: Step; source: string } | undefined;
const phases = ["First", "PreLevel", "PostLevel", "PreAttr", "PostAttr", "Final", "Render"];
export function later(a: Step, b: Step) {
  const [x, p] = timing[a], [y, q] = timing[b];
  return x === y ? p > q : phases.indexOf(x) > phases.indexOf(y);
}

export function latest(a: Read, b: Read): Read {
  return !a || (b && later(b.step, a.step)) ? b : a;
}

export function reads(value: Amount | Label | Predicate, onRead?: (access: Access) => Read): Read {
  const read = (part: Amount | Label | Predicate) => reads(part, onRead);
  if (typeof value !== "object") return;
  switch (value.kind) {
    case "macro": {
      switch (value.name) {
        case "levelcount": case "totallevelcount": case "BAB":
          return { step: "afterLevels", source: value.name };
        case "attrmod": case "attrbonus1": case "attrvalue":
          if (value.id) onRead?.(scoreAccess(value.id));
          return { step: "scoresReady", source: value.name };
        case "skillranks": return { step: "afterAttributes", source: value.name };
      }
      return;
    }
    case "sourceLevel": return { step: "afterLevels", source: "sourceClassLevel" };
    case "heroField": return onRead?.({ group: "hero." + value.id });
    case "stat":
      if (value.step === "attributeBonus" || value.field === "aModBonus") {
        if (value.target.kind === "fixed") onRead?.(scoreAccess(value.target.id));
        return { step: "scoresReady", source: value.step === "attributeBonus" ? "abilityScore" : value.field };
      }
      if (value.step === "presentation" || value.step === "actorSummary")
        return { step: value.step, source: value.field };
      return onRead?.(fieldAccess(value));
    case "matches":
      return onRead?.(tagAccess(value.target, value.filter.group, value.filter.tag));
    case "tagMax": case "tagIds": case "tagNames":
      if (value.target.kind === "definition" || value.target.kind === "definitionChoice" ||
          value.target.kind === "bootstrap") return;
      return onRead?.(tagAccess(value.target, value.group));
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
  if (!input || !later(input.step, step)) return step;
  switch (step) {
    case "checks": case "damage": case "weaponAttack":
      if (!later(input.step, "afterAttributes")) return input.step;
      break;
    case "naturalArmor":
      if (!later(input.step, "scoresReady")) return input.step;
      break;
    case "replaceType":
      // An earlier addition must run before the replacement clears it.
      if (!later(input.step, "extendType")) return input.step;
      break;
    case "conditionBonus": case "attributeBonus":
      if (!later(input.step, "afterLevels")) return input.step;
      break;
  }
  throw Error(`${id}: ${step} runs at ${timing[step].join(" ")} but ${input.source} needs ${timing[input.step].join(" ")} or later`);
}

// An unknown pick can overlap any fixed pick. A whole-group read,
// wildcard deletion or computed tag can overlap any tag in the group.
export type Access = { group: string; id?: string; tag?: string };

export function overlaps(a: Access, b: Access) {
  return a.group === b.group && (!a.id || !b.id || a.id === b.id) &&
    (!a.tag || !b.tag || a.tag === b.tag);
}

function pickAccess(target: PickRef, name: string): Access {
  const type = "from" in target ? target.from.type : target.type;
  const owner = "from" in target ? target.from.minion?.id ?? target.from.gizmo?.entity : undefined;
  return { group: (owner ? owner + "/" : "") + type + "." + name, ...(target.kind === "fixed" && { id: target.id }) };
}

function fieldAccess({ target, field }: Pick<Stat, "target" | "field">): Access {
  return pickAccess(target, field);
}

// Hero Lab includes every bonus type in the final score and modifier.
function scoreAccess(id: string): Access {
  return { group: "attribute." + id };
}

function tagAccess(target: PickRef, group: string, tag?: string | Amount): Access {
  const access = pickAccess(target, "tag." + group);
  return typeof tag === "string" && tag !== "?" ? { ...access, tag } : access;
}

export function writeTarget(action: Action): Access | undefined {
  const stat = "stat" in action ? action.stat : action.kind === "bonus" ? action : undefined;
  if (stat) {
    if (stat.step === "attributeBonus" && stat.target.kind === "fixed") return scoreAccess(stat.target.id);
    return fieldAccess(stat);
  }
  switch (action.kind) {
    case "heroValue": return { group: "hero." + action.id };
    case "abilityValue": return { group: "ability.abValue", id: action.id };
    case "skillBonus": return pickAccess({ kind: "fixed", type: "skill", id: action.id }, "Bonus");
    case "mark": case "unmark": return tagAccess(action.target, action.group, action.tag);
  }
}

// Store each access under its own key and a summary for all keys.
// A specific lookup also considers wildcard accesses. A wildcard
// lookup needs only the summary. Apply this to both pick IDs and tags.
function lookup(key?: string) {
  return key === undefined ? ["?"] : [key, "*"];
}
function store(key?: string) {
  return [key ?? "*", "?"];
}

class Accesses {
  private readonly previous = new Map<string, Read>();

  merge(branch: Accesses) {
    for (const [key, input] of branch.previous)
      this.previous.set(key, latest(this.previous.get(key), input));
  }

  prior({ group, id, tag }: Access) {
    let result: Read;
    for (const pick of lookup(id)) for (const name of lookup(tag))
      result = latest(result, this.previous.get(group + "." + pick + "." + name));
    return result;
  }

  record({ group, id, tag }: Access, step: Step, kind: "read" | "write") {
    const source = "earlier " + kind + " of " + group + (tag ? "." + tag : "");
    const input = { step, source };
    for (const pick of store(id)) for (const name of store(tag)) {
      const key = group + "." + pick + "." + name;
      this.previous.set(key, latest(this.previous.get(key), input));
    }
  }
}

export type Inputs = { ready: Read; fields: readonly Access[] };

export function inputsOf(action: Action, guard: Inputs = { ready: undefined, fields: [] },
  prior?: (access: Access) => Read): Inputs {
  const value = "amount" in action ? action.amount : "label" in action ? action.label :
    action.kind === "when" ? action.test : "tag" in action ? action.tag : undefined;
  const fields = [...guard.fields];
  const observe = (access: Access) => {
    fields.push(access);
    return prior?.(access);
  };
  let ready = guard.ready;
  if (value !== undefined) ready = latest(ready, reads(value, observe));
  if (action.kind === "each") {
    for (const filter of action.item.from.filters ?? [])
      ready = latest(ready, observe(tagAccess(action.item, filter.group, filter.tag)));
  }
  return { ready, fields };
}

export class FieldOrder {
  reason: string | undefined;
  private readonly reads = new Accesses();
  private readonly writes = new Accesses();

  merge(branch: FieldOrder) {
    this.reads.merge(branch.reads);
    this.writes.merge(branch.writes);
  }

  inputs(action: Action, guard?: Inputs): Inputs {
    return inputsOf(action, guard, access => this.writes.prior(access));
  }

  schedule(action: Action, step: Step, input: Inputs, id: string): Step {
    const target = writeTarget(action);
    // Only a write must wait for prior reads. Independent readers can run early.
    const prior = target && latest(this.writes.prior(target), this.reads.prior(target));
    const dependency = latest(input.ready, prior);
    const result = schedule(step, dependency, id);
    this.reason = dependency?.source;
    for (const field of input.fields) this.reads.record(field, result, "read");
    if (target) this.writes.record(target, result, "write");
    return result;
  }
}
