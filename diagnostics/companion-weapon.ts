import { add, adjustment, enhancement, forEach, hero, weaponBonus } from "type20/pf1";

// Toggle on a disposable hero carrying a +1 longsword. Compare both
// attack and damage in the Armory before, during and after the effect.
export default adjustment({
  id: "pT20Edge", name: "AAA Weapon Enhancement",
  effects: [forEach(hero.weapons, weapon => [add(weaponBonus(weapon), enhancement(2))])],
});
export const outputName = "CompanionWeapon";
