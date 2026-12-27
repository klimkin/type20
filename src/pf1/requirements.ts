import { recordId, type CatalogRecord, type RecordRef } from "../compiler/records";
import { checkOptions } from "../compiler/identity";
import { type CatalogOf, requireKind, signedInteger } from "./validation";
import { abilityId, abilityNames, type AbilityScore } from "./checks";
import { above, maximum, type Amount, type NativeRecord, type Predicate } from "../adjustment";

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
export function abilityModifier(score: AbilityScore, options: { minimum?: number } = {}): Amount {
  checkOptions(options, ["minimum"], "Ability modifier");
  const { minimum } = options;
  if (minimum !== undefined) signedInteger(minimum, "minimum modifier");
  const id = abilityId(score);
  if (minimum === 1) return read("attrbonus1", id, abilityNames[score]);
  const value = read("attrmod", id, abilityNames[score]);
  return minimum === undefined ? value : maximum(value, minimum);
}
