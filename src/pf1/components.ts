import { component, record } from "../adjustment";

// Query component IDs, distinct from the component sets used to create things.
export const components = {
  adjustments: component("adjustment", "BaseInPlay"),
  races: component("race", "BaseRace"),
  abilities: component("ability", "Ability"),
  feats: component("feat", "Feat"),
  racialAbilities: component("ability", "RaceAbil"),
  weapons: component("weapon", "BaseWep"),
  naturalWeapons: component("weapon", "BaseNatWep"),
  gear: component("gear", "BaseEquip"),
  armor: component("armor", "BaseArmor"),
  skills: component("skill", "BaseSkill"),
  spells: component("spell", "BaseSpell"),
  trackers: component("resource", "Tracker"),
};

export const records = {
  powerAttack: record(components.feats, "fPowerAtt"),
  rapidShot: record(components.feats, "fRapidShot"),
  bluff: record(components.skills, "skBluff"),
  disguise: record(components.skills, "skDisguise"),
  perception: record(components.skills, "skPercep"),
  senseMotive: record(components.skills, "skSenseMot"),
  stealth: record(components.skills, "skStealth"),
  survival: record(components.skills, "skSurvival"),
  lowLight: record(components.racialAbilities, "raLowLight"),
  pounce: record(components.racialAbilities, "raPounce"),
  grab: record(components.racialAbilities, "raGrab"),
  scent: record(components.abilities, "xScent"),
};
