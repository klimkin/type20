import {
  abilityScore, add, against, catalog, checks, circumstance, components, enhancement, gear, itemSpell,
  record, wondrousItem,
} from "type20/pf1";

export const outputName = "Gear";

// The original cape occupies the head slot and references a different spell entry for its tooltip.
const seeInvisibility = record(components.spells, "spSeeInv2");
const coldWeather = "cold weather";
const outfit = record(components.gear, "fClothCold");

export default catalog({
  name: "Gear",
  records: [
    wondrousItem({
      id: "ioT20Ghost", name: "Ghost cape", slot: "head", casterLevel: 6, school: "divination",
      description: "Cast See Invisibility once per day for 30 minutes.",
      uses: { count: 1, per: "day" },
      grants: [itemSpell(seeInvisibility, record(components.spells, "spSeeInv3"))],
    }),
    wondrousItem({
      id: "ioT20Belt", name: "Belt of strength +2", slot: "waist", cost: 4000, weight: 1,
      school: "transmutation", casterLevel: 8, effects: [add(abilityScore("STR"), enhancement(2))],
    }),
    gear({
      id: "gT20Cold", name: "Cold weather outfit", replaces: outfit.id,
      weight: 7, cost: 8, clothing: true, merge: true,
      description: "Grants a +5 circumstance bonus on Fortitude saves against cold weather.",
      combinedNote: against(coldWeather, add(checks.fortitude, circumstance(5))),
    }),
    gear({
      id: "gT20Furs", name: "Furs", replaces: "gFurs",
      weight: 5, cost: 12, clothing: true, merge: true,
      description: "Supplement a cold weather outfit. The bonus does not stack with Survival.",
      combinedNote: against(coldWeather, add(checks.fortitude, circumstance(2))),
      supplements: outfit,
    }),
  ],
});
