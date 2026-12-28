import { describeInput } from "../compiler/identity";
import { checkTarget, pickType } from "../compiler/queries";
import type { Action, Amount, Label, Predicate, Stat } from "../adjustment/nodes";
import type { PickRef } from "../adjustment/nodes";
import type { Step } from "../adjustment";
import { timing } from "./timing";
import { valueMacros } from "./macros";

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

type Observe = (access: Access) => Read;

// Direct builds skip TypeScript. Validate each expression in its expected
// role as we walk its dependencies, before scheduling or lowering it.
function invalid(expected: string, input: unknown): never {
  const actual = input == null ? String(input) : typeof input === "object" && "kind" in input
    ? String(input.kind) : typeof input;
  throw Error("Expected " + expected + ", received " + actual + " (" + describeInput(input) + ")");
}

function checkExpressionTarget(node: Amount | Label | Predicate | Action) {
  if (!node || typeof node !== "object") return;
  if ("target" in node && node.kind !== "appendDescription") checkTarget(node.target, node.kind);
  if ("stat" in node) {
    checkTarget(node.stat, node.kind);
    if (node.stat.kind !== "stat") throw Error("Expected a numeric target for " + node.kind);
    checkTarget(node.stat.target, node.kind);
  }
}

function tagReads(value: Extract<Amount | Label, { group: string }>, onRead?: Observe) {
  const { target, group } = value;
  if (target.kind === "definition" || target.kind === "definitionChoice" || target.kind === "bootstrap") return;
  return onRead?.(tagAccess(target, group));
}

export function amountReads(value: Amount, onRead?: Observe): Read {
  const read = (part: Amount) => amountReads(part, onRead);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw Error("Expected an integer amount");
    return;
  }
  checkExpressionTarget(value);
  switch (value?.kind) {
    case "counter": case "parameter": case "savedCount": case "definitionValue": return;
    case "macro": {
      const { name, id } = value;
      if (typeof name !== "string" || !Object.hasOwn(valueMacros, name))
        throw Error("Unknown numeric expression: " + describeInput(name));
      const { argument, step } = valueMacros[name];
      if (argument === "none") {
        if (id !== undefined) throw Error(name + " takes no argument");
      } else {
        if (typeof id !== "string" || !id) throw Error("Expected " + argument + " ID for " + name);
        if (argument === "attribute") onRead?.(scoreAccess(id, value.displayName));
      }
      return step ? { step, source: name } : undefined;
    }
    case "classScaling": case "sourceLevel": return { step: "afterLevels", source: "sourceClassLevel" };
    case "heroField": return onRead?.({ group: "hero." + value.id, displayName: value.displayName ?? value.id });
    case "bonusOf": return onRead?.(fieldAccess(value.stat));
    case "totalOf": return { step: "presentation", source: "totalOf" };
    case "stat":
      if (value.check) throw Error("A check target is not a number. Use bonusOf for its additive field or totalOf for an individual skill or save.");
      if (value.step === "attributeBonus" || value.field === "aModBonus") {
        if (value.target.kind === "fixed") onRead?.(scoreAccess(value.target.id, value.target.displayName));
        return { step: "scoresReady", source: value.step === "attributeBonus" ? "abilityScore" : value.field };
      }
      if (value.step === "presentation" || value.step === "actorSummary")
        return { step: value.step, source: value.field };
      return onRead?.(fieldAccess(value));
    case "tagMax": return tagReads(value, onRead);
    case "indexed": return latest(read(value.stat), read(value.index));
    case "plus": case "minus": case "times": case "minimum": case "maximum":
      return latest(read(value.left), read(value.right));
    case "quotient": return read(value.value);
    default: return invalid("a number or numeric expression", value satisfies never);
  }
}

function labelReads(value: Label, onRead: Observe): Read {
  if (typeof value === "string") return;
  checkExpressionTarget(value);
  switch (value?.kind) {
    case "text": case "name": case "id": case "definitionCount": return;
    case "tagIds": case "tagNames": return tagReads(value, onRead);
    case "signed": case "numberText": return amountReads(value.value, onRead);
    case "attackSeries": return latest(amountReads(value.first, onRead), amountReads(value.count, onRead));
    case "join":
      if (!Array.isArray(value.parts)) throw Error("Expected an array of labels in join");
      return value.parts.map(part => labelReads(part, onRead)).reduce(latest, undefined);
    default: return invalid("text or a label expression", value satisfies never);
  }
}

export function conditionReads(test: Predicate, onRead?: Observe): Read {
  checkExpressionTarget(test);
  switch (test?.kind) {
    case "hasBootstrap": case "definitionIs": case "exists": return;
    case "matches": return onRead?.(tagAccess(test.target, test.filter.group, test.filter.tag));
    case "compare": return latest(amountReads(test.left, onRead), amountReads(test.right, onRead));
    case "any": case "all":
      if (!Array.isArray(test.terms)) throw Error("Expected an array of conditions in " + test.kind);
      return test.terms.map(term => conditionReads(term, onRead)).reduce(latest, undefined);
    default: return invalid("a condition", test satisfies never);
  }
}

export class TimingError extends Error {
  constructor(message: string, readonly detail: string, step: Step, input: Step) {
    super(`${message} [${timing[step].join(" ")} → ${timing[input].join(" ")}]`);
  }
}

