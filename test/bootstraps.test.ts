import { asFeature } from "../src/compiler/records";
import { expect, test } from "bun:test";
import { compile, dataFile, structureFile } from "type20/herolab";
import * as pf from "type20/pf1";
import { parseXml } from "../tools/xml";
import { legacy } from "./fixtures/legacy";
import { references } from "./fixtures/references";

const base = { id: "xTrial", name: "Trial" };
const catalog = (record: pf.CatalogRecord) => compile(pf.catalog({ name: "Trial", records: [record] }));
const creature = { ...base, size: "medium", alignment: "N", type: pf.creatureTypes.animal } as const;

// Classic applied both copies of each custom benefit (docs/adjustments.md).
test("an owner cannot grant the same benefit twice through different references", () => {
  const gift = pf.feat({ id: "fGift", name: "Gift", effects: [pf.add(pf.checks.will, 2)] });
  const sense = pf.racialAbility({ id: "raGift", name: "Gift", effects: [pf.add(pf.checks.fortitude, 3)] });
  for (const target of [gift, sense]) {
    const grants = [target, pf.catalogRef(target)];
    for (const build of [
      () => compile(pf.adjustment({ ...base, grants })),
      () => catalog(pf.feat({ ...base, grants })),
      () => catalog(pf.racialAbility({ ...base, grants })),
      () => catalog(pf.wondrousItem({ ...base, slot: "waist", grants })),
      () => catalog(pf.creatureSubtype({ ...base, requiresType: creature.type, classSkills: [],
        grants: grants.map(g => pf.innate.ability(g)) })),
    ]) expect(build).toThrow(new RegExp("Duplicate grant.*" + target.identity.id));
  }
  expect(() => catalog(pf.feat({ ...base, grants: [pf.abilities.scent, "xScent"] }))).toThrow(/Duplicate grant/);
  expect(() => catalog(pf.feat({ ...base, grants: [pf.senses.darkvision(30), pf.senses.darkvision(60)] }))).not.toThrow();
});

test("only simultaneously active profile grants collide", () => {
  const gift = pf.abilities.scent;
  const profile = { id: "tFox", name: "Fox", grants: [gift] };
  expect(() => compile(pf.adjustment({ ...base, profiles: [profile], grants: [gift] }))).toThrow(/Fox.*Duplicate grant/);
  expect(() => compile(pf.adjustment({ ...base, profiles: [{ ...profile, grants: [gift, gift] }] }))).toThrow(/Duplicate grant/);
  expect(() => compile(pf.adjustment({ ...base, profiles: [profile, { ...profile, id: "tWolf", name: "Wolf" }] }))).not.toThrow();
});
type Gift = ReturnType<typeof pf.innate.ability>;
const creatures = {
  creatureSubtype: (gift: Gift) => pf.creatureSubtype({
    ...base, requiresType: creature.type, classSkills: [], grants: [gift],
  }),
  monster: (gift: Gift) => pf.monster({ ...creature, role: "combat", pickName: "Fox", environment: "Wood",
    organization: "Pair", treasure: "None", hitDice: 1, hp: 5, challenge: 1, modifiers: {}, grants: [gift] }),
  animalCompanion: (gift: Gift) => pf.animalCompanion({
    ...creature, hands: 0, classes: [pf.classes.druid], byLevel: {}, grants: [gift],
  }),
  inheritedTemplate: (gift: Gift) => pf.inheritedTemplate({
    ...base, page: 1, challenge: { fromHD: 2, increase: 1 }, summoning: "Forest", grants: [gift],
    defenses: { saves: [], reduction: { ability: "xDR", tiers: [{ fromHD: 1, amount: 1 }, { fromHD: 5, amount: 2 }] } },
  }),
};

