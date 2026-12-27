import { recordId, type CatalogRecord, type RecordRef } from "../compiler/records";
import { type CatalogOf, requireKind } from "./validation";
import { abilityId, abilityNames, type AbilityScore } from "./checks";
import { above, type Amount, type NativeRecord, type Predicate } from "../adjustment";

// Hero Lab macros own these checks. Type20 only names them.
const read = (name: string, ref?: RecordRef | CatalogRecord,
  displayName = !ref || typeof ref === "string" ? undefined : "identity" in ref ? ref.identity.name : ref.kind === "reference" ? ref.name : ref.displayName): Amount =>
  ({ kind: "macro", name, ...(ref !== undefined && { id: recordId(ref) }),
    ...(displayName && { displayName }) });
const has = <K extends string>(name: string, ...kinds: K[]) => (ref: RecordRef<K> | CatalogOf<K>): Predicate =>
  above(read(name, requireKind(ref, ...kinds)), 0);

export const hasFeat = has("hasfeat", "feat");
export const hasAbility = has("hasability", "ability", "classAbility");
export const hasRace = has("hasrace", "race");
export const hasType = has("hastype", "creatureType");
export const skillRanks = (skill: NativeRecord<"skill">): Amount => read("skillranks", requireKind(skill, "skill"));
export function classLevels(classTag: string): Amount {
  if (typeof classTag !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(classTag) || /^cHelp/i.test(classTag))
    throw Error('Expected a class tag such as classLevels("Ranger"), not a class helper');
  return read("levelcount", classTag);
}
export const characterLevel = read("totallevelcount");
export const baseAttack = read("BAB");
export const abilityScore = (score: AbilityScore) => ({
  kind: "stat", target: { kind: "fixed", type: "attribute", id: abilityId(score), displayName: abilityNames[score] },
  field: "Bonus", step: "attributeBonus",
} as const);
// Ready once Hero Lab has worked out attributes: in the value and uses of an ability.
export function abilityModifier(score: AbilityScore): Amount {
  // Array callbacks receive the index and source in addition to the score.
  const mapped = arguments.length === 3 && Number.isInteger(arguments[1]) &&
    Array.isArray(arguments[2]) && arguments[2][arguments[1]] === score;
  if (arguments.length !== 1 && !mapped) throw Error("Use maximum(abilityModifier(score), minimum) for a lower bound");
  return read("attrmod", abilityId(score), abilityNames[score]);
}
