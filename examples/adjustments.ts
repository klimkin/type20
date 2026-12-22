// Independent Type20 examples inspired by ShadowChemosh's Pathfinder adjustments.
import { abilityDC, add, adjustment, choose, counter, hero, weaponBonus } from "type20/pf1";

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

export default [weaponAdjustment, classDC];
