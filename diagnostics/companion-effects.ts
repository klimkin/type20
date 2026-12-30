import {
  add, adjustment, armor, armorClassBonus, baseLandSpeed, catalog, checks, feat, floorDivide, set, shield, times,
} from "type20/pf1";

// Core Rulebook, Mage Armor and Slow. Use the installed adjustments for
// live comparison. These definitions supply the same sheet effects offline.
export const mageArmor = adjustment({
  id: "pT20Mage", name: "AAA Mage Armor", effects: [add(armorClassBonus, armor(4))],
});
export const slow = adjustment({
  id: "pT20Slow", name: "AAA Slow", effects: [
    add(armorClassBonus, -1), add(checks.attack, -1), add(checks.reflex, -1),
    set(baseLandSpeed, times(floorDivide(baseLandSpeed, 10), 5)),
  ],
});
export const barrier = adjustment({
  id: "pT20Shld", name: "AAA Shield", effects: [add(armorClassBonus, shield(2))],
});
const child = feat({ id: "fT20Child", name: "AAA Child", effects: [add(checks.will, 2)] });
export const grants = catalog({ name: "Training", records: [
  feat({ id: "fT20Other", name: "AAA Other", grants: ["fT20Child"] }),
  child, feat({ id: "fT20Parent", name: "AAA Parent", grants: ["fT20Child"] }),
] });
export const outputName = "CompanionProbe";
export default [mageArmor, slow, barrier, grants];