test("template defenses grant saving throws only", () => {
  const build = (target: typeof pf.checks.will | typeof pf.checks.saves) => catalog(pf.inheritedTemplate({
    ...base, page: 1, challenge: { fromHD: 2, increase: 1 }, summoning: "Forest", grants: [],
    defenses: { saves: [{ target, amount: 2 }], reduction: { ability: "xDR",
      tiers: [{ fromHD: 1, amount: 1 }, { fromHD: 5, amount: 2 }] } },
  }));
  expect(build(pf.checks.saves)).toContain("hero.child[svAll]");
  expect(build(structuredClone(pf.checks.will))).toContain("hero.child[svWill]");
  const copy = (source: object) => ({ ...source });
  // @ts-expect-error A spread loses the opaque handle. Dynamic copies must still work.
  expect(build(copy(pf.checks.saves))).toContain("hero.child[svAll]");
  // @ts-expect-error A forged pick must not redirect a save bonus.
  expect(() => build({ ...copy(pf.checks.will), picks: ["Attack"] })).toThrow(/template defenses/);
  for (const target of [pf.checks.attack, pf.checks.anyD20]) {
    // @ts-expect-error A non-save cannot be used as a template saving throw.
    expect(() => build(target)).toThrow(/template defenses/);
  }
});

for (const [name, builder] of Object.entries(creatures)) {
  test(name + " requires an innate helper even for grantable records", () => {
    const create = builder as (gift: unknown) => pf.CatalogRecord;
    const xml = parseXml(catalog(create(pf.innate.ability(pf.abilities.scent))));
    expect(xml.one("thing").one("bootstrap").attr("thing")).toBe("xScent");
    for (const [key, ref] of Object.entries(references)) {
      for (const target of [ref, asFeature(ref)])
        expect(() => catalog(create(target)), key).toThrow(/innate helper/);
    }
  });
}

test("caster-level maneuvers need a defined attack, even when the reference is a weapon", () => {
  const build = (attack: ReturnType<typeof pf.thrownAttack>) =>
    catalog(pf.casterLevelManeuvers({ ...base, prefix: "Cast", maneuvers: ["trip"], attack }));
  const weapon = pf.thrownAttack({ id: "wTrial", name: "Trial", damage: "1d6", damageType: "piercing",
    critical: { minimum: 20, multiplier: 2 } });
  expect(() => build(weapon)).toThrow(/wTrial.*same catalog/);
  const spell = pf.casterLevelManeuvers({ ...base, prefix: "Cast", maneuvers: ["trip"], attack: weapon });
  const xml = compile(pf.catalog({ name: "Trial", records: [spell, weapon] }));
  expect(parseXml(xml).one("thing", { id: base.id }).one("bootstrap").attr("thing")).toBe("wTrial");
  // @ts-expect-error Another catalog entry also has an identity, but cannot supply this attack.
  expect(() => build(pf.feat({ ...base, effects: [pf.add(pf.checks.will, 1)] }))).toThrow(/thrown attack/);
  for (const [key, ref] of Object.entries(references)) {
    for (const target of [ref, asFeature(ref)]) {
      // @ts-expect-error Direct compilation bypasses the attack type.
      expect(() => build(target), key).toThrow(/thrown attack/);
    }
  }
});

test("custom gizmos take native definitions, including custom components, never character grants", () => {
  const build = (target: pf.NativeRecord) => parseXml(compile(pf.adjustment({
    ...base, gizmo: pf.gizmo("Slots", target),
  }))).one("thing").one("child").one("bootstrap").attr("thing");
  for (const [key, ref] of Object.entries(references)) {
    if (typeof ref !== "string" && ref.kind === "definition") expect(build(ref), key).toBe(ref.id);
    else {
      // @ts-expect-error A name or ID alone has no query component.
      expect(() => build(ref), key).toThrow(/native record/);
    }
    // @ts-expect-error A conditional grant cannot be a gizmo child.
    expect(() => build(asFeature(ref)), key).toThrow(/native record/);
  }
});

