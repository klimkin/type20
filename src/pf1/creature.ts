export type Size = "diminutive" | "tiny" | "small" | "medium" | "large" | "huge";
export type Maneuver = "clumsy" | "poor" | "average" | "good" | "perfect";
export type Energy = "acid" | "cold" | "electricity" | "fire" | "sonic";
export type Power = "grab" | "trip" | "pounce" | "poison" | "ferocity" | "web" | "breath weapon" | "roar";
export type NaturalAttack = Readonly<{
  kind: "bite" | "claws" | "gore" | "slam" | "tail slap" | "hooves" | "talons" | "wings" | "tentacles"
    | "sting" | "kick" | "pincers" | "constrict" | "rake" | "trample" | "rend" | "spikes";
  damage: "1" | "1d2" | "1d3" | "1d4" | "1d6" | "1d8" | "1d10" | "1d12" | "2d4" | "2d6" | "2d8" | "2d10"
    | "3d6" | "3d8" | "4d6" | "4d8" | "6d6";
  count?: number;
}>;

// Base creature facts are independent of the spell and of the caster.
export type Creature = Readonly<{
  name: string; key: string; book: number; sourceName?: string;
  kind: "animal" | "magical beast";
  size: Size;
  speed: number; reach: number; reachNote?: string;
  climb?: number; fly?: number; maneuver?: Maneuver; swim?: number; burrow?: number; jet?: number;
  lowLight?: boolean; scent?: boolean; darkvision?: number;
  blindsense?: number; blindsight?: number; tremorsense?: number;
  attacks: readonly NaturalAttack[];
  otherAttacks?: readonly string[];
  abilities?: readonly Power[];
  protection?: readonly Energy[];
  vulnerable?: readonly Energy[];
}>;