export function schedule(step: Step, input: Read, id: string): Step {
  if (typeof step !== "string" || !Object.hasOwn(timing, step))
    throw Error(id + " — Unknown effect stage: " + describeInput(step));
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
  const detail = `${step} at ${timing[step].join("/")} requires ${input.source} at ${timing[input.step].join("/")}`;
  if (input.source === "hasability")
    throw new TimingError(id + ". Hero Lab resolves hasAbility too late for this effect. " +
      "Use hasRecord with a reference if the presence of a live record is enough.", detail, step, input.step);
  if (input.source === "totalOf")
    throw new TimingError(id + ". Hero Lab calculates the final total too late for this effect. Use totalOf in a title or annotation.", detail, step, input.step);
  const targets: Partial<Record<Step, string>> = {
    attributeBonus: "ability score bonuses", conditionBonus: "condition bonuses",
    replaceType: "damage type replacements", extendType: "damage type additions",
    checks: "check bonuses", damage: "damage bonuses", weaponAttack: "weapon bonuses",
    abilities: "class abilities", abilityValue: "ability values", enhancement: "equipment enhancements",
  };
  const sources: Record<string, string> = {
    abilityScore: "the final ability score", attrvalue: "the final ability score", attrmod: "the ability modifier",
    skillranks: "skill ranks", BAB: "base attack bonus",
    levelcount: "class level", totallevelcount: "character level", sourceClassLevel: "class level",
    "preceding sequence step": "the preceding sequence step",
  };
  const source = sources[input.source] ?? "the required value";
  const deadline = step === "naturalArmor" ? "Natural armor is calculated" :
    "Hero Lab must apply " + (targets[step] ?? "this change");
  const available = input.source === "skillranks" ? "are known" : "is available";
  const reason = `${deadline} before ${source} ${available}.`;
  throw new TimingError(`${id}. ${reason}`, detail, step, input.step);
}

// An unknown pick can overlap any fixed pick. A whole-group read,
// wildcard deletion or computed tag can overlap any tag in the group.
export type Access = { group: string; displayName?: string; id?: string; tag?: string };

// The selected form establishes size before equipment is adjusted.
export function finalValue({ group }: Access) {
  return group === "hero.tSize" || group.startsWith("attribute.");
}

export function overlaps(a: Access, b: Access) {
  return a.group === b.group && (!a.id || !b.id || a.id === b.id) &&
    (!a.tag || !b.tag || a.tag === b.tag);
}

export function pickName(target: PickRef) {
  const type = pickType(target);
  return target.kind === "fixed" ? target.displayName ?? target.id :
    target.kind === "choice" ? "the chosen " + type : target.kind === "member" ? "each " + type : "the " + type;
}

export function pickAccess(target: PickRef, name: string): Access {
  const type = pickType(target);
  const owner = "from" in target ? target.from.minion?.id ?? target.from.gizmo?.entity : undefined;
  const displayName = pickName(target);
  return { group: (owner ? owner + "/" : "") + type + "." + name, displayName,
    ...(target.kind === "fixed" && { id: target.id }) };
}

function fieldAccess({ target, field, displayName }: Pick<Stat, "target" | "field" | "displayName">): Access {
  const access = pickAccess(target, field);
  return displayName ? { ...access, displayName } : access;
}

// Hero Lab includes every bonus type in the final score and modifier.
function scoreAccess(id: string, displayName = id): Access {
  return { group: "attribute." + id, displayName };
}

function tagAccess(target: PickRef, group: string, tag?: string): Access {
  const access = pickAccess(target, "tag." + group);
  return tag !== undefined && tag !== "?" ? { ...access, tag } : access;
}

export function writeTarget(action: Action): Access | undefined {
  const stat = "stat" in action ? action.stat : action.kind === "bonus" ? action : undefined;
  if (stat) {
    if (stat.step === "attributeBonus" && stat.target.kind === "fixed") return scoreAccess(stat.target.id, stat.target.displayName);
    return fieldAccess(stat);
  }
  switch (action.kind) {
    case "heroValue": return { group: "hero." + action.id, displayName: action.displayName ?? action.id };
    case "abilityValue": return { group: "ability.abValue", id: action.id, displayName: action.displayName ?? action.id };
    case "mark": case "unmark": return tagAccess(action.target, action.group, action.tag);
  }
}

export type Inputs = { ready: Read; fields: readonly Access[] };

export function inputsOf(action: Action, guard: Inputs = { ready: undefined, fields: [] }): Inputs {
  const fields = [...guard.fields];
  const observe = (access: Access) => {
    fields.push(access);
    return undefined;
  };
  let ready = guard.ready;
  checkExpressionTarget(action);
  switch (action.kind) {
    case "add": case "set": case "multiply": case "capAt": case "floorAt":
    case "bonus": case "abilityValue": case "heroValue":
      ready = latest(ready, amountReads(action.amount, observe));
      break;
    case "title": case "appendDescription": case "annotate": case "damageNote": case "situational":
      ready = latest(ready, labelReads(action.label, observe));
      break;
    case "when":
      ready = latest(ready, conditionReads(action.test, observe));
      break;
    case "each":
      for (const filter of action.item.from.filters ?? [])
        observe(tagAccess(action.item, filter.group, filter.tag));
      break;
    case "call": case "ordered": case "eachBootstrap": case "proficiency": case "mark": case "unmark": break;
    default: invalid("a rule effect", action satisfies never);
  }
  return { ready, fields };
}
