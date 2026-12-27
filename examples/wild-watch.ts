import { checks, creatureTypes, drawRaces, effectPools, luck, spellAdjustment } from "type20/pf1";

const encounter = drawRaces({
  types: [creatureTypes.animal, creatureTypes.magicalBeast],
  count: 3, replacement: false, trace: "Wild watch",
});

export default spellAdjustment({
  id: "pT20Wild",source: { name: "Wild watch" },
  layout: effectPools("T20Wi",{
    title: "Wild watch",reroll: true,
    instructions: "Draw three different creatures. Animals grant Reflex and magical beasts grant Will.",
  }),
  onAdd: encounter.classify({
    animal: { target: checks.reflex, effect: luck(1).consumable() },
    magicalBeast: { target: checks.will, effect: luck(1).consumable() },
  }),
  endWhen: "manual",
});
