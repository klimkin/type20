export const sizes = {
  fine: "Fine14", diminutive: "Dimin13", tiny: "Tiny12", small: "Small11", medium: "Medium0",
  large: "Large1", huge: "Huge2", gargantuan: "Gargant3", colossal: "Colossal4",
} as const;
export type Size = keyof typeof sizes;
export const maneuvers = { clumsy: "Clumsy", poor: "Poor", average: "Average", good: "Good", perfect: "Perfect" };
export type Maneuver = keyof typeof maneuvers;
export type Energy = "acid" | "cold" | "electricity" | "fire" | "sonic";
type CreatureTypes = typeof import("./references").creatureTypes;
export type RaceKind = CreatureTypes[keyof CreatureTypes];
export type NaturalAttack = Readonly<{
  kind: "bite" | "claws" | "gore" | "slam" | "tail slap" | "hooves" | "talons" | "wings" | "tentacles"
    | "sting" | "kick" | "pincers" | "constrict" | "rake" | "trample" | "rend" | "spikes";
  damage: "1" | "1d2" | "1d3" | "1d4" | "1d6" | "1d8" | "1d10" | "1d12" | "2d4" | "2d6" | "2d8" | "2d10"
    | "3d6" | "3d8" | "4d6" | "4d8" | "6d6";
  count?: number;
}>;
