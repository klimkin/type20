import { damageName } from "./combat-terms";
import { BatchSchedule } from "../compiler/program";
import { ruleLabel } from "../compiler/identity";
import { inspect, type Action, type Amount, type Predicate } from "../adjustment/nodes";
import type { Counter } from "../compiler/counter";
import type { Adjustment, Step } from "../adjustment";
import { finalValue, inputsOf, overlaps, pickAccess, pickName, writeTarget, type Access, type Inputs } from "./dependencies";
import { timing } from "./timing";

type Owner = { name: string; profile?: string; entry: string; localCounter?: Counter; native?: boolean };
export type Effect = {
  action: Action;
  owner: Owner;
  parents: readonly Action[];
  guard: Inputs;
  inputs: Inputs;
  target: Access | undefined;
  scheduled?: Step;
  reason?: string;
  slot?: (typeof timing)[Step];
  before: Map<Effect, string>;
};

export function describeAccess({ group, id, tag, displayName }: Access) {
  const [type, field] = group.split(".");
  const target = displayName ?? id ?? type;
  if (field === "tag") {
    const property = group.split(".")[2];
    if (property === "wType") return target + " " + damageName(tag);
    return target + " " + (tag ?? "properties");
  }
  if (field === "abDC") return target + " DC";
  return String(target);
}

export function describeAmount(value: Amount): string {
  if (typeof value === "number") return String(value);
  switch (value.kind) {
    case "stat": return describeAccess(writeTarget({ kind: "add", stat: value, amount: 0 })!);
    case "bonusOf": case "totalOf":
      return (value.kind === "bonusOf" ? "additive bonus to " : "total for ") +
        describeAccess(writeTarget({ kind: "add", stat: value.stat, amount: 0 })!);
    case "macro": {
      const label = ({ attrmod: "modifier", attrvalue: "score",
        totallevelcount: "character level", levelcount: "level", BAB: "base attack bonus", skillranks: "ranks",
      } as Record<string, string>)[value.name] ?? value.name;
      return value.id ? (value.displayName ?? value.id) + " " + label : label;
    }
    case "heroField": return value.displayName ?? value.id;
    case "plus": case "minus": case "times": case "minimum": case "maximum":
      return value.kind + "(" + describeAmount(value.left) + ", " + describeAmount(value.right) + ")";
    case "classScaling": return `base ${value.base} plus 1 per ${value.everyLevels} levels`;
    case "quotient": return "floor(" + describeAmount(value.value) + " / " + value.divisor + ")";
    default: return value.kind;
  }
}

export function describeEffect({action, target, owner}: Effect, omitOwner?: string) {
  const field = target ? describeAccess(target) : "";
  const amount = "amount" in action ? describeAmount(action.amount) : "";
  let text: string;
  switch (action.kind) {
    case "bonus": text = "adds " + amount + " " + action.bonusType + " to " + field; break;
    case "add": case "abilityValue": text = "adds " + amount + " to " + field; break;
    case "set": case "heroValue": text = "sets " + field + " to " + amount; break;
    case "multiply": text = "multiplies " + field + " by " + amount; break;
    case "capAt": case "floorAt": text = action.kind + "(" + field + ", " + amount + ")"; break;
    case "mark": case "unmark": text = (action.kind === "mark" ? "adds " : "removes ") + field; break;
    case "call": text = "calls " + action.procedure.id + " (opaque)"; break;
    case "situational": {
      text = "shows a note";
      if ("contribution" in action) {
        const { contribution, description, situation } = action;
        text += " on " + describeAccess(writeTarget(contribution)!) + " for " + describeAmount(contribution.amount) +
          " " + description + situation;
      } else text += " on " + pickName(action.target);
      break;
    }
    case "annotate": text = "appends to the name of " + pickName(action.target); break;
    case "damageNote": text = "shows extra damage for " + pickName(action.target); break;
    case "proficiency": text = "grants proficiency with matching weapons"; break;
    case "appendDescription": text = "appends to the description" +
      (action.target ? " of " + pickName(action.target) : ""); break;
    case "title": text = "sets the title" + (typeof action.label === "string" ? " to " + action.label : ""); break;
    case "when": case "each": case "eachBootstrap": case "ordered":
      throw Error("Expected an individual effect");
    default: throw Error("Unknown effect: " + (action satisfies never));
  }
  return owner.name === omitOwner ? text : owner.name + " " + text;
}

