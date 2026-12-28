import { bonusItems, squarePrice } from "type20/bonus-items";
import { hitDice } from "type20/pf1";

export const outputName = "Outfitter";

const purchase = { defaultSlot: "headband", excludedSlots: ["armor", "rune"] } as const;
const price = { formula: squarePrice, extra: 1.5, offSlot: 0.5 };

export default bonusItems({
  name: "Outfitter", author: "Type20 contributors",
  procedures: { name: "PatName", weight: "PatWeight", warning: "PatWarn" },
  warning: (positions, plural) =>
    "Extra fitting charge for " + positions + (plural ? " choices." : " choice."),
  slots: [
    { slot: "headband", noun: "Headband" },
    { slot: "waist", noun: "Belt", weight: 1 },
    { slot: "feet", noun: "Waders", weight: 2 },
    { slot: "hands", noun: "Gloves" },
    { slot: "ring", noun: "Ring" },
  ],
  items: [
    {
      id: "ioPatStat", name: "Outfitter ability item", target: "ability",
      form: { ...purchase, id: "T20Outfit", panel: "Outfitter ability item",
        title: "Fit an ability item", template: "Choose abilities and a strength" },
      bonus: "enhancement", count: 3, initialPick: "DEX", choices: [1, 2, 3, 4, 5, 6], initial: 2,
      required: "Select an ability to enhance.",
      ranks: { attribute: "INT", every: 2, count: 3, amount: hitDice },
      pricing: { ...price, base: 1000 }, caster: { multiplier: 2, extra: 4 },
      checkSlot: "PatBody", affinity: { preferred: { Mental: ["headband"], Physical: ["waist"] } },
      naming: {
        groups: {
          Mental: { pair: "Insight", trio: "Foresight" },
          Physical: { pair: "Balance", trio: "Endurance" },
        },
        adjectives: { STR: "Steady", DEX: "Quick", CON: "Hardy", INT: "Deep", WIS: "Clear", CHA: "Bold" },
      },
      description: "Enhance up to three abilities. Every two points of Intelligence unlock one skill with ranks equal to your Hit Dice. Keep any higher item grant.",
    },
    {
      id: "ioPatSkill", name: "Outfitter skill item", target: "skill",
      form: { ...purchase, id: "T20Trade", panel: "Outfitter skill item",
        title: "Fit a trade item", template: "Choose skills and a training bonus" },
      bonus: "competence", count: 3, min: 1, max: 20, required: "Select a skill to practice.",
      pricing: { ...price, base: 100 }, caster: { divisor: 5, multiplier: 2, extra: 4 },
      checkSlot: "PatTrade", affinity: {
        universalSlots: ["ring"], unrestricted: ["Profession"],
        preferred: { skSwim: ["feet"], skClimb: ["hands"], Knowledge: ["headband"] },
      },
      description: "Train up to three skills at the same bonus. Rings suit any skill. A profession works in any slot.",
    },
  ],
});
