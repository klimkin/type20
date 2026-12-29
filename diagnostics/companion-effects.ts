import {
  add, adjustment, armor, armorClassBonus, baseLandSpeed, checks, floorDivide, set, times,
} from "type20/pf1";

// Core Rulebook, Mage Armor and Slow. Use the installed adjustments for
// live comparison. These definitions supply the same sheet effects offline.
export const mageArmor = adjustment({
  id: "pT20Mage", name: "Mage Armor", effects: [add(armorClassBonus, armor(4))],
});
export const slow = adjustment({
  id: "pT20Slow", name: "Slow", effects: [
    add(armorClassBonus, -1), add(checks.attack, -1), add(checks.reflex, -1),
    set(baseLandSpeed, times(floorDivide(baseLandSpeed, 10), 5)),
  ],
});
export default [mageArmor, slow];
