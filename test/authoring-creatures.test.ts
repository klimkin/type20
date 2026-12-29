import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { parseXml } from "../tools/xml";

const buildRecord = (record: Parameters<typeof pf.catalog>[0]["records"][number]) =>
  compile(pf.catalog({ name: "Input checks", records: [record] }));

const identity = { id: "xInputs", name: "Input trial" };
const defenses = { reduction: { ability: pf.abilities.coldIronDamageReduction, tiers: [{ fromHD: 1, amount: 1 }, { fromHD: 5, amount: 2 }] }, saves: [] } as const;
const template = { ...identity, page: 1, summoning: "Trial", challenge: { fromHD: 1, increase: 1 }, grants: [], defenses };

test("only an explicit Society exclusion marks a creature subtype as ineligible", () => {
  // Hero Lab editor, Helper.NoPathSoc: Not Allowed for Pathfinder Society Characters.
  for (const [options, excluded] of [[{}, false], [{ societyLegal: true }, false], [{ societyLegal: false }, true]] as const) {
    const subtype = pf.creatureSubtype({
      ...identity, ...options, requiresType: pf.creatureTypes.animal, classSkills: [], grants: [],
    });
    const tags = parseXml(buildRecord(subtype)).one("thing", { id: identity.id }).all("tag");
    expect(tags.some(tag => tag.attr("group") === "Helper" && tag.attr("tag") === "NoPathSoc")).toBe(excluded);
  }
});

