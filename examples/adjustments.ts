// Independent Type20 examples inspired by ShadowChemosh's Pathfinder adjustments.
import {
  adjustAbilityDC, add, adjustment, choose, counter, criticalRange, damageType, hero, weaponBonus,
  above, forEach, knowledge, skillBonus, when, where,
  annotate, attackCount, extraDamage, feats, join, minus, nameOf, rangedAttack, sequence, text, title,
  activation, attackBonus, boostSkills, categories, damageBonus, senses, signed,
} from "type20/pf1";

const weapon = choose(hero.weapons);
const ability = choose(hero.classAbilities);
const amount = counter();

export const weaponAdjustment = adjustment({
  id: "pT20WBon", name: "Weapon Bonus", category: categories.equipment,
  inputs: [weapon, amount],
  effects: [add(weaponBonus(weapon), amount)],
});

export const classDC = adjustment({
  id: "pT20ClsDC", name: "Class Ability DC", category: categories.classes,
  inputs: [ability, amount],
  effects: adjustAbilityDC(ability, amount),
});

const range = counter({ min: 1, max: 10 });
export const critical = adjustment({
  id: "pT20Crit", name: "Weapon Critical Range", category: categories.equipment,
  help: "Each point lowers the minimum threat roll by one. Overrides Keen and Improved Critical.",
  inputs: [weapon, range],
  effects: criticalRange(weapon, range),
});

export const slashing = adjustment({
  id: "pT20Slash", name: "Weapon Damage Type, Slashing", category: categories.equipment,
  inputs: [weapon],
  effects: damageType(weapon, "slashing", "replace"),
});

export const study = adjustment({
  id: "pT20Study", name: "Knowledge Skill Bonus", category: categories.skills,
  inputs: [amount],
  effects: [when(above(amount, 0),
    forEach(where(hero.skills, knowledge), skill => [add(skillBonus(skill), amount)]),
  )],
});

const damage = text("+1d6 Fire");
export const elemental = adjustment({
  id: "pT20Elem", name: "Weapon Elemental Damage", category: categories.equipment,
  inputs: [weapon, damage],
  effects: [extraDamage(weapon, damage), title(join(nameOf(weapon), " ", damage))],
});

const first = minus(rangedAttack(weapon), 2);
export const volley = adjustment({
  id: "pT20Volley", name: "Rapid Shot Preview", category: categories.feats,
  inputs: [weapon],
  effects: [when(feats.rapidShot,
    annotate(weapon, join(" [RS ", signed(first), "/", sequence(first, attackCount(weapon), -5), "H]")))],
});

const enemy = text("Enemy");
const bonus = counter({ min: 2, max: 8 });
export const ranger = adjustment({
  id: "pT20Enemy", name: "Favored Enemy", placement: "conferred",
  help: "Enter the enemy in Source. Activate only against that enemy and set the bonus on In-Play.",
  inputs: [enemy],
  grants: [activation({
    id: "aT20Enemy", name: "Favored Enemy", amount: bonus,
    effects: [
      add(attackBonus, bonus), add(damageBonus, bonus),
      ...boostSkills(bonus, "bluff", "knowledge", "perception", "senseMotive", "survival"),
      title(join("Against ", enemy, " ", signed(bonus))),
    ],
  })],
});

export const nightSight = adjustment({
  id: "pT20Night", name: "Low-Light Vision", category: categories.race,
  grants: [senses.lowLight],
});

export default [weaponAdjustment, classDC, critical, slashing, study, elemental, volley, ranger, nightSight];
