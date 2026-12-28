import { asFeature } from "../src/compiler/records";
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { creatureForm } from "type20/custom-forms";
import { parseXml } from "../tools/xml";
import { grantCases, references } from "./fixtures/references";
import { required, type Fields, type Options } from "./simulation/expressions";
import { chronological, point, schedule, timing } from "./simulation/schedule";

const { innate } = pf;
const base = { id: "xTrial", name: "Trial" };
const editor = pf.purchaseEditor({
  id: "Boot", title: "Boot", panel: "Fit", template: "Skills", defaultSlot: "feet", excludedSlots: [],
}, pf.selectionList({ target: "skill" }));
const creature = (gift: ReturnType<typeof innate.poison>) => pf.creatureSubtype({
  ...base, requiresType: pf.creatureTypes.animal, classSkills: [], grants: [gift],
});
const build = (record: pf.CatalogRecord) => parseXml(compile(pf.catalog({ name: "Trial", records: [record] })));

type First<F extends (...args: never[]) => unknown> = Parameters<F>[0];
type Grant<F extends (...args: never[]) => unknown> =
  First<F> extends { grants?: readonly (infer G)[] } ? G : never;
type WithAmount = Extract<Parameters<typeof innate.ability>, [unknown, number]>[0];
type ClassSpec = First<typeof pf.classAbility>;
type ClassGrant<S extends ClassSpec> = NonNullable<S["grants"]>[number];
const helpers = {
  ability: (ref: First<typeof innate.ability>) => creature(innate.ability(ref)),
  amount: (ref: WithAmount) => creature(innate.ability(ref, 4)),
  rated: (ref: First<typeof innate.rated>) => creature(innate.rated(ref, 5)),
  summon: (ref: First<typeof innate.summon>) => creature(innate.summon(ref, 2, 1, "One wolf")),
  onHit: (ref: First<typeof innate.onHit>) => creature(innate.onHit(ref, "bite")),
  poison: (ref: First<typeof innate.poison>) => creature(innate.poison(ref, "sting", 2, 4)),
  skill: (ref: First<typeof innate.skill>) => creature(innate.skill(ref, 2, "at night")),
  advancement: (ref: First<typeof innate.advancement>) => pf.animalCompanion({
    ...base, size: "medium", alignment: "N", type: pf.creatureTypes.animal, hands: 0, classes: [pf.classes.druid],
    byLevel: {}, grants: [innate.advancement(ref, 4)],
  }),
  atWill: (ref: First<typeof innate.atWill>) => creature(innate.atWill(ref, "stTrial")),
  alternateForm: (ref: NonNullable<Parameters<typeof innate.alternateForm>[2]>) =>
    creature(innate.alternateForm(pf.spells.alterSelf, "a human", ref)),
  feat: (ref: Grant<typeof pf.feat>) => pf.feat({ ...base, grants: [ref] }),
  racialAbility: (ref: Grant<typeof pf.racialAbility>) => pf.racialAbility({ ...base, grants: [ref] }),
  classAbility: (ref: ClassGrant<Extract<ClassSpec, { optionFor?: never }>>) => pf.classAbility({ ...base, grants: [ref] }),
  classOption: (ref: ClassGrant<Extract<ClassSpec, { optionFor: unknown }>>) =>
    pf.classAbility({ ...base, optionFor: [pf.classes.ranger], grants: [ref] }),
  gear: (ref: Grant<typeof pf.gear>) => pf.gear({ ...base, cost: 1, weight: 1, grants: [ref] }),
  wondrousItem: (ref: Grant<typeof pf.wondrousItem>) => pf.wondrousItem({ ...base, slot: "feet", grants: [ref] }),
  customMagicItem: (ref: Grant<typeof pf.customMagicItem>) =>
    pf.customMagicItem({ identity: base, editor, grants: [ref] }),
  weaponProperty: (ref: Grant<typeof pf.weaponProperty>) =>
    pf.weaponProperty({ ...base, price: { bonus: 1 }, grants: [ref] }),
  armorProperty: (ref: Grant<typeof pf.armorProperty>) =>
    pf.armorProperty({ ...base, price: { bonus: 1 }, grants: [ref] }),
};