export const limit = (a: Action): a is Action & {kind: "floorAt" | "capAt"; amount: Amount} =>
  a.kind === "floorAt" || a.kind === "capAt";
export const note = (a: Action) => a.kind === "annotate" || a.kind === "appendDescription" ||
  a.kind === "title" || a.kind === "damageNote" || a.kind === "situational";
const assigned = (a: Action) => a.kind === "set" || a.kind === "heroValue" || a.kind === "title";

function requiredCounters(test: Predicate): [Counter, number][] {
  if (test.kind === "all") return test.terms.flatMap(requiredCounters);
  if (test.kind !== "compare" || test.op !== "equal") return [];
  const { left, right } = test;
  if (typeof left === "object" && left.kind === "counter" && typeof right === "number") return [[left, right]];
  if (typeof right === "object" && right.kind === "counter" && typeof left === "number") return [[right, left]];
  return [];
}

function requirements(effect: Effect) {
  return effect.parents.flatMap(block => block.kind === "when" ? requiredCounters(block.test) : []);
}

// Only prove disjointness when the two branches cannot run together.
export function concurrent(a: Effect, b: Effect) {
  if (a.owner.profile && b.owner.profile && a.owner.profile !== b.owner.profile) return false;
  for (const [counter, value] of requirements(a)) {
    for (const [other, amount] of requirements(b)) {
      if (counter !== other || value === amount) continue;
      // Each activation instance owns its amount. Other controls resolve
      // to the same parent adjustment across all its children.
      if (a.owner === b.owner || (a.owner.localCounter !== counter && b.owner.localCounter !== counter))
        return false;
    }
  }
  return true;
}

export function inSequence(effect: Effect) {
  return effect.parents.some(a => a.kind === "ordered");
}

function readConflict(reader: Effect, writer: Effect) {
  if (!writer.target || finalValue(writer.target)) return;
  if (limit(writer.action) && !inSequence(writer) && inSequence(reader)) return;
  const fields = note(reader.action) ? reader.guard.fields : reader.inputs.fields;
  const read = fields.find(field => overlaps(field, writer.target!));
  if (read) return "reads " + describeAccess(read) + " while another effect changes it";
}

// Pathfinder distributes group changes after ordinary adjustment effects.
// A selected skill could be a Knowledge skill even when its ID is unknown.
function distributesTo(group: Access, field: Access) {
  if (group.id === "svAll") return field.group === "save.Bonus" && field.id !== "svAll";
  if (group.id === "AllSkills") return field.group === "skill.Bonus" || field.id === "AllKnow";
  return group.id === "AllKnow" && field.group === "skill.Bonus" && (!field.id || field.id.startsWith("skKnow"));
}

// Preserve the actual write target for scheduling, but check whether a
// different field on the same pick can account for this contribution.
function separateModifier(action: Action) {
  if (action.kind === "bonus") return {
    target: pickAccess(action.target, action.additiveField),
    name: action.bonusType + (action.penalty ? " penalty" : " bonus"),
  };
  if (action.kind === "add" && action.stat.field === "Penalty")
    return { target: pickAccess(action.stat.target, "Bonus"), name: "penalty" };
}

