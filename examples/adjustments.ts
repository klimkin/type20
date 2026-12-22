// Independent Type20 examples inspired by ShadowChemosh's Pathfinder adjustments.
import {
  abilityDC, add, adjustment, choose, counter, criticalRange, damageType, hero, weaponBonus,
} from "type20/pf1";

const weapon = choose(hero.weapons);
const ability = choose(hero.classAbilities);
const amount = counter();

export const weaponAdjustment = adjustment({
  id: "pT20WBon", name: "Weapon Bonus", category: "Equipment",
  inputs: [weapon, amount],
  effects: [add(weaponBonus(weapon), amount)],
});

export const classDC = adjustment({
  id: "pT20ClsDC", name: "Class Ability DC", category: "Class",
  inputs: [ability, amount],
  effects: [add(abilityDC(ability), amount)],
});

const range = counter({ min: 1, max: 10 });
export const critical = adjustment({
  id: "pT20Crit", name: "Weapon Critical Range", category: "Equipment",
  help: "Each point lowers the minimum threat roll by one. Overrides Keen and Improved Critical.",
  inputs: [weapon, range],
  effects: criticalRange(weapon, range),
});

export const slashing = adjustment({
  id: "pT20Slash", name: "Weapon Damage Type, Slashing", category: "Equipment",
  inputs: [weapon],
  effects: damageType(weapon, "slashing", "replace"),
});

export default [weaponAdjustment, classDC, critical, slashing];
