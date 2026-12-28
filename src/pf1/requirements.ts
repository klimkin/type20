import { node } from "../adjustment/nodes";
import type { ValueMacro, valueMacros } from "./macros";
import { recordId, recordName, type CatalogRecord, type RecordRef } from "../compiler/records";
import { type Reference, requireKind, requireNative } from "./validation";
import { abilityId, abilityNames, type AbilityScore } from "./checks";
import { above, type Amount, type NativeRecord, type Predicate } from "../adjustment";

// Hero Lab macros own these checks. Type20 only names them.
type BareMacro = { [K in ValueMacro]: (typeof valueMacros)[K]["argument"] extends "none" ? K : never }[ValueMacro];
type ReadArgs = [name: BareMacro] |
  [name: Exclude<ValueMacro, BareMacro>, ref: RecordRef | CatalogRecord, displayName?: string];
const read = (...[name, ref, displayName = ref && recordName(ref)]: ReadArgs): Amount =>
  node({ kind: "macro", name, ...(ref !== undefined && { id: recordId(ref) }),
    ...(displayName && { displayName }) });
const has = <K extends string>(name: Extract<ValueMacro, `has${string}`>, ...kinds: K[]) => (ref: Reference<K>): Predicate =>
  above(read(name, requireKind(ref, ...kinds)), 0);

export const hasFeat = has("hasfeat", "feat");
export const hasAbility = has("hasability", "ability", "classAbility");
export const hasRace = has("hasrace", "race");
export const hasType = has("hastype", "creatureType");
export const skillRanks = (skill: NativeRecord<"skill">): Amount => read("skillranks", requireNative(skill, "skill"));
export function classLevels(classTag: string): Amount {
  if (typeof classTag !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(classTag) || /^cHelp/i.test(classTag))
    throw Error('Expected a class tag such as classLevels("Ranger"), not a class helper');
  return read("levelcount", classTag);
}
export const characterLevel = read("totallevelcount");
export const baseAttack = read("BAB");
export const abilityScore = (score: AbilityScore) => node({
  kind: "stat", target: { kind: "fixed", type: "attribute", id: abilityId(score), displayName: abilityNames[score] },
  field: "Bonus", step: "attributeBonus",
});
// Ready once Hero Lab has worked out attributes: in the value and uses of an ability.
export function abilityModifier(score: AbilityScore, ...extra: never[]): Amount {
  if (extra.length) throw Error("abilityModifier takes one score. Use maximum(abilityModifier(score), minimum) for a lower bound");
  return read("attrmod", abilityId(score), abilityNames[score]);
}