test("template options reject one invalid value after a successful direct build (docs/commands.md)", () => {
  const build = (changes: object) => buildRecord(pf.inheritedTemplate({ ...template, ...changes }));
  expect(() => build({})).not.toThrow();
  for (const page of [undefined, null, "one", -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => build({ page })).toThrow(/Input trial.*page/);
  for (const fromHD of [undefined, null, "one", 0, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => build({ challenge: { ...template.challenge, fromHD } })).toThrow(/Input trial.*(fromHD|challenge threshold)/);
  for (const societyLegal of [null, "yes", 1, []])
    expect(() => build({ societyLegal })).toThrow(/Input trial.*societyLegal/);
});

test("defense tiers and saving throw options reject malformed values (docs/commands.md)", () => {
  const build = (value: unknown) => buildRecord(pf.inheritedTemplate({ ...template, defenses: value as never }));
  expect(() => build(defenses)).not.toThrow();
  const cases: [unknown, RegExp][] = [
    [{ ...defenses, saves: "Will" }, /saves/],
    [{ ...defenses, reduction: { ...defenses.reduction, tiers: [] } }, /tiers/],
    [{ ...defenses, reduction: { ...defenses.reduction, tiers: [{ fromHD: 0, amount: 1 }, { fromHD: 5, amount: 2 }] } }, /hit dice threshold/],
    [{ ...defenses, reduction: { ...defenses.reduction, tiers: [{ fromHD: 1, amount: -1 }, { fromHD: 5, amount: 2 }] } }, /damage reduction/],
    [{ ...defenses, saves: [{ target: pf.checks.initiative, amount: 1 }] }, /saving|saves|Fortitude/],
    [{ ...defenses, saves: [{ target: pf.checks.will, amount: 0.5 }] }, /save modifier/],
  ];
  for (const [value, message] of cases) expect(() => build(value)).toThrow(message);
});

test("creature improvement and scaling options reject malformed values (docs/commands.md)", () => {
  const creature = { ...identity, size: "medium", type: pf.creatureTypes.animal, alignment: "N", grants: [],
    role: "combat", pickName: "Trial", environment: "Trial", organization: "Trial", treasure: "None",
    hitDice: 1, hp: 1, challenge: 1, modifiers: {} } as const;
  const build = (changes: object) => buildRecord(pf.monster({ ...creature, ...changes }));
  expect(() => build({ improve: [{ ability: pf.abilities.scent, amount: 1 }] })).not.toThrow();
  for (const amount of [undefined, null, "one", 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => build({ improve: [{ ability: pf.abilities.scent, amount }] })).toThrow(/(amount|ability improvement)/);
  for (const ability of [undefined, null, pf.skills.fly])
    expect(() => build({ improve: [{ ability, amount: 1 }] })).toThrow(/ability/);
  const subtype = { ...identity, requiresType: pf.creatureTypes.animal, classSkills: [], grants: [] };
  const scaled = (value: unknown) => buildRecord(pf.creatureSubtype({ ...subtype, perHitDie: value as never }));
  expect(() => scaled({ armor: true, resistanceBase: 1, innateSkills: [pf.skills.fly] })).not.toThrow();
  for (const value of [{ armor: "yes" }, { resistanceBase: -1 }, { innateSkills: "Fly" }, { ability: pf.skills.fly }, { spellSource: 1 }])
    expect(() => scaled(value)).toThrow(/(armor|base resistance|innateSkills|ability|spellSource)/);
});

test("each skill earns one rank per HD even when referenced by different spellings (docs/catalogs.md)", () => {
  const base = { ...identity, grants: [] };
  const monster = (ranksPerHitDie: (typeof pf.skills.fly | string)[]) => buildRecord(pf.monster({
    ...base, size: "medium", type: pf.creatureTypes.outsider, alignment: "N", role: "combat",
    pickName: "Sky", environment: "Sky", organization: "Solitary", treasure: "None",
    hitDice: 3, hp: 16, challenge: 1, modifiers: {}, ranksPerHitDie,
  }));
  const subtype = (innateSkills: (typeof pf.skills.fly | string)[]) => buildRecord(pf.creatureSubtype({
    ...base, requiresType: pf.creatureTypes.outsider, classSkills: [], perHitDie: { innateSkills },
  }));
  for (const build of [monster, subtype]) {
    expect(() => build([pf.skills.fly, "skSwim"])).not.toThrow();
    for (const repeat of [pf.skills.fly, "skFly", "SKFLY"]) {
      expect(() => build([pf.skills.fly, "skSwim", repeat]))
        .toThrow(/Input trial.*(ranksPerHitDie|perHitDie.innateSkills)\[2\].*duplicate.*skfly/i);
    }
  }
});

test("race filters reject malformed names and non-list options (docs/commands.md)", () => {
  const build = (value: unknown) => {
    const race = pf.chooseRace(value as never);
    return compile(pf.adjustment({ ...identity, inputs: [race.input], effects: [pf.title(race.name)] }));
  };
  expect(() => build({ types: [pf.creatureTypes.animal], sizes: ["small"] })).not.toThrow();
  for (const value of [{ types: "animal" }, { types: ["animal"] }, { types: [null] }, { sizes: "small" }, { sizes: ["Small"] }, { sizes: [null] }, { types: [] }, { sizes: [] }])
    expect(() => build(value)).toThrow(/(types|race type|sizes|creature size|definition filter)/);
});

test("natural attacks reject invalid kinds, dice and counts (docs/commands.md)", () => {
  const attack = { kind: "claws", damage: "1d4", count: 2 } as const;
  const build = (changes: object) => buildRecord(pf.monster({ ...identity, size: "medium", type: pf.creatureTypes.animal,
    alignment: "N", role: "combat", pickName: "Trial", environment: "Trial", organization: "Trial", treasure: "None",
    hitDice: 1, hp: 1, challenge: 1, modifiers: {}, grants: [pf.innate.attack({ ...attack, ...changes })] }));
  expect(() => build({})).not.toThrow();
  for (const kind of [undefined, null, "claw", 1]) expect(() => build({ kind })).toThrow(/(kind|natural attack)/);
  for (const damage of [undefined, null, "d4", [], 0]) expect(() => build({ damage })).toThrow(/(damage|natural attack)/);
  for (const count of [null, "two", 0, 0.5, Number.MAX_SAFE_INTEGER + 1]) expect(() => build({ count })).toThrow(/count/);
});


test("familiar options reject invalid ranges and reference kinds (docs/commands.md)", () => {
  const familiar = { minCasterLevel: 3, feat: pf.feats.improvedFamiliar, waiveFor: pf.archetypes.firstWorldCaller,
    resistanceBase: 5, levelMessage: "Requires level", featMessage: "Requires feat" };
  const build = (changes: object) => buildRecord(pf.inheritedTemplate({ ...template, familiar: { ...familiar, ...changes } }));
  expect(() => build({})).not.toThrow();
  for (const key of ["minCasterLevel", "resistanceBase"] as const)
    for (const value of [undefined, null, "three", -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
      expect(() => build({ [key]: value })).toThrow(/(minCasterLevel|resistanceBase|minimum caster level|base resistance)/);
  for (const [key, value] of [["feat", pf.skills.fly], ["waiveFor", pf.feats.improvedFamiliar], ["levelMessage", 1], ["featMessage", false]] as const)
    expect(() => build({ [key]: value })).toThrow(/(feat|archetype|levelMessage|featMessage)/);
});

// docs/dsl.md permits computed lists. Only a literal proves its length
// before the build, so keep the same lower bounds for dynamic inputs.
test("computed class menus, proficiency filters and HD tiers accept valid lengths", () => {
  const classes = [pf.classes.barbarian].map(x => x);
  const filters = [pf.melee].map(x => x);
  const tiers = [1,5].map(fromHD => ({ fromHD, amount: fromHD }));
  const build = () => buildRecord(pf.classAbility({ ...identity, optionFor: classes,
    effects: [pf.weaponProficiency(...filters)] }));
  const reduction = { ability: pf.abilities.coldIronDamageReduction, tiers };
  const scale = () => buildRecord(pf.inheritedTemplate({ ...template, defenses: { reduction, saves: [] } }));
  expect(build).not.toThrow();
  expect(scale).not.toThrow();
  classes.pop();
  expect(build).toThrow(/class menu/);
  filters.pop();
  expect(() => pf.weaponProficiency(...filters)).toThrow(/weapon filter/);
  tiers.pop();
  expect(scale).toThrow(/tiers/);
  // @ts-expect-error One literal tier cannot describe a progression.
  expect(() => pf.inheritedTemplate({ ...template, defenses: { ...defenses, reduction: { ...reduction, tiers: [{ fromHD: 1, amount: 1 }] } } })).toThrow(/tiers/);
});

// docs/adjustments.md accepts a named ability directly in grants.
test("a typed list of grants accepts the same references as an inline adjustment", () => {
  const grants: pf.Grant[] = [pf.abilities.scent];
  expect(compile(pf.adjustment({ ...identity, grants }))).toContain(pf.abilities.scent.id);
  // @ts-expect-error A skill is not an adjustment grant.
  const skill: pf.Grant = pf.skills.fly;
  expect(() => compile(pf.adjustment({ ...identity, grants: [skill] }))).toThrow(/skill/i);
});
