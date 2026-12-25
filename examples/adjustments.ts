// Inspired by ShadowChemosh's Pathfinder adjustments.
import {
  adjustChannelDC, add, adjustment, choose, counter, damageType, hero, keen,
  above, forEach, knowledge, skillBonus, when, where,
  annotate, attackCount, attackSeries, extraDamage, hasRecord, join, minus, nameOf, rangedAttack, records, switchedOff, text, title,
  categories, senses, signed,
} from "type20/pf1";

const weapon = choose(hero.weapons);
const amount = counter();

// Hero Lab's own Ability DC adjustment covers the other class abilities.
export const channelDC = adjustment({
  id: "pT20ChanDC", name: "Channel Energy DC", category: categories.classes,
  inputs: [amount],
  effects: [adjustChannelDC(amount)],
});

export const keenWeapon = adjustment({
  id: "pT20Keen", name: "Keen Weapon", category: categories.equipment,
  help: "Doubles the threat range of a piercing or slashing weapon. Does not stack with Improved Critical.",
  inputs: [weapon],
  effects: [keen(weapon)],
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

// Once the feat is active, Hero Lab's own attack line already shows the penalty and the extra attack.
const first = minus(rangedAttack(weapon), 2);
export const volley = adjustment({
  id: "pT20Volley", name: "Rapid Shot Preview", category: categories.feats,
  inputs: [weapon],
  effects: [when(hasRecord(records.rapidShot), when(switchedOff(records.rapidShot),
    annotate(weapon, join(" [RS ", signed(first), "/", attackSeries(first, attackCount(weapon), -5), "H]"))))],
});


export const nightSight = adjustment({
  id: "pT20Night", name: "Low-Light Vision", category: categories.race,
  grants: [senses.lowLight],
});

export default [channelDC, keenWeapon, slashing, study, elemental, volley, nightSight];
