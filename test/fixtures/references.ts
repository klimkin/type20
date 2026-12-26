import * as pf from "type20/pf1";

const { components, record, component } = pf;
export const queries = {
  adjustments: record(components.adjustments, "pFocus"),
  races: record(components.races, "cWolf"),
  abilities: record(components.abilities, "cFoo"),
  feats: pf.feats.powerAttack,
  racialAbilities: pf.abilities.pounce,
  weapons: pf.weapons.dagger,
  naturalWeapons: record(components.naturalWeapons, "wClaw"),
  gear: record(components.gear, "ioBelt"),
  armor: record(components.armor, "mChain"),
  skills: pf.skills.fly,
  spells: pf.spells.light,
  trackers: record(components.trackers, "tRage"),
} satisfies Record<keyof typeof components, pf.NativeRecord>;

// Exercise the public vocabulary and exact kinds for unlisted records.
// A name on a broad query is for display only.
export const references = {
  ...queries, external: "xExternal", coat: pf.equipment.furs, scent: pf.abilities.scent,
  belt: record(components.gear, "ioOther", "Belt"),
  class: pf.classes.ranger, creatureType: pf.creatureTypes.animal, domain: pf.domains.law,
  classAbility: pf.classAbilities.guardedStance, archetype: pf.archetypes.firstWorldCaller,
  template: pf.templates.feyTouched, raceGroup: pf.raceGroups.troll, language: pf.languages.auran,
  wondrousItem: record(component("wondrousItem", "Wondrous"), "ioRing"),
  itemProperty: record(component("itemProperty", "ItemPower"), "ipIce"),
  mechanics: record(component("mechanics", "Mechanics"), "mech"),
  deity: record(component("deity", "Deity"), "deiRiver"),
  subtype: record(component("subtype", "Subtype"), "stRiver"),
  animalCompanion: record(component("animalCompanion", "AnimalComp"), "cCat"),
  animalTrick: record(component("animalTrick", "AnimTrick"), "triFetch"),
  otherGear: record(component("gear", "Other"), "gOther"),
  otherAbility: record(component("ability", "Other"), "xOther"),
};