function separateBonus(reader: Effect, writer: Effect, firstStep: Effect | undefined) {
  const change = writer.action;
  if (!("stat" in change) && change.kind !== "bonus") return;
  const modifier = separateModifier(change);
  const target = modifier?.target ?? writer.target!;
  const operation = reader.action.kind;
  // Group and member assignments operate on separate fields. Only
  // contributions need ordering here. Reads are still checked below.
  const contribution = change.kind === "add" || change.kind === "bonus";
  if (limit(reader.action) || (contribution && (operation === "set" || operation === "multiply"))) {
    const field = reader.target!;
    const separate = modifier && overlaps(target, field);
    const group = distributesTo(target, field);
    const member = distributesTo(field, target);
    if (limit(reader.action)) {
      if (separate) return "A field limit cannot include a separately stored " + modifier.name + ".";
      if (group) return "Hero Lab applies the group bonus after the individual limit.";
      if (member) return "A group limit cannot constrain a separate bonus to " + describeAccess(target) + ".";
    } else if (separate || group || member) {
      if (separate && change.kind === "add" && firstStep !== reader)
        return operation + " cannot change a separately stored penalty. Adjust the penalty at its source.";
      const advice = (reader.owner === writer.owner ? "Use" : "Move both effects into one group and use") +
        " sequenceOf with " + operation + " first";
      if (separate && change.kind === "bonus" && change.step === "enhancement" && reader.action.stat.step === "weaponAttack") {
        const amount = typeof change.amount === "number" ? change.amount : "amount";
        const stages = timing.enhancement.join(" ") + " → " + timing.weaponAttack.join(" ");
        return "Hero Lab applies equipment enhancements before weapon bonuses. " +
          `${advice}, then add(weaponBonus(weapon), enhancement(${amount})). [${stages}]`;
      }
      if (firstStep !== reader) {
        const reason = operation === "set" ? "set cannot overwrite " : "multiply cannot scale ";
        const source = group ? "a group bonus" :
          member ? "a bonus to " + describeAccess(target) : "a separately stored modifier";
        return reason + source + ". " + advice + ".";
      }
    }
  }
  // A shared guard is tested on entry to the sequence. Later steps
  // inherit those accesses, but only their own reads observe the write.
  let fields = reader.inputs.fields;
  if (firstStep === reader) {
    if (!note(reader.action)) return;
    fields = fields.slice(reader.guard.fields.length);
  } else if (firstStep === writer) {
    let shared = 0;
    for (const [index, block] of reader.parents.entries()) {
      if (block !== writer.parents[index]) break;
      shared += inputsOf(block).fields.length;
    }
    fields = fields.slice(shared);
  }
  if (modifier) {
    const field = fields.find(input => overlaps(target, input) || distributesTo(target, input));
    if (field) {
      const advice = (field.group === "skill.Bonus" || (field.group === "save.Bonus" && field.id !== "svAll"))
        ? " Use totalOf in a title or annotation to show the final total." : "";
      return "The additive field for " + describeAccess(field) + " excludes the separately stored " +
        modifier.name + "." + advice;
    }
  } else {
    const field = fields.find(input => distributesTo(target, input));
    if (field) return "The group bonus reaches " + describeAccess(field) +
      " later. Read the group directly or show the individual total with totalOf.";
  }
}

// Only siblings of the same sequence have an explicit order. Effects
// within one of its steps (such as a when block) still need checking.
export function ordered(a: Effect, b: Effect) {
  let common: Action | undefined;
  for (const [i, parent] of a.parents.entries()) {
    if (parent !== b.parents[i]) break;
    common = parent;
  }
  return common?.kind === "ordered";
}

function writeConflict(first: Effect, second: Effect) {
  const a = first.action, b = second.action;
  // Pairs ordered by different steps of a shared sequence were already
  // excluded. Only a standalone limit can follow an entire sequence.
  const left = inSequence(first), right = inSequence(second);
  if (left !== right && limit(left ? b : a)) return;
  if ((left && limit(a)) || (right && limit(b)))
    return "an outside change conflicts with a limit inside a sequence";
  if (assigned(a) || assigned(b)) return "assignment conflicts with another change";
  if (a.kind === "multiply" || b.kind === "multiply")
    return a.kind !== b.kind ? "multiplication conflicts with another change" : undefined;
  if (a.kind === "unmark" || b.kind === "unmark")
    return a.kind !== b.kind ? "removal conflicts with a tag grant" : undefined;
  if (limit(a) && limit(b) && a.kind !== b.kind && typeof a.amount === "number" && typeof b.amount === "number") {
    const [floor, cap] = a.kind === "floorAt" ? [a.amount,b.amount] : [b.amount,a.amount];
    if (floor > cap) return "fixed floor " + floor + " exceeds cap " + cap;
  }
}

// One occurrence per leaf, including repeated uses of the same declaration.
// Clone action nodes only. Pick, input and loop bindings depend on identity.
export class Analysis {
  readonly requiredMenus = new Set<string>();
  readonly effects = new Map<Action, Effect>();
  readonly batches = new BatchSchedule();

  finishBatches() {
    const moved = this.batches.finish();
    if (!moved.size) return;
    for (const effect of this.effects.values()) {
      if (!effect.slot) continue;
      const priority = moved.get(effect.slot.join("/"));
      if (priority !== undefined) effect.slot = [effect.slot[0], priority];
    }
  }
  readonly conflicts = new Set<string>();
  readonly details: string[] = [];

