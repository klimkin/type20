import { expect, test } from "bun:test";
import { bonusItems } from "type20/bonus-items";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { parseXml } from "../tools/xml";

const { components, record, component } = pf;
const queries = {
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
const references = {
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

const base = { id: "xTrial", name: "Trial" };
const creature = { ...base, grants: [], size: "medium", alignment: "N", type: pf.creatureTypes.animal } as const;
const weapon = { ...base, damage: "1d6", damageType: "piercing", critical: { minimum: 20, multiplier: 2 } } as const;
const property = { ...base, price: { bonus: 1 }, grants: [pf.senses.scent] };
const form = { id: "Boot", title: "Boot", panel: "Fit", template: "Skills", defaultSlot: "feet", excludedSlots: [] } as const;
const editor = pf.purchaseEditor(form, pf.selectionList({ target: "skill" }));

function trial<S extends pf.Identity>(build: (spec: S) => pf.CatalogRecord, spec: NoInfer<S>) {
  return (replaces: S["replaces"]) => pf.catalog({ name: "Trial", records: [build({ ...spec, replaces })] });
}

const builders = {
  feat: trial(pf.feat, base),
  gear: trial(pf.gear, { ...base, cost: 2, weight: 1 }),
  wondrousItem: trial(pf.wondrousItem, { ...base, slot: "waist" }),
  armorProperty: trial(pf.armorProperty, property),
  weaponProperty: trial(pf.weaponProperty, property),
  deity: trial(pf.deity, { ...base, portfolio: "River", nation: "Ice", symbol: "Boat",
    alignment: "LE", domains: [pf.domains.law], favoredWeapons: [pf.weapons.dagger] }),
  animalTrick: trial(pf.animalTrick, { ...base, dc: 10, requiresFeat: pf.feats.powerAttack }),
  creatureSubtype: trial(pf.creatureSubtype, { ...base, requiresType: creature.type, classSkills: [], grants: [] }),
  monster: trial(pf.monster, { ...creature, role: "combat", pickName: "Fox", environment: "Wood",
    organization: "Pair", treasure: "None", hitDice: 1, hp: 5, challenge: 1, modifiers: {} }),
  animalCompanion: trial(pf.animalCompanion, { ...creature, hands: 0, classes: [pf.classes.druid], byLevel: {} }),
  inheritedTemplate: trial(pf.inheritedTemplate, { ...base, page: 1, challenge: { fromHD: 2, increase: 1 },
    summoning: "Forest", grants: [], defenses: { saves: [], reduction: { ability: "xDR",
      tiers: [{ fromHD: 1, amount: 1 }, { fromHD: 5, amount: 2 }] } } }),
  racialAbility: trial(pf.racialAbility, base),
  classAbility: trial(pf.classAbility, base),
  classOption: trial(pf.classAbility, { ...base, optionFor: [pf.classes.ranger] }),
  stance: trial(pf.stance, { ...base, class: pf.classes.barbarian, category: pf.ragePower, conflict: "One",
    activation: "Guard", duration: 2, display: ["Gain ", " dodge"], bonus: pf.add(pf.dodgeBonus, 1) }),
  equipmentOccupancy: trial(pf.equipmentOccupancy, { ...base, slot: "offHand", occupiedBy: ["double"] }),
  conferredChecks: trial(pf.conferredChecks, { ...base, duration: "1 min.", bonus: pf.luck(1), targets: [pf.checks.will] }),
  thrownAttack: trial(pf.thrownAttack, weapon),
  casterLevelManeuvers: trial(pf.casterLevelManeuvers, { ...base, prefix: "Cast",
    maneuvers: ["trip"], attack: pf.thrownAttack({ ...weapon, id: "wThrow" }) }),
  customMagicItem: (replaces: NonNullable<Parameters<typeof pf.customMagicItem<"Wondrous">>[0]["identity"]["replaces"]>) =>
    pf.catalog({ name: "Trial", records: [pf.customMagicItem({ identity: { ...base, replaces }, editor })] }),
  bonusItems: (replaces: NonNullable<Parameters<typeof bonusItems<"Wondrous">>[0]["items"][number]["replaces"]>) =>
    bonusItems({ name: "Trial", author: "Test", procedures: { name: "testName", weight: "testWeight", warning: "testWarn" },
      slots: [{ slot: "feet", noun: "Boots", weight: 2 }], items: [{
        ...base, replaces, form, target: "skill", min: 1, max: 5, required: "Select", checkSlot: "testFit",
        affinity: { preferred: { skClimb: ["feet"] } }, pricing: { base: 75, extra: 1, offSlot: 0.3 },
        caster: { multiplier: 1, extra: 3 },
      }] }),
};

type Builder = keyof typeof builders;
type Reference = keyof typeof references;
type Accepted<B extends Builder> = {
  [R in Reference]: (typeof references)[R] extends Parameters<(typeof builders)[B]>[0] ? R : never
}[Reference];

// Independent examples of what each builder can replace. Check both the
// public TypeScript signature and the XML emitted without a type check.
const magicItems = ["gear", "belt", "wondrousItem"] as const;
const classPowers = ["abilities", "classAbility"] as const;
const allowed = {
  feat: ["feats"], gear: ["gear", "belt", "coat", "otherGear"],
  wondrousItem: magicItems, customMagicItem: magicItems, bonusItems: magicItems,
  armorProperty: ["itemProperty"], weaponProperty: ["itemProperty"],
  deity: ["deity"], animalTrick: ["animalTrick"], creatureSubtype: ["subtype"],
  monster: ["races"], animalCompanion: ["animalCompanion", "races"],
  inheritedTemplate: ["template"], racialAbility: ["abilities", "racialAbilities", "scent", "otherAbility"],
  classAbility: classPowers, classOption: classPowers, stance: classPowers,
  equipmentOccupancy: ["mechanics"], conferredChecks: ["adjustments"], casterLevelManeuvers: ["adjustments"],
  thrownAttack: ["weapons", "naturalWeapons", "gear", "belt"],
} as const satisfies { [B in Builder]: readonly Accepted<B>[] };

for (const name of Object.keys(builders) as Builder[]) {
  test(name + " checks all replacement kinds and preserves the target ID", () => {
    const valid = new Set<Reference>(["external", ...allowed[name]]);
    // Exercise the direct build path even for inputs TypeScript rejects.
    const create = builders[name] as (ref: (typeof references)[Reference]) => ReturnType<typeof pf.catalog>;
    for (const key of Object.keys(references) as Reference[]) {
      const ref = references[key];
      const build = () => compile(create(ref));
      if (valid.has(key)) {
        const thing = parseXml(build()).one("thing", { id: base.id });
        expect(thing.attr("replaces"), key).toBe(typeof ref === "string" ? ref : ref.id);
      } else expect(build, key).toThrow(/Trial \(xTrial\).*replacement/);
    }
  });
}

type Unexpected = { [B in Builder]: Exclude<Accepted<B>, "external" | (typeof allowed)[B][number]> }[Builder];
type AssertNever<T extends never> = T;
type NoUnexpectedKinds = AssertNever<Unexpected>;

test("the default purchase editor and an explicit component use their own replacement rules", () => {
  const identity = { ...base, replaces: pf.equipment.furs };
  // @ts-expect-error A known coat is ordinary gear, not a wondrous item.
  expect(() => pf.customMagicItem({ editor, identity })).toThrow(/wondrous item.*gear/);
  const appearance = { component: "Gear", type: "Clothing", school: "Abjur" } as const;
  const coat = pf.customMagicItem({ editor, identity, appearance });
  const xml = compile(pf.catalog({ name: "Trial", records: [coat] }));
  expect(parseXml(xml).one("thing", { id: base.id, compset: "Gear" }).attr("replaces")).toBe("gFurs");
  // @ts-expect-error An explicit gear component cannot replace a wondrous item.
  expect(() => pf.customMagicItem({ editor, appearance, identity: { ...base, replaces: references.wondrousItem } }))
    .toThrow(/gear.*wondrous item/);
});

test("raw catalog records and companions use the same compatibility rules", () => {
  for (const component of ["Wondrous", "Tracker", "Ability", "CustomSpec", "ClSpecial"]) {
    const target = component === "Wondrous" ? queries.gear : component === "Tracker" ? queries.trackers : queries.abilities;
    const valid = { component, identity: { ...base, replaces: target } };
    const invalid = { component, identity: { ...base, replaces: pf.skills.fly } };
    const parent = pf.feat({ id: "fTrial", name: "Parent" });
    for (const wrap of [(child: pf.CatalogRecord) => child, (companion: pf.CatalogRecord) => ({ ...parent, companion })]) {
      const build = (child: pf.CatalogRecord) => compile(pf.catalog({ name: "Trial", records: [wrap(child)] }));
      expect(parseXml(build(valid)).one("thing", { id: base.id }).attr("replaces")).toBe(target.id);
      expect(() => build(invalid)).toThrow(/replacement, received skill/);
    }
  }
});
