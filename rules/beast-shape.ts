import { adjustment, polymorph, polymorphGroup, transformationProfiles, type Transformation } from "type20/pf1";
import { bestiary } from "./catalog/bestiary";
import { powers } from "./catalog/powers";

// Keep the original sample's filename and saved adjustment / profile IDs.
export const outputName = "Beast-Shape";
const animals = {
  small: { dexterity: 2, naturalArmor: 1 },
  medium: { strength: 2, naturalArmor: 2 },
};
const moreAnimals = {
  ...animals,
  tiny: { dexterity: 4, strength: -2, naturalArmor: 1 },
  large: { strength: 4, dexterity: -2, naturalArmor: 4 },
};
const allAnimals = {
  ...moreAnimals,
  diminutive: { dexterity: 6, strength: -4, naturalArmor: 1 },
  huge: { strength: 6, dexterity: -4, naturalArmor: 6 },
};
const magical = {
  small: { dexterity: 4, naturalArmor: 2 },
  medium: { strength: 4, naturalArmor: 4 },
};

const second = ["grab", "pounce", "trip"] as const;
const third = [...second, "constrict", "ferocity", "jet", "poison", "rake", "trample", "web"] as const;

export const tiers = [
  {
    bodies: { animal: animals },
    climb: 30, fly: 30, maneuver: "average", swim: 30, darkvision: 60, powers: [],
  },
  {
    bodies: { animal: moreAnimals },
    climb: 60, fly: 60, maneuver: "good", swim: 60, darkvision: 60, powers: second,
  },
  {
    bodies: { animal: allAnimals, "magical beast": magical },
    climb: 90, fly: 90, maneuver: "good", swim: 90, burrow: 30, blindsense: 30, darkvision: 60, powers: third,
  },
  {
    bodies: {
      animal: allAnimals,
      "magical beast": {
        ...magical,
        tiny: { strength: -2, dexterity: 8, naturalArmor: 3 },
        large: { strength: 6, dexterity: -2, constitution: 2, naturalArmor: 6 },
      },
    },
    climb: 90, fly: 120, maneuver: "good", swim: 120, burrow: 60, blindsense: 60, darkvision: 90, tremorsense: 60,
    powers: [...third, "breath weapon", "rend", "roar", "spikes"], resistance: 20,
  },
] as const satisfies readonly Transformation[];

const ranks = ["I", "II", "III", "IV"];
export default tiers.map((tier, i) => adjustment({
  id: `pT20Beast${i + 1}`, name: `Beast Shape ${ranks[i]}`, placement: "spell", exclusive: polymorphGroup,
  help: "Choose one form. Disable other polymorphs first. Duration 1 minute per caster level. Use the spell DC for granted powers. Check form-dependent abilities and item use with your GM.",
  effects: polymorph(),
  profiles: transformationProfiles(`t20B${i + 1}`, bestiary, tier, powers),
}));