  constructor(readonly id: string, readonly name = id) {}

  get label() { return ruleLabel(this.id, this.name); }

  validate() {
    if (this.conflicts.size)
      throw Error(this.label + " has conflicting effects\n" + [...this.conflicts].join("\n"));
  }

  stable(block: Action) {
    const fields = inputsOf(block).fields;
    if (!fields.length) return true;
    const children = [...this.effects.values()].filter(e => e.parents.includes(block));
    for (const effect of this.effects.values()) {
      const target = effect.target;
      if (target && fields.some(field => overlaps(field, target)) && children.some(e => concurrent(e, effect))) return false;
    }
    return true;
  }

  collect(actions: readonly Action[], owner: Owner = { entry: this.id, name: this.name },
    parents: Action[] = [], guard: Inputs = { ready: undefined, fields: [] }): Action[] {
    if (!Array.isArray(actions)) throw Error("Expected an array of effects");
    return actions.map((original: Action) => {
      if (!original || typeof original !== "object" || !original.kind) throw Error("Expected a rule effect");
      const inputs = inputsOf(original, guard);
      if ("effects" in original) {
        if (!Array.isArray(original.effects)) throw Error("Expected an array of effects in " + original.kind);
        if (!original.effects.length) throw Error("Empty effect block");
        const block = { ...original, effects: [] as Action[] };
        block.effects = this.collect(original.effects, owner, [...parents, block], inputs);
        return block;
      }
      const action = { ...original };
      const target = action.kind === "title" ? { group: "title.name", id: owner.entry } : writeTarget(action);
      const effect: Effect = { action, owner, parents, inputs, guard, target, before: new Map() };
      if ("stat" in action && action.stat.step === "attributeBonus" && action.kind !== "add")
        this.conflicts.add(describeEffect(effect) + ". Ability scores only accept additions. Hero Lab calculates the score after bonuses.");
      for (const prior of this.effects.values()) {
        if (!concurrent(prior, effect)) continue;
        const firstStep = ordered(prior, effect) ? prior : undefined;
        const separate = separateBonus(prior, effect, firstStep) ?? separateBonus(effect, prior, firstStep);
        if (separate) {
          this.conflicts.add(describeEffect(prior) + " / " + describeEffect(effect) + " — " + separate);
          continue;
        }
        if (firstStep) continue;
        const reason = readConflict(prior, effect) ?? readConflict(effect, prior) ??
          (target && prior.target && overlaps(target, prior.target) ? writeConflict(prior, effect) : undefined);
        if (reason) {
          const message = describeEffect(prior) + " / " + describeEffect(effect) + " — " + reason;
          const bounds = limit(prior.action) && limit(effect.action) && !inSequence(prior) && !inSequence(effect);
          const advice = bounds ? "Choose compatible bounds." :
            prior.owner !== effect.owner
            ? "These effects run in separate groups. Remove the dependency or move both into one group."
            : "Use sequenceOf to specify the intended order.";
          this.conflicts.add(message + ". " + advice);
        }
      }
      this.effects.set(action, effect);
      return action;
    });
  }
}

export function analyzeAdjustment(input: Adjustment) {
  const analysis = new Analysis(input.id, input.source.name);
  const effects = analysis.collect(inspect(input.effects));
  const { profiles: source, ...rule } = input;
  const profiles = source?.map(profile => ({ ...profile, effects: analysis.collect(inspect(profile.effects ?? []),
    { name: profile.name, profile: profile.id, entry: input.id }) }));
  const grants = input.grants.map(grant => {
    if (!("effects" in grant)) return grant;
    const owner = { entry: grant.id, name: grant.kind + " " + grant.name,
      ...(grant.kind === "activation" && grant.amount && { localCounter: inspect(grant.amount) }) };
    const effects = analysis.collect(inspect(grant.effects), owner);
    // All instances use this same program. Two suffice to check interactions.
    if (grant.kind === "activation" && (grant.instances?.length ?? 0) > 1)
      analysis.collect(inspect(grant.effects), { ...owner, entry: grant.id + "#2", name: owner.name + " (another instance)" });
    return { ...grant, effects };
  });
  return { analysis, rule: { ...rule, effects, grants, ...(profiles && { profiles }) } };
}
