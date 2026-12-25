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

export const skills = {
  fly: record(components.skills, "skFly", "Fly"),
  swim: record(components.skills, "skSwim", "Swim"),
  climb: record(components.skills, "skClimb", "Climb"),
  handleAnimal: record(components.skills, "skHandleAn", "Handle Animal"),
  bluff: record(components.skills, "skBluff", "Bluff"),
  disguise: record(components.skills, "skDisguise", "Disguise"),
  perception: record(components.skills, "skPercep", "Perception"),
  senseMotive: record(components.skills, "skSenseMot", "Sense Motive"),
  stealth: record(components.skills, "skStealth", "Stealth"),
  survival: record(components.skills, "skSurvival", "Survival"),
};

export const records = {
  powerAttack: record(components.feats, "fPowerAtt", "Power Attack"),
  rapidShot: record(components.feats, "fRapidShot", "Rapid Shot"),
  ...skills,
  lowLight: record(components.racialAbilities, "raLowLight", "Low-Light Vision"),
  pounce: record(components.racialAbilities, "raPounce", "Pounce"),
  grab: record(components.racialAbilities, "raGrab", "Grab"),
  scent: record(components.abilities, "xScent", "Scent"),
};
