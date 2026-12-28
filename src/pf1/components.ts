import { component, record } from "../compiler/references";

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

export const menus = {
  weapons: { ...components.weapons, menu: "YourWep" },
  armor: { ...components.armor, menu: "YourArmor" },
  skills: { ...components.skills, menu: "Skill" },
  classAbilities: { ...components.abilities, menu: "ClassAbil" },
} as const;

// Custom sources may use other IDs. Known IDs still describe the same
// Pathfinder kind when they are passed through a custom collection.
export function checkSource(type: string, component: string, menu?: string) {
  const known = Object.values(components).find(c => c.component.toLowerCase() === component.toLowerCase());
  const picker = menu && Object.values(menus).find(m => m.menu.toLowerCase() === menu.toLowerCase());
  if (known && known.type !== type) throw Error("Expected " + type + " choices. " + component + " selects " + known.type + " records.");
  if (picker && picker.type !== type) throw Error(menu + " selects " + picker.type + " records, received " + type);
}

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