const effects = [pf.appendDescription("Actor")];
const editor = pf.purchaseEditor({
  id: "Boot", title: "Boot", panel: "Fit", template: "Skills", defaultSlot: "feet", excludedSlots: [],
}, pf.selectionList({ target: "skill" }));
const child = (grant: pf.Grant) => compile(pf.adjustment({ ...base, grants: [grant] }));
const idOnly = {
  special: (id: string) => child(pf.special(id, "Trial", "Trial")),
  ability: (id: string) => child(pf.ability({ id, name: "Call", effects: [pf.add(pf.checks.will, 1)] })),
  activation: (id: string) => child(pf.activation({ id, name: "Call", effects: [pf.add(pf.checks.will, 1)] })),
  resource: (id: string) => child(pf.resource({ id, name: "Call", daily: 1 })),
  instances: (id: string) => child(pf.activations({
    id, name: "Call", instances: [{ value: 1, label: "Once" }], effects: value => [pf.add(pf.checks.will, value)],
  })),
  fixedRace: (id: string) => compile(pf.adjustment({ ...base, effects, minion: pf.raceActor("mPet", id).minion })),
  raceMenu: (id: string) => {
    const { minion, inputs } = pf.chooseRaceActor("mPet", [id]);
    return compile(pf.adjustment({ ...base, effects, minion, inputs }));
  },
  purchase: (id: string) => {
    const item = pf.customMagicItem({ identity: base, editor: {
      ...editor, purchase: { template: "BuyGeneral", bootstrap: id },
    } });
    const data = pf.catalog({ name: "Trial", records: [item] });
    return compile(structureFile("Trial", data.entities));
  },
  data: (id: string) => compile(dataFile("Trial", [
    ["thing", { ...base, compset: "Ability" }, ["bootstrap", { thing: id }]],
  ])),
  structure: (id: string) => compile(structureFile("Trial", [
    ["entity", { id: "eTrial", form: "Form" }, ["bootstrap", { thing: id }]],
  ])),
};

for (const [name, build] of Object.entries(idOnly)) {
  test(name + " takes a record ID and never coerces an object into an ID", () => {
    const id = references.external;
    const links = [...parseXml(build(id)).walk()].filter(node => node.tag === "bootstrap");
    expect(links.map(link => link.attr("thing"))).toEqual([id]);
    for (const [key, ref] of Object.entries(references)) {
      for (const target of [ref, asFeature(ref)]) {
        if (typeof target === "string") continue;
        // @ts-expect-error Direct builds can supply a reference in a string slot.
        expect(() => build(target), key).toThrow(/identifier|record ID|race choices/);
      }
    }
    for (const bad of ["", "bad!"]) expect(() => build(bad)).toThrow(/identifier|record ID/);
  });
}

test("an actor menu cannot disguise another record kind as a race query", () => {
  const input = pf.chooseDefinition(pf.components.skills, { groups: { thingid: ["skFly"] } });
  expect(() => compile(pf.adjustment({ ...base, effects, inputs: [input],
    // @ts-expect-error A skill query cannot choose a race.
    minion: { id: "mPet", race: { input, directSpeeds: [] } },
  }))).toThrow("Expected race choices");
});

test("each generated row links to its own adjustment in the same file", () => {
  const doc = parseXml(compile(legacy));
  const links = doc.one("thing", { id: legacy.id }).all("bootstrap").map(node => node.attr("thing"));
  const children = doc.all("thing").filter(node => node.attr("id") !== legacy.id && node.attr("compset") === "InPlay");
  expect(links.length).toBeGreaterThan(1);
  expect(links.sort()).toEqual(children.map(node => node.attr("id")).sort());
  for (const [key, ref] of Object.entries(references)) {
    for (const childPrefix of [ref, asFeature(ref)]) {
      if (typeof childPrefix === "string") continue;
      // @ts-expect-error Row IDs are generated from a prefix, never from a reference.
      expect(() => compile({ ...legacy, layout: { ...legacy.layout, childPrefix } }), key).toThrow(/Hero Lab ID/);
    }
  }
});

// docs/adjustments.md, References that depend on the owner. Level belongs
// to the companion itself, even if it also has a race, template or subtype.
test("only companions can evaluate companion advancement grants", () => {
  const gift = pf.innate.advancement(pf.abilities.scent, 2);
  for (const [name, build] of Object.entries(creatures)) {
    const generate = () => catalog(build(gift as never));
    if (name === "animalCompanion") expect(generate).not.toThrow();
    else expect(generate).toThrow(/animal companion/);
  }
});

test("activation reads require a hero record with an activation switch", () => {
  const supported = new Set(["ability", "classAbility", "feat", "gear", "wondrousItem"]);
  for (const ref of Object.values(references)) {
    const check = () => pf.switchedOff(ref as never);
    if (typeof ref === "object" && supported.has(ref.recordType)) expect(check).not.toThrow();
    else expect(check).toThrow(/reference|target/);
  }
  const toggle = pf.feat({ ...base, toggle: true, effects: [pf.add(pf.checks.will, 1)] });
  expect(() => pf.switchedOff(toggle)).not.toThrow();
});
