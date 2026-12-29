import {
  abilityModifier, abilityScore, add, adjustment, alchemical, armorClassBonus, checks, choose, circumstance,
  competence, components, counter, damageBonus, deflection, dodgeBonus, enhancement, equal, forEach,
  hero, insight, luck, morale, naturalArmorBonus, pickOf, profane, record, skills, resistance,
  sacred, skillBonus, speedBonus, trait, weaponBonus, when, type Amount, type BonusType,
} from "type20/pf1";

const mode = counter({ min: 0, max: 24, initial: 0 });
const stealth = skillBonus(pickOf(skills.stealth));
const three = abilityModifier("CHA");
// Modes 1–10 in docs/bonus-verification.md. Mode 11 handles the two specialized types.
type General = Exclude<BonusType, "resistance" | "deflection" | "armor" | "shield">;
export const bonuses: { [K in General]: (amount: Amount) => { type: K; amount: Amount } } = {
  alchemical, competence, enhancement, insight, luck, morale, profane, sacred, trait, circumstance,
};

export const stacking = adjustment({
  id: "pT20Stack", name: "Type20 Stacking", inputs: [mode],
  help: "Disposable hero only. See docs/bonus-verification.md for the expected sheet at each step.",
  grants: ["wLongsword", "wRapier"].map(id => record(components.weapons, id)),
  effects: [
    add(abilityScore("CHA"), 6),
    ...Object.values(bonuses).map((bonus, i) => when(equal(mode, i + 1),
      add(checks.saves, bonus(2)), add(checks.reflex, bonus(1)), add(checks.will, bonus(three)),
      add(stealth, bonus(three)), add(checks.skills, bonus(2)),
      add(checks.initiative, bonus(2)), add(checks.initiative, bonus(three)))),
    when(equal(mode, 11),
      add(checks.saves, resistance(2)), add(checks.reflex, resistance(1)), add(checks.will, resistance(three)),
      add(armorClassBonus, deflection(three)), add(armorClassBonus, deflection(2))),
    when(equal(mode, 12),
      add(dodgeBonus, 2), add(dodgeBonus, 3), add(naturalArmorBonus, 4),
      add(speedBonus, enhancement(5)), add(speedBonus, enhancement(10))),
    when(equal(mode, 13),
      add(armorClassBonus, circumstance(2)), add(armorClassBonus, circumstance(three)),
      add(speedBonus, circumstance(5)), add(speedBonus, circumstance(10))),
    ...[circumstance, morale, enhancement].map((bonus, i) => when(equal(mode, i + 14),
      forEach(hero.weapons, w => [add(weaponBonus(w), bonus(2))]),
      add(checks.attack, bonus(three)), add(damageBonus, bonus(1)))),
    when(equal(mode, 17),
      add(checks.saves, morale(-2)), add(checks.reflex, morale(-1)), add(checks.will, morale(-3)),
      add(checks.will, morale(2)), add(checks.skills, luck(-2)), add(stealth, luck(-3)),
      add(checks.initiative, luck(-2)), add(checks.initiative, luck(-3)), add(checks.initiative, luck(1))),
    when(equal(mode, 18),
      add(abilityScore("DEX"), circumstance(2)), add(abilityScore("DEX"), circumstance(3)),
      add(naturalArmorBonus, circumstance(2)), add(naturalArmorBonus, circumstance(3))),
    when(equal(mode, 19), add(abilityScore("DEX"), -3), add(dodgeBonus, 2),
      add(naturalArmorBonus, enhancement(2)), add(naturalArmorBonus, enhancement(3))),
    ...[circumstance, morale, enhancement].map((bonus, i) => when(equal(mode, i + 20),
      forEach(hero.weapons, w => [add(weaponBonus(w), bonus(2))]),
      add(checks.attack, bonus(1)), add(damageBonus, bonus(three)))),
    when(equal(mode, 23),
      add(abilityScore("STR"), -4), add(checks.saves, morale(abilityModifier("STR"))),
      add(checks.will, luck(abilityModifier("STR"))), add(checks.initiative, insight(abilityModifier("STR"))),
      add(checks.attack, luck(abilityModifier("STR"))), add(damageBonus, morale(abilityModifier("STR")))),
    when(equal(mode, 24),
      add(naturalArmorBonus, 2), add(naturalArmorBonus, enhancement(3)),
      add(armorClassBonus, enhancement(2)), add(speedBonus, -5)),
  ],
});

const weapon = choose(hero.weapons);
const skill = choose(hero.skills);
export const selection = adjustment({
  id: "pT20Select", name: "Type20 Select", inputs: [weapon, skill],
  effects: [
    add(weaponBonus(weapon), circumstance(3)), add(skillBonus(skill), circumstance(3)),
    add(stealth, circumstance(2)), forEach(hero.weapons, w => [add(weaponBonus(w), circumstance(2))]),
  ],
});

export default [stacking, selection];
