import { above, type Amount, type NativeRecord, type Predicate } from "../adjustment";

// Hero Lab macros own these checks. Type20 only names them.
type Ref = string | NativeRecord;
const read = (name: string, ref?: Ref): Amount =>
  ({ kind: "macro", name, ...(ref !== undefined && { id: typeof ref === "string" ? ref : ref.id }) });
const has = (name: string) => (ref: Ref): Predicate => above(read(name, ref), 0);

export const hasFeat = has("hasfeat");
export const hasAbility = has("hasability");
export const hasRace = has("hasrace");
export const hasType = has("hastype");
export const skillRanks = (skill: NativeRecord<"skill">): Amount => read("skillranks", skill);
export const classLevels = (classTag: string): Amount => read("levelcount", classTag);
export const characterLevel = read("totallevelcount");
export const baseAttack = read("BAB");
export const abilityScore = (id: "aSTR" | "aDEX" | "aCON" | "aINT" | "aWIS" | "aCHA"): Amount => read("attrvalue", id);
