import { add, adjustment, attackBonus, checks, initiativeBonus, morale, penalty, senses, spellAdjustment } from "type20/pf1";

export const rally = spellAdjustment({
  id: "pRally", source: { name: "Rally" }, layout: { kind: "pools", prefix: "Rly", view: "effects" },
  onAdd: [
    { target: checks.initiative, effect: morale(3).consumable() },
    { target: checks.initiative, effect: morale(3).consumable() },
    { target: checks.will, effect: penalty(2).persistent() },
  ],
  endWhen: "manual",
});

export const styles = adjustment({
  id: "pStyles", name: "Training styles",
  profiles: [
    { id: "stQuick", name: "Quick", effects: [add(initiativeBonus, 2)] },
    { id: "stSharp", name: "Sharp", effects: [add(attackBonus, 1)], grants: [senses.scent] },
  ],
});