// These are examples of legal game content, independent of the compiler's
// list of record kinds. Both query components and installed records matter.
type Helper = keyof typeof helpers;
type Reference = keyof typeof references;
type Accepts<H extends Helper> = {
  [R in Reference]: (typeof references)[R] extends First<(typeof helpers)[H]> ? R : never
}[Reference];
const powers = ["external", "abilities", "racialAbilities", "scent", "otherAbility"] as const;
const creatureTraits = [...powers, "classAbility", "feats", "language", "subtype"] as const;
const worn = [...powers, "classAbility", "feats", "language", "trackers"] as const;
const withWeapons = [...worn, "weapons", "naturalWeapons"] as const;
const permanent = [...withWeapons, "gear", "coat", "belt", "otherGear", "spells"] as const;
const allowed = {
  ability: [...creatureTraits, "weapons", "naturalWeapons"], amount: powers, rated: powers, summon: powers, onHit: powers, poison: powers,
  skill: powers, advancement: [...creatureTraits, "animalTrick"], atWill: ["external", "spells"], alternateForm: powers,
  feat: permanent, racialAbility: permanent, classAbility: ["language"], classOption: permanent,
  gear: worn, wondrousItem: worn, customMagicItem: worn, weaponProperty: worn, armorProperty: worn,
} as const satisfies { [H in Helper]: readonly Accepts<H>[] };

type Wrapped<R extends Reference> = ReturnType<typeof asFeature<(typeof references)[R]>>;
type Unexpected = { [H in Helper]: Exclude<Accepts<H>, (typeof allowed)[H][number]> }[Helper];
type WrongWrapper = { [H in Helper]: {
  [R in Reference]: Wrapped<R> extends First<(typeof helpers)[H]>
      ? Exclude<R, Accepts<H>> : Extract<R, Accepts<H>>
}[Reference] }[Helper];
type AssertNever<T extends never> = T;
export type ExactSignatures = [AssertNever<Unexpected>, AssertNever<WrongWrapper>];

for (const name of Object.keys(helpers) as Helper[]) {
  test(name + " checks every grant kind including features with properties", () => {
    const valid = new Set<Reference>(allowed[name]);
    // Direct builds execute JavaScript even for invalid TypeScript inputs.
    const create = helpers[name] as (ref: unknown) => pf.CatalogRecord;
    for (const { key, id, ref, label } of grantCases) {
      const compileTarget = () => build(create(ref));
      if (!valid.has(key)) {
        expect(compileTarget, label).toThrow(/reference|weapons initialize before|fixed class ability/);
        continue;
      }
      const grants = compileTarget().all("thing").flatMap(thing => thing.all("bootstrap"));
      const gifts = grants.filter(b => b.attr("thing") === id);
      expect(gifts, label).toHaveLength(1);
      const exempt = key === "feats" || (key === "external" && valid.has("feats"));
      expect(gifts[0]!.all("autotag").some(t => t.attr("tag") === "skipprereq"), label).toBe(exempt);
    }
    for (const ref of [undefined, null, "", pf.special("xOther", "Other", "Text"), pf.procedure("Call")])
      expect(() => create(ref)).toThrow(/record|reference|existing ability/);
  });
}

test("authored grant targets keep their kind even with misleading IDs", () => {
  const subtype = pf.creatureSubtype({ id: "fWolf", name: "Wolf", requiresType: pf.creatureTypes.animal,
    classSkills: [], grants: [] });
  const gift = pf.feat({ id: "stHunter", name: "Hunter" });
  const grants = [innate.ability(subtype), innate.ability(gift)];
  const xml = build(pf.creatureSubtype({ ...base, classSkills: [], requiresType: pf.creatureTypes.animal, grants }));
  const exemption = (thing: string) => xml.one("thing").one("bootstrap", { thing }).all("autotag")
    .some(t => t.attr("tag") === "skipprereq");
  expect(exemption("fWolf")).toBe(false);
  expect(exemption("stHunter")).toBe(true);
  // @ts-expect-error An authored subtype is still a subtype.
  expect(() => pf.feat({ ...base, grants: [subtype] })).toThrow(/subtype/);
  // @ts-expect-error A subtype isn't a valid feat grant.
  expect(() => pf.feat({ ...base, grants: [pf.catalogRef(subtype)] })).toThrow(/subtype/);
});

const profile = { id: "tShape", name: "Shape" };
const adjustments = {
  adjustment: (ref: Grant<typeof pf.adjustment>) => pf.adjustment({ ...base, grants: [ref] }),
  profile: (ref: NonNullable<pf.Profile["grants"]>[number]) =>
    pf.adjustment({ ...base, profiles: [{ ...profile, grants: [ref] }] }),
  creatureForm: (ref: Grant<typeof creatureForm>) =>
    pf.adjustment({ ...base, profiles: [creatureForm({ ...profile, size: "small", speed: 20, grants: [ref] })] }),
};

