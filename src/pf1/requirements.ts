import type { RecordRef } from "../compiler/records";
import { requireKind } from "./validation";
import { abilityId, abilityNames, type AbilityScore } from "./checks";
import { above, maximum, type Amount, type NativeRecord, type Predicate } from "../adjustment";

// Hero Lab macros own these checks. Type20 only names them.
const read = (name: string, ref?: RecordRef,
  displayName = typeof ref === "object" ? ref.kind === "reference" ? ref.name : ref.displayName : undefined): Amount =>
  ({ kind: "macro", name, ...(ref !== undefined && { id: typeof ref === "string" ? ref : ref.id }),
    ...(displayName && { displayName }) });
const has = <K extends string>(name: string, ...kinds: K[]) => (ref: RecordRef<K>): Predicate =>
  above(read(name, requireKind(ref, ...kinds)), 0);

export const hasFeat = has("hasfeat", "feat");
export const hasAbility = has("hasability", "ability", "classAbility");
export const hasRace = has("hasrace", "race");
export const hasType = has("hastype", "creatureType");
export const skillRanks = (skill: NativeRecord<"skill">): Amount => read("skillranks", requireKind(skill, "skill"));
export const classLevels = (classTag: string): Amount => read("levelcount", classTag);
export const characterLevel = read("totallevelcount");
export const baseAttack = read("BAB");
export const abilityScore = (score: AbilityScore) => ({
  kind: "stat", target: { kind: "fixed", type: "attribute", id: abilityId(score), displayName: abilityNames[score] },
  field: "Bonus", step: "attributeBonus",
} as const);
// Ready once Hero Lab has worked out attributes: in the value and uses of an ability.
export function abilityModifier(score: AbilityScore, { minimum }: { minimum?: number } = {}): Amount {
  const id = abilityId(score);
  if (minimum === 1) return read("attrbonus1", id, abilityNames[score]);
  const value = read("attrmod", id, abilityNames[score]);
  return minimum === undefined ? value : maximum(value, minimum);
}
