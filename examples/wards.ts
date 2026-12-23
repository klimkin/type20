import { checks, effectPools, morale, spellAdjustment } from "type20/pf1";

const ward = morale(2).consumable();
export default spellAdjustment({
  id: "pT20Wards",
  source: { name: "Ward practice" },
  layout: effectPools("T20Wd", {
    title: "Ward charges",
    instructions: "Each ward costs two charges when checked. Both wards can be active together.",
    policy: { cost: 2, spendOn: "activate", concurrency: "independent" },
  }),
  onAdd: [checks.fortitude, checks.reflex].flatMap(target => Array.from({ length: 4 }, () => ({ target, effect: ward }))),
  endWhen: "manual",
});