// Check both directions so a widened signature cannot admit another kind.
type AdjustmentPath = keyof typeof adjustments;
type Valid = (typeof withWeapons)[number];
export type AdjustmentSignatures = AssertNever<{
  [H in AdjustmentPath]: {
    [R in Reference]: (typeof references)[R] extends First<(typeof adjustments)[H]> ? Exclude<R, Valid> : Extract<R, Valid>
  }[Reference]
}[AdjustmentPath]>;

for (const name of Object.keys(adjustments) as AdjustmentPath[]) {
  test(name + " grants only compatible records while active", () => {
    const create = adjustments[name] as (ref: unknown) => pf.Adjustment;
    const valid = new Set<Reference>(withWeapons);
    for (const { key, id: target, ref, label } of grantCases) {
      const build = () => compile(create(ref));
      if (!valid.has(key)) {
        expect(build, label).toThrow(/Trial .*reference, received/);
        continue;
      }
      const owner = parseXml(build()).one("thing", { id: base.id });
      const grant = owner.one("bootstrap", { thing: target });
      if (key === "feats" || key === "external") expect(grant.one("autotag", { group: "thing" }).attr("tag")).toBe("skipprereq");
      const guard = grant.one("containerreq");
      expect(guard.text).toContain(name === "adjustment" ? "pIsOn" : profile.id);
    }
    for (const bad of [null, undefined, "", pf.procedure("Trial")])
      expect(() => compile(create(bad))).toThrow(/grant|reference/);
  });
}

test("authored records retain grant restrictions and feat exemptions across builders", () => {
  const gift = pf.feat({ id: "fGift", name: "Training" });
  const power = pf.racialAbility({ id: "xGift", name: "Sense" });
  const armor = pf.gear({ id: "gGift", name: "Cloak", cost: 1, weight: 1 });
  for (const record of [
    pf.feat({ ...base, grants: [gift, power] }),
    pf.gear({ ...base, cost: 1, weight: 1, grants: [gift, power] }),
    pf.racialAbility({ ...base, grants: [gift, power] }),
  ]) {
    const owner = build(record).one("thing");
    expect(owner.one("bootstrap", { thing: "fGift" }).all("autotag").some(t => t.attr("tag") === "skipprereq")).toBe(true);
    expect(owner.one("bootstrap", { thing: "xGift" }).all("autotag")).toHaveLength(0);
  }
  for (const create of Object.values(adjustments)) {
    const owner = parseXml(compile(create(gift))).one("thing", { id: base.id });
    expect(owner.one("bootstrap", { thing: "fGift" }).one("autotag").attr("tag")).toBe("skipprereq");
    // @ts-expect-error An adjustment cannot grant gear.
    expect(() => compile(create(armor))).toThrow(/gear/);
  }
  // @ts-expect-error Direct records cannot bypass the fixed class ability restriction.
  expect(() => pf.classAbility({ ...base, grants: [gift] })).toThrow(/typed language/);
  // @ts-expect-error An ability with a value requires a real ability.
  expect(() => innate.ability(gift, 2)).toThrow(/ability/);
});

test("form weapons initialize after selection and before Hero Lab evaluates weapons", () => {
  const rule = pf.adjustment({ ...base, profiles: [
    creatureForm({ ...profile, size: "medium", speed: 30, attacks: [{ kind: "bite", damage: "1d6" }] }),
    { id: "tBlade", name: "Blade", grants: [pf.weapons.dagger] },
  ] });
  const owner = parseXml(compile(rule)).one("thing", { id: base.id });
  const selection = owner.all("eval").find(e => e.text.includes("pulltags"))!;
  for (const [thing, form] of [["wBite", profile.id], ["wDagger", "tBlade"]] as const) {
    const guard = owner.one("bootstrap", { thing }).one("containerreq");
    expect(guard.text).toContain(form);
    expect(guard.attr("phase")).toBe("First");
    expect(+guard.attr("priority")).toBeGreaterThan(+selection.attr("priority"));
    expect(+guard.attr("priority")).toBeLessThan(495);
  }
});

