import { checks, effectPools, luck, spellAdjustment } from "type20/pf1";

export default spellAdjustment({
  id: "pT20Res",
  source: { name: "Watch reserve" },
  layout: effectPools("Watch", {
    title: "Watch reserve",instructions: "Spend a charge to improve initiative for one roll.",
    storage: { version: "W1" },
  }),
  onAdd: Array.from({ length: 12 }, () => ({ target: checks.initiative,effect: luck(1).consumable() })),
  endWhen: "manual",
});
