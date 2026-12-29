import * as pf from "type20/pf1";
import { asFeature } from "../../src/compiler/records";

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
  template: pf.templates.feyTouched, language: pf.languages.auran,
  wondrousItem: record(component("wondrousItem", "Wondrous"), "ioRing"),
  itemProperty: record(component("itemProperty", "ItemPower"), "ipIce"),
  mechanics: record(component("mechanics", "Mechanics"), "mech"),
  metamagic: record(component("metamagic", "Metamagic"), "mmEcho"),
  deity: record(component("deity", "Deity"), "deiRiver"),
  subtype: record(component("subtype", "Subtype"), "stRiver"),
  animalCompanion: record(component("animalCompanion", "AnimalComp"), "cCat"),
  animalTrick: record(component("animalTrick", "AnimTrick"), "triFetch"),
  otherGear: record(component("gear", "Other"), "gOther"),
  otherAbility: record(component("ability", "Other"), "xOther"),
};

// Pair each authorable component with an independent example of the same
// kind. Exact gear, ability and race references do not denote broad queries.
type Key = keyof typeof references;
const examples = {
  Feat: "feats", Metamagic: "metamagic", Gear: "coat", Wondrous: "wondrousItem", Weapon: "weapons", ItemPower: "itemProperty",
  InPlay: "adjustments", Mechanics: "mechanics", Template: "template", Deity: "deity", Race: "races",
  Subtype: "subtype", AnimalComp: "animalCompanion", AnimTrick: "animalTrick", RaceSpec: "scent",
  Ability: "scent", CustomSpec: "classAbility", ClSpecial: "classAbility", Tracker: "trackers",
} as const satisfies Record<Parameters<typeof pf.catalogRef>[0]["component"], Exclude<Key, "external">>;

function* representations() {
  for (const key of Object.keys(references) as Key[]) {
    const ref = references[key];
    const id = typeof ref === "string" ? ref : ref.id;
    yield { key, id, ref, label: key, exact: false };
    if (typeof ref === "string") continue;
    const named = { kind: "reference", recordType: ref.recordType, id, name: "Named" } as const;
    yield { key, id, ref: named, label: key + " named", exact: true };
    yield { key, id, ref: record(component(ref.recordType, "Other"), id), label: key + " native", exact: true };
  }
  for (const component of Object.keys(examples) as (keyof typeof examples)[]) {
    const key = examples[component], id = references[key].id;
    const authored = { component, identity: { id, name: "Authored" } };
    yield { key, id, ref: authored, label: component + " direct", exact: true };
    yield { key, id, ref: pf.catalogRef(authored), label: component + " catalogRef", exact: true };
  }
}

export const referenceCases = [...representations()];
export const grantCases = referenceCases.flatMap(entry => {
  if (typeof entry.ref === "object" && "identity" in entry.ref) return [entry];
  return [entry, { ...entry, label: entry.label + " wrapped", ref: asFeature(entry.ref) }];
});