test("direct grants attach to the correct owner and keep ordinary spells distinct from at-will spells", () => {
  const rules = [
    pf.feat({ id: "fLamp", name: "Lamplighter", grants: [pf.equipment.furs, pf.spells.light] }),
    pf.racialAbility({ id: "raWinter", name: "Winter", grants: [
      pf.equipment.coldWeatherOutfit, pf.spells.charmPerson,
    ] }),
    pf.classAbility({ id: "cFright", name: "Fright", optionFor: [pf.classes.rogue],
      grants: [pf.equipment.furs, pf.spells.scare] }),
    pf.creatureSubtype({ id: "stGuard", name: "Guard", requiresType: pf.creatureTypes.outsider, classSkills: [],
      grants: [innate.ability(pf.weapons.longspear), innate.atWill(pf.spells.seeInvisibility, "stGuard")] }),
    pf.monster({ id: "rGuard", name: "Guardian", pickName: "Guardian", role: "combat", alignment: "N",
      size: "medium", type: pf.creatureTypes.outsider, organization: "Solo", environment: "Any", treasure: "None",
      hitDice: 2, hp: 11, challenge: 1, modifiers: {}, grants: [innate.ability(pf.weapons.dagger)] }),
  ];
  const xml = parseXml(compile(pf.catalog({ name: "Guards", records: rules })));
  const expected = {
    fLamp: ["gFurs", "spLight0"], raWinter: ["fClothCold", "spCharPer1"], cFright: ["gFurs", "spScare2"],
    stGuard: ["wLongspear", "spSeeInv2"], rGuard: ["wDagger"],
  };
  for (const [id, targets] of Object.entries(expected)) {
    const grants = xml.one("thing", { id }).all("bootstrap");
    expect(grants.map(g => g.attr("thing")).sort()).toEqual(targets.sort());
    for (const grant of grants) {
      expect(grant.all("containerreq")).toHaveLength(0);
      const usage = grant.all("autotag").filter(t => t.attr("group") === "Usage");
      expect(usage.map(t => t.attr("tag"))).toEqual(grant.attr("thing") === "spSeeInv2" ? ["AtWill"] : []);
    }
  }
});

test("a fixed ability refuses early grants and untyped IDs even alongside a valid language", () => {
  for (const target of [pf.equipment.furs, pf.spells.command, "lAuran", "fDodge"]) {
    // @ts-expect-error An untyped or early grant cannot be scheduled safely.
    expect(() => pf.classAbility({ ...base, grants: [pf.languages.auran, target] }))
      .toThrow(/Trial .*fixed class ability.*language reference.*archetype/);
  }
});

test("a language is granted by each earned, enabled entry of the granting class", () => {
  const thing = build(pf.classAbility({ ...base, grants: [pf.languages.auran] })).one("thing");
  const condition = thing.one("bootstrap", { thing: "lAuran" }).one("containerreq");
  const check = timing(condition);
  const flag = required(/^fieldval:(\w+) <> 0$/.exec(condition.text)?.[1], "conditional field check");
  // Classic marked Phantom Thief's replacement by First/20000. Auran
  // must be live before PreLevel/10000. Run the generated scripts in order.
  const replaced = point("First", 20000);
  expect(chronological(check, point("PreLevel", 10000))).toBeLessThan(0);
  const scripts = schedule([thing]);
  const entries = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19].map(level => ({
    tag: "ClSpecWhen." + level, fields: { xExtraLev: 0, xEffectLev: 0 } as Fields,
  }));
  function count(options: Options, disabled = false) {
    return entries.filter(({ tag, fields }) => {
      for (const step of scripts) {
        if (chronological(step, check) >= 0) break;
        const tags = disabled && chronological(step, replaced) > 0 ? [tag, "Helper.SpcDisable"] : [tag];
        step.evaluate(fields, { ...options, tags });
      }
      return Number(fields[flag] ?? 0) !== 0;
    }).length;
  }
  expect(count({ level: 1, classLevel: 1 })).toBe(1);
  expect(count({ level: 4, classLevel: 3 })).toBe(2);
  expect(count({ level: 3, classLevel: 2 })).toBe(1);
  expect(count({ level: 3, classLevel: 2 }, true)).toBe(0);
  expect(count({ level: 19, classLevel: 19 })).toBe(10);
  expect(count({ level: 19 })).toBe(0);
  entries[1]!.fields.xExtraLev = 1;
  expect(count({ level: 2, classLevel: 2 })).toBe(2);
  entries[1]!.fields.xEffectLev = -1;
  expect(count({ level: 2, classLevel: 2 })).toBe(1);
});

test("a poison keeps its attack, amount and duration when wrapped", () => {
  const xml = build(helpers.poison(pf.abilities.strengthPoison));
  const effect = xml.one("thing").one("bootstrap", { thing: "raPoiSTR" });
  expect(effect.one("autotag", { group: "Target" }).attr("tag")).toBe("wSting");
  expect(effect.one("assignval", { field: "abValue" }).attr("value")).toBe("2");
  expect(effect.one("assignval", { field: "abDuration" }).attr("value")).toBe("4");
  // @ts-expect-error A wrapped skill still identifies a skill.
  expect(() => innate.poison(pf.skills.fly, "bite", 1, 2)).toThrow(/ability reference.*skill/);
});

test("a raw record cannot masquerade as an already compiled creature grant", () => {
  // @ts-expect-error A raw skill has an ID but is not a compiled grant.
  expect(() => build(creature(pf.skills.fly))).toThrow("innate helper");
});

test("only spell records can supply an item spell, tooltip or polymorph effect", () => {
  const itemSpell = pf.itemSpell as (spell: unknown, info: unknown) => ReturnType<typeof pf.itemSpell>;
  const form = innate.alternateForm as (spell: unknown, shape: string) => ReturnType<typeof innate.alternateForm>;
  for (const [key, ref] of Object.entries(references)) {
    const spell = { ...(typeof ref === "string" ? { id: ref } : ref), polymorphEffect: "AlterSelf" };
    if (key === "spells" || key === "external")
      expect(() => build(creature(form(spell, "a human")))).not.toThrow();
    else expect(() => form(spell, "a human"), key).toThrow(/spell reference/);
    if (key === "spells") continue;
    expect(() => itemSpell(ref, pf.spells.light), key).toThrow(/spell reference/);
    expect(() => itemSpell(pf.spells.light, ref), key).toThrow(/spell reference/);
  }
});

test("granting an item spell requires equipment with a daily tracker", () => {
  const spell = pf.itemSpell(pf.spells.light, pf.spells.seeInvisibility);
  const options = { ...base, grants: [spell], uses: { count: 2, per: "day" } } as const;
  for (const item of [
    pf.wondrousItem({ ...options, slot: "feet" }),
    pf.customMagicItem({ identity: base, editor, grants: [spell], uses: options.uses }),
    pf.gear({ ...options, cost: 1, weight: 1 }),
  ]) {
    const owner = build(item).one("thing", { id: base.id });
    expect(owner.one("tag", { group: "SpInfo" }).attr("tag")).toBe("spSeeInv2");
    expect(owner.one("bootstrap", { thing: "spLight0" }).one("assignval", { field: "trkMax" }).attr("value")).toBe("2");
  }
  // @ts-expect-error Properties cannot provide the item's spell tracker.
  expect(() => pf.weaponProperty({ ...options, price: { bonus: 1 } })).toThrow("item spell");
  // @ts-expect-error Ordinary record grants cannot carry an item spell.
  expect(() => pf.feat(options)).toThrow("item spell");
});

// docs/catalogs.md, Custom grant tags. Classic needs a declaration even
// when this catalog is the only installed file using the new tag.
test("grant markers resolve within standalone catalogs and on property companions", () => {
  const marker = "tGiftTrial";
  const marked = { ...asFeature(pf.abilities.scent), properties: { Custom: marker } };
  const builders: ((gift: typeof marked) => pf.CatalogRecord)[] = [helpers.feat, helpers.racialAbility, helpers.classOption, helpers.gear,
    helpers.wondrousItem, helpers.customMagicItem, helpers.weaponProperty, helpers.armorProperty, helpers.ability];
  for (const create of builders) {
    const things = build(create(marked)).all("thing");
    const owner = things.find(t => t.all("bootstrap").some(g => g.attr("thing") === "xScent"))!;
    owner.one("bootstrap", { thing: "xScent" }).one("autotag", { group: "Custom", tag: marker });
    owner.one("tag", { group: "Custom", tag: marker });
  }
  const feat = pf.feat({ ...base, grants: [marked, { ...marked, id: "xOther" }] });
  build(feat).one("thing").one("tag", { group: "Custom", tag: marker });
  const named = { ...feat, tags: [pf.tag("Custom", marker, "Existing name")] };
  expect(build(named).one("thing").one("tag", { group: "Custom" }).attr("name")).toBe("Existing name");
});
