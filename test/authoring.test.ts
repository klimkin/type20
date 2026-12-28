import { expect, test } from "bun:test";
import { pathfinder } from "./simulation/pathfinder";
import { compile } from "type20/herolab";
import { program } from "type20/core";
import * as pf from "type20/pf1";
import { creatureForm } from "type20/custom-forms";

const base = { id: "xTrial", name: "Trial" };
const effects = [pf.add(pf.checks.will, 1)];
const form = { ...base, speed: 30, size: "medium" } as const;
const creature = { ...base, size: "medium", type: pf.creatureTypes.animal, alignment: "N", grants: [] } as const;
const monster = { ...creature, role: "combat", pickName: "Fox", environment: "Wood", organization: "Pair",
  treasure: "None", hitDice: 1, hp: 5, challenge: 1, modifiers: {} } as const;

test("a missing effect target names the operation even without a type check", () => {
  // @ts-expect-error A missing target is a direct-build error too.
  expect(() => pf.add(undefined, 1)).toThrow(/Missing target for add/);
  for (const missing of [undefined, null] as const) {
    for (const [name, change] of Object.entries({
      add: pf.add, set: pf.set, multiply: pf.multiply, capAt: pf.capAt, floorAt: pf.floorAt,
    })) {
      const bad = change(pf.checks.will, 1);
      Reflect.set(bad, "stat", missing);
      for (const build of [
        () => compile(pf.adjustment({ ...base, effects: [pf.when(pf.hasFeat(pf.feats.rapidShot), bad)] })),
        () => pf.feat({ ...base, effects: [bad] }),
      ]) expect(build).toThrow("Trial (xTrial) — Missing target for " + name);
    }
    for (const invalid of [
      pf.title(pf.nameOf(missing as never)),
      pf.add(pf.checks.will, pf.tagMax(missing as never, "Value")),
      pf.when(pf.hasBootstrap(missing as never, pf.abilities.scent), ...effects),
      pf.annotate(missing as never, "Note"),
    ]) expect(() => compile(pf.adjustment({ ...base, effects: [invalid] }))).toThrow(/Trial .*Missing target/);
    expect(() => pf.add(missing as never, pf.morale(2))).toThrow(/Missing target for add/);
    for (const read of [pf.skillBonus, pf.weaponBonus, pf.abilityDC, pf.pickOf, pf.bonusOf, pf.totalOf])
      expect(() => read(missing as never)).toThrow(/Missing target/);
  }
});

test("direct builds diagnose wrong expressions inside rules, including nested terms", () => {
  const errors: [pf.Action, string][] = [
    // @ts-expect-error A string cannot supply a numeric amount.
    [pf.add(pf.checks.will, "2"), "a number or numeric expression, received string"],
    // @ts-expect-error Titles need explicit formatting.
    [pf.title(5), "text or a label expression, received number"],
    // @ts-expect-error A missing condition is not an unconditional effect.
    [pf.when(undefined, ...effects), "a condition, received undefined"],
    [pf.when(pf.all(pf.above(2, 1), pf.any(false as never)), ...effects), "a condition, received boolean"],
    [pf.add(pf.checks.reflex, pf.morale(pf.plus(1, null as never))), "a number or numeric expression, received null"],
    [pf.title(pf.join("Value ", pf.signed(pf.hasFeat("fFirst") as never))), "a number or numeric expression, received compare"],
    [pf.sequenceOf(pf.title(pf.join("Value ", pf.characterLevel as never))), "text or a label expression, received macro"],
  ];
  for (const [effect, reason] of errors) {
    const input = { ...base, effects: [effect] };
    for (const build of [
      () => pf.feat(input), () => compile(pf.adjustment(input)), () => pf.racialAbility(input),
      () => pf.wondrousItem({ ...input, slot: "neck" }),
      () => pf.weaponProperty({ ...base, price: { gold: 1 }, effects: () => [effect] }),
    ]) expect(build).toThrow("Trial (xTrial) — Expected " + reason);
  }
  const gate = pf.prerequisite("Gate", pf.all(pf.above(1, "0" as never)));
  expect(() => pf.feat({ ...base, requirements: [gate] })).toThrow(/Trial .*Expected a number/);
});

test("direct builds check options before using inputs or compiling effects", () => {
  const malformed = { ...base, effects: {} as never };
  for (const build of [
    () => pf.feat(malformed), () => pf.racialAbility(malformed), () => pf.classAbility(malformed),
    () => pf.gear({ ...malformed, cost: 1, weight: 1 }),
    () => pf.wondrousItem({ ...malformed, slot: "hands" }),
  ]) expect(build).toThrow("Trial (xTrial) — Expected an array for effects");
  expect(() => pf.feat({ ...base, inputs: {} as never })).toThrow("Trial (xTrial) — Expected an array for inputs");
  for (const build of [pf.weaponProperty, pf.armorProperty]) {
    const spec = { ...malformed, price: { gold: 1 } };
    expect(() => build(spec)).toThrow("Trial (xTrial) — Expected a function for effects");
    expect(() => build({ ...spec, effects: () => ({} as never) })).toThrow("Trial (xTrial) — Expected an array from effects");
  }
});

test("malformed dictionaries cannot silently broaden menus or discard creature traits", () => {
  for (const invalid of [false, 4, [], new Map(), ""] as unknown[]) {
    // @ts-expect-error Direct builds can bypass the filter type.
    expect(() => pf.chooseDefinition(pf.components.races, { groups: invalid })).toThrow(/dictionary/);
    for (const key of ["movement", "resistance", "ranges"])
      expect(() => creatureForm({ ...form, [key]: invalid })).toThrow(/dictionary/);
    // @ts-expect-error Direct builds can bypass the stat block type.
    expect(() => pf.monster({ ...monster, modifiers: invalid })).toThrow(/dictionary/);
    const companion = { ...creature, hands: 0, classes: [pf.classes.ranger] };
    // @ts-expect-error Each level is also a dictionary.
    expect(() => pf.animalCompanion({ ...companion, byLevel: { 2: invalid } })).toThrow(/dictionary/);
  }
  // @ts-expect-error A single tag is not a list.
  expect(() => pf.chooseDefinition(pf.components.races, { groups: { HasType: "tpAnimal" } })).toThrow(/array/);
});

test("a malformed class menu cannot turn an option into a fixed ability", () => {
  for (const optionFor of [false, null, 0, "", [], { length: 1 }]) {
    // @ts-expect-error Direct builds can bypass the option type.
    expect(() => pf.classAbility({ ...base, optionFor })).toThrow(/class menu/);
  }
  expect(pf.classAbility(base).component).toBe("ClSpecial");
  expect(pf.classAbility({ ...base, optionFor: [pf.classes.rogue] }).component).toBe("CustomSpec");
});

test("every price and prerequisite variant checks its own options on a direct build", () => {
  for (const price of [{ bonus: 1, cost: 3 }, { gold: 2, cost: 3 }])
    expect(() => pf.weaponProperty({ ...base, price, grants: [pf.senses.scent] })).toThrow(/Unknown option: cost/);
  for (const condition of [{ masterHas: pf.feats.powerAttack }, { companion: pf.classAbilities.guardedStance },
    { raceGroup: pf.raceGroups.troll }]) {
    const requirement = { ...condition, message: "Trial", extra: true };
    expect(() => pf.feat({ ...base, requirements: [requirement] })).toThrow(/Unknown option: extra/);
    // @ts-expect-error Bun can load a non-text message without a type check.
    expect(() => pf.feat({ ...base, requirements: [{ ...condition, message: 42 }] })).toThrow(/text for message/);
  }
});

test("deities accept all nine alignments and only known native IDs", () => {
  const shrine = { ...base, portfolio: "Travel", symbol: "Bridge", nation: "Town", domains: [], favoredWeapons: [] };
  const codes = { LG: "LawGood", NG: "NeutGood", CG: "ChaotGood", LN: "LawNeut", N: "NeutNeut",
    CN: "ChaotNeut", LE: "LawEvil", NE: "NeutEvil", CE: "ChaotEvil" } as const;
  for (const alignment of pf.alignments) {
    const render = (value: Parameters<typeof pf.deity>[0]["alignment"]) =>
      compile(pf.catalog({ name: "Trial", records: [pf.deity({ ...shrine, alignment: value })] }));
    const id = codes[alignment];
    expect(render(alignment)).toContain(`group="AlignTemp" tag="${id}"`);
    expect(render({ id })).toBe(render(alignment));
  }
  // @ts-expect-error A misspelled native tag breaks Hero Lab data loading.
  expect(() => pf.deity({ ...shrine, alignment: { id: "LawEvl" } })).toThrow(/deity alignment.*LawEvl/);
  // @ts-expect-error Explicit equipment tags must match a supported slot too.
  expect(() => pf.equipmentOccupancy({ ...base, slot: { id: "EqipOff" }, occupiedBy: ["double"] })).toThrow(/equipment slot/);
});

test("text inputs never coerce a number into saved starting text", () => {
  // @ts-expect-error A direct build receives the original JavaScript value.
  expect(() => pf.text(5)).toThrow(/initial text/);
  const render = (input: ReturnType<typeof pf.text>) => compile(pf.adjustment({
    ...base, inputs: [input], effects: [pf.title(input)],
  }));
  // @ts-expect-error A hand-built control must follow the same rule.
  expect(() => render({ kind: "text", initial: 5 })).toThrow(/initial/);
  expect(render(pf.text("5"))).toContain('field="pSource" value="5"');
  expect(() => render(pf.text())).not.toThrow();
});

test("unknown options in variables and spreads cannot silently remove a rule", () => {
  const options = { ...base, grant: [pf.languages.auran] };
  expect(() => pf.feat(options)).toThrow(/Trial.*grant/);
  expect(() => pf.adjustment({ ...options, effects })).toThrow(/Trial.*grant/);
  expect(() => creatureForm({ ...form, ...options })).toThrow(/Trial.*grant/);
  const typo = { ...base, requirments: [] };
  for (const build of [pf.feat, pf.classAbility, pf.racialAbility])
    expect(() => build(typo)).toThrow(/requirments/);
  expect(() => pf.gear({ ...typo, cost: 1, weight: 1 })).toThrow(/requirments/);
  expect(() => pf.wondrousItem({ ...typo, slot: "eyes" })).toThrow(/requirments/);
  for (const build of [pf.weaponProperty, pf.armorProperty]) {
    // @ts-expect-error A direct build can bypass excess property checks.
    expect(() => build({ ...base, price: { bonuss: 1 }, grants: [pf.senses.scent] })).toThrow(/bonuss/);
    // @ts-expect-error Specify a bonus or a gold price, never both.
    expect(() => build({ ...base, price: { bonus: 1, gold: 3 }, grants: [pf.senses.scent] })).toThrow(/exactly one/);
  }
});

test("pick filters cannot silently turn an exclusion into an inclusion or an unfiltered query", () => {
  const typo = { ...pf.knowledge, exlcude: true };
  const skills = { ...pf.hero.skills, filter: [pf.knowledge] };
  const nested = { ...pf.hero.skills, filters: [typo] };
  const menu = pf.choose(pf.hero.skills);
  expect(() => pf.where(pf.hero.skills, typo)).toThrow("exlcude");
  expect(() => pf.matches(menu, typo)).toThrow("exlcude");
  const misspelled = { ...pf.melee, exlcude: true };
  expect(() => pf.weaponProficiency(misspelled)).toThrow("exlcude");
  expect(() => pf.choose(skills)).toThrow("filter");
  expect(() => pf.where(skills, pf.knowledge)).toThrow("filter");
  expect(() => pf.forEach(nested, () => effects)).toThrow("exlcude");
  expect(() => pf.choose(nested)).toThrow("exlcude");
  expect(() => pf.chooseDefinition(pf.where(pf.hero.skills, pf.knowledge))).toThrow("filters");
  expect(() => pf.forEachBootstrap(pf.skills.fly, () => effects, skills)).toThrow("filter");
  for (const each of [program.forEachPick, program.forEachThing])
    expect(() => each(nested, [program.stop])).toThrow("exlcude");
  // @ts-expect-error Direct builds can pass a literal menu.
  expect(() => pf.feat({ ...base, inputs: [{ kind: "choice", from: nested }], effects })).toThrow("exlcude");
  // @ts-expect-error Direct builds can pass a literal menu.
  expect(() => compile(pf.adjustment({ ...base, inputs: [{ kind: "choice", from: skills }], effects }))).toThrow("filter");
  // @ts-expect-error A string must never invert an inclusion in a direct build.
  expect(() => pf.where(pf.hero.skills, { ...pf.knowledge, exclude: "false" })).toThrow("exclude");
});

test("menus, loops and predicates honor an explicit exclusion", () => {
  const filter = { ...pf.knowledge, exclude: true };
  const other = pf.where(pf.hero.skills, filter);
  const skill = pf.choose(other);
  const xml = compile(pf.adjustment({ ...base, inputs: [skill], effects: [
    pf.when(pf.matches(skill, filter), ...effects),
    pf.forEach(other, s => [pf.add(pf.skillBonus(s), 1)]),
  ] }));
  expect(xml).toContain("component.BaseSkill &amp; !Helper.SkCatKnow");
  expect(xml).toContain("tagis[Helper.SkCatKnow] = 0");
  expect(xml).toContain('where "!Helper.SkCatKnow"');
});

test("class levels need a Pathfinder class tag, never a class helper ID", () => {
  // @ts-expect-error A class helper is not a Classes tag.
  expect(() => pf.classLevels(pf.classes.ranger)).toThrow(/class tag/);
  expect(() => pf.classLevels(pf.classes.ranger.id)).toThrow(/Ranger/);
  const rule = pf.adjustment({ ...base, effects: [pf.add(pf.checks.will, pf.classLevels("Ranger"))] });
  expect(compile(rule)).toContain("#levelcount[Ranger]");
});

test("invalid placements never fall back to a default on regular, row or pool adjustments", () => {
  const rows = { id: base.id, source: { name: base.name }, endWhen: "manual",
    onAdd: [{ target: pf.checks.will, effect: pf.morale(1).persistent() }] } as const;
  // @ts-expect-error Wrong capitalization in a direct build.
  expect(() => compile(pf.adjustment({ ...base, effects, placement: "Spell" }))).toThrow(/placement.*Spell/);
  for (const spec of [rows, { ...rows, layout: pf.effectPools("tPool") }]) {
    // @ts-expect-error A row placement must be a known name.
    expect(() => compile(pf.spellAdjustment({ ...spec, placement: "Spell" }))).toThrow(/placement.*Spell/);
    expect(compile(pf.spellAdjustment({ ...spec, placement: "conferred" }))).toContain("AdjConfer");
  }
});

test("bad creature options name the rejected input before Hero Lab sees it", () => {
  const cases = [
    [{ movement: { flying: 30 } }, "flying"], [{ maneuver: "terrible" }, "terrible"],
    [{ resistance: { electric: 5 } }, "electric"], [{ vulnerable: ["frost"] }, "frost"],
    [{ ranges: { darkvison: 30 } }, "darkvison"], [{ senses: ["sents"] }, "sents"],
    [{ size: undefined }, "creature size"],
  ] as const;
  for (const [input, name] of cases) {
    // @ts-expect-error Exercise the runtime check with an invalid input.
    expect(() => creatureForm({ ...form, ...input })).toThrow(name);
  }
  // @ts-expect-error Misspelled ability in a monster.
  expect(() => pf.monster({ ...monster, modifiers: { DEXX: 2 } })).toThrow("DEXX");
  expect(() => pf.animalCompanion({ ...creature, hands: 2, classes: [pf.classes.druid],
    // @ts-expect-error The companion table must use the same ability names.
    byLevel: { 1: { DEXX: 2 } } })).toThrow("DEXX");
  // @ts-expect-error Natural weapon queries use game terms.
  expect(() => pf.raceDefinition("rEagle").hasNaturalAttack("tallons")).toThrow("tallons");
});

test("missing monster data and unnamed native size tags cannot silently change a creature", () => {
  const { environment, ...incomplete } = monster;
  // @ts-expect-error Omitting a mandatory field must also fail a direct build.
  expect(() => pf.monster(incomplete)).toThrow(/Trial.*environment/);
  for (const key of ["environment", "pickName", "organization", "treasure", "grants"])
    expect(() => pf.monster({ ...monster, [key]: undefined })).toThrow(key);
  const companion = { ...creature, hands: 2, classes: [pf.classes.druid], byLevel: {} };
  const typo = { id: "Smal11" } as const;
  // @ts-expect-error An explicit native size must be one of Pathfinder's size tags.
  expect(() => pf.monster({ ...monster, size: typo })).toThrow(/creature size.*Smal11/);
  // @ts-expect-error Companion tags share the same size vocabulary.
  expect(() => pf.animalCompanion({ ...companion, size: typo })).toThrow(/creature size.*Smal11/);
  // @ts-expect-error Explicit role tags follow the same policy.
  expect(() => pf.monster({ ...monster, role: { id: "Speel" } })).toThrow(/monster role.*Speel/);
  const valid = pf.monster({ ...incomplete, environment, size: { id: "Small11", name: "Small" }, role: { id: "Skill" } });
  const result = compile(pf.catalog({ name: "Creatures", records: [valid] }));
  expect(result).toContain('group="RaceSize" tag="Small11" name="Small"');
  expect(result).toContain('group="RaceRole" tag="Skill"');
  expect(result).toContain('field="rEnviron" value="Wood"');
});

test("smallest and largest native sizes work in race filters and creature profiles", () => {
  const input = pf.chooseRace({ sizes: ["fine", "gargantuan", "colossal"] }).input;
  const race = compile(pf.adjustment({ ...base, inputs: [input], effects }));
  expect(race).toContain("RaceSize.Fine14");
  expect(race).toContain("RaceSize.Gargant3");
  expect(race).toContain("RaceSize.Colossal4");
  const shapes = compile(pf.adjustment({ ...base, profiles: [
    creatureForm({ ...form, id: "tFine", size: "fine" }),
    creatureForm({ ...form, id: "tColossal", size: "colossal" }),
  ] }));
  expect(shapes).toContain("herofield[tSize].value = -4");
  expect(shapes).toContain("herofield[tSize].value = 4");
});

test("required choices and text are checked on other builders too", () => {
  // @ts-expect-error A direct build might leave out a deity's portfolio.
  expect(() => pf.deity({ ...base, nation: "Here", symbol: "Wolf", alignment: "LE", domains: [], favoredWeapons: [] }))
    .toThrow(/Trial.*portfolio/);
  // @ts-expect-error Required grants cannot be silently dropped.
  expect(() => pf.creatureSubtype({ ...base, requiresType: pf.creatureTypes.animal, classSkills: [] }))
    .toThrow(/Trial.*grants/);
  // @ts-expect-error An unset duration must not compile as a blank field.
  expect(() => pf.conferredChecks({ ...base, bonus: pf.morale(1), targets: [pf.checks.will] }))
    .toThrow(/Trial.*duration/);
});

test("both editor types reject button typos without dropping the confirmation", () => {
  const button = { kind: "button", id: "drop", label: "Drop", actions: [program.stop] } as const;
  const build = (control: program.Control) => pf.catalog({ name: "Reset", records: [
    pf.feat({ ...base, editor: { id: "Reset", title: "Check", panel: "Edit", template: "Reset", width: 150, height: 50,
      rows: [{ controls: [control], top: 10, left: 10 }] } }),
  ] });
  const dynamic = (control: program.Control) => pf.adjustment({ ...base, effects,
    editor: { prefix: "Reset", title: "Check", width: 150, height: 50, content: [program.place(control, 10, 10, 100)] },
  });
  for (const editor of [build, dynamic]) {
    const typo = { ...button, confrim: "Drop all?" };
    expect(() => compile(editor(typo))).toThrow(/confrim/);
    // @ts-expect-error Confirmation requires text.
    expect(() => compile(editor({ ...button, confirm: false }))).toThrow(/confirm/);
    expect(compile(editor({ ...button, confirm: "Drop all?" }))).toContain('confirm="Drop all?"');
    // @ts-expect-error Title is a flag on captions.
    expect(() => compile(editor({ kind: "caption", id: "test", text: "Title", title: "no" }))).toThrow(/title/);
  }
});

test("nested captions, literal menus and script flags cannot accept misspelled options", () => {
  const menu = { id: "mode", kind: "menu", bind: program.state.index, choices: [{ value: 1, display: "Yes" }] } as const;
  const build = (control: program.Control) => pf.catalog({ name: "Selections", records: [
    pf.feat({ ...base, editor: { id: "Pick", title: "Choose", panel: "Edit", template: "Pick", width: 100, height: 40,
      rows: [{ controls: [control], left: 0, top: 0 }] } }),
  ] });
  const caption = { id: "caption", text: "Mode", showInvlaid: true };
  expect(() => build({ ...menu, caption })).toThrow("showInvlaid");
  const choice = { ...menu.choices[0], dispaly: "No" };
  expect(() => build({ ...menu, choices: [choice] })).toThrow("dispaly");
  // @ts-expect-error Truthy strings must not enable script options.
  expect(() => program.on("level", [program.stop], { explicitIndex: "false" })).toThrow("explicitIndex");
  // @ts-expect-error A disabled rule must not turn on because a string is truthy.
  expect(() => pf.adjustment({ ...base, effects, initiallyEnabled: "false" })).toThrow("initiallyEnabled");
});

test("reusable adjustments require complete definitions in direct builds", () => {
  // @ts-expect-error An ability needs a display name.
  expect(() => pf.ability({ id: base.id, effects })).toThrow(/xTrial.*name/);
  // @ts-expect-error An activation needs its effects.
  expect(() => pf.activation(base)).toThrow(/Trial.*effects/);
  // @ts-expect-error A resource needs a daily limit.
  expect(() => pf.resource(base)).toThrow(/Trial.*daily/);
  // @ts-expect-error The plural form requires a list of instances.
  expect(() => pf.activations({ ...base, effects: () => effects })).toThrow(/Trial.*instances/);
  // @ts-expect-error Each instance needs a label.
  const child = pf.activations({ ...base, effects: () => effects, instances: [{ value: 2 }] });
  expect(() => compile(pf.adjustment({ id: "pDemo", name: "Demo", grants: [child] }))).toThrow(/instance.*label/);
  // @ts-expect-error A counter amount must be an integer.
  expect(() => pf.counter({ max: "2" })).toThrow(/counter.*max/i);
  // @ts-expect-error A truthy flag cannot stand in for a counter.
  expect(() => pf.activation({ ...base, effects, amount: true })).toThrow(/counter/i);
});

test("nested form and actor options fail with the missing field's name", () => {
  // @ts-expect-error A selected profile must have a name.
  expect(() => pf.adjustment({ ...base, profiles: [{ id: "tTrial", effects }] })).toThrow(/tTrial.*name/);
  // @ts-expect-error Only a list can provide gizmo contents.
  expect(() => pf.adjustment({ ...base, gizmo: { entity: "Slots", contents: "slot" } })).toThrow(/Gizmo.*contents/);
  // @ts-expect-error The attached actor needs a stable ID.
  expect(() => pf.adjustment({ ...base, minion: { race: "rOwl" } })).toThrow(/actor.*id/);
  const { polyForm } = pf.beastShape(1);
  // @ts-expect-error Duration must be text.
  expect(() => pf.adjustment({ ...base, polyForm: { ...polyForm, duration: 2 } })).toThrow(/Polymorph.*duration/);
  expect(() => pf.adjustment({ ...base, polyForm: { ...polyForm,
    // @ts-expect-error A missing native procedure cannot be skipped.
    procedures: { abilities: polyForm.procedures.abilities, eligibility: polyForm.procedures.eligibility } } }))
    .toThrow(/procedures.*modifiers/);
});

test("invalid alignments cannot turn every outcome into the fallback", () => {
  const outcomes = { identical: pf.morale(2).persistent(), opposite: pf.penalty(1).consumable(),
    otherwise: pf.morale(1).persistent() };
  // @ts-expect-error A missing branch must fail even when no selected alignment uses it.
  expect(() => pf.byAlignment({ identical: outcomes.identical, otherwise: outcomes.otherwise })).toThrow("opposite");
  // @ts-expect-error The alignment key is N.
  expect(() => pf.byAlignment(outcomes)("Neutral")).toThrow(/alignment.*Neutral/);
  // @ts-expect-error Neutral cannot oppose itself.
  expect(() => pf.byAlignment({ ...outcomes, neutralOpposition: ["N"] })).toThrow(/opposing alignment/);
});

test("weapon damage and critical ranges cannot produce impossible sheet entries", () => {
  const attack = { ...base, damage: "d6", damageType: "piercing", critical: { minimum: 20, multiplier: 2 } } as const;
  for (const damage of ["1x6", "0d6", "d0", "2d", "1d6junk", ""]) {
    expect(() => pf.thrownAttack({ ...attack, damage })).toThrow(/Trial.*weapon damage/);
    // @ts-expect-error Native damage has a restricted set of tags.
    expect(() => pf.innate.attack({ kind: "bite", damage })).toThrow(/natural attack damage/);
    // @ts-expect-error The polymorph trample special also takes native dice.
    expect(() => creatureForm({ ...form, polymorph: true, attacks: [{ kind: "trample", damage }] }))
      .toThrow(/natural attack damage/);
  }
  for (const damage of ["d6", "1d6", "2d4"]) {
    const record = pf.thrownAttack({ ...attack, damage });
    expect(compile(pf.catalog({ name: "Trial", records: [record] }))).toContain('value="' + damage + '"');
  }
  for (const minimum of [0, 25, 19.5])
    expect(() => pf.thrownAttack({ ...attack, critical: { minimum, multiplier: 2 } })).toThrow("critical minimum");
  for (const multiplier of [0, 1, 2.5])
    expect(() => pf.thrownAttack({ ...attack, critical: { minimum: 20, multiplier } })).toThrow("critical multiplier");
});

test("zero reach and speed are valid, but an explicit zero rating cannot silently disappear", () => {
  expect(() => creatureForm({ ...form, speed: 0, reach: 0 })).not.toThrow();
  expect(() => creatureForm({ ...form, reach: -1 })).toThrow("reach");
  expect(() => creatureForm({ ...form, movement: { fly: -1 } })).toThrow("fly speed");
  expect(() => creatureForm({ ...form, ranges: { darkvision: 0 } })).toThrow("darkvision");
  expect(() => creatureForm({ ...form, resistance: { cold: 0 } })).toThrow("cold resistance");
  expect(() => pf.monster({ ...monster, hitDice: 0 })).toThrow("hit dice");
  expect(() => pf.monster({ ...monster, hp: -1 })).toThrow("hit points");
  expect(() => pf.monster({ ...monster, challenge: -2 })).toThrow("challenge rating");
  expect(() => pf.monster({ ...monster, challenge: 0.5, modifiers: { STR: -2 } })).not.toThrow();
});

test("a bonus must be a safe integer with or without an equipment shortcut or stance", () => {
  const stealth = pf.skillBonus(pf.pickOf(pf.skills.stealth));
  const stance = (n: number, note: boolean) => {
    const bonus = pf.add(pf.dodgeBonus, n);
    return pf.ragePower({ ...base, class: pf.classes.barbarian,
      duration: 1, toggle: "Act", display: ["Gain ", " AC"],
      bonus: note ? pf.against("melee", bonus) : bonus });
  };
  for (const amount of [1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity]) {
    expect(() => program.bonus("competence", program.self, amount)).toThrow("integer");
    expect(() => program.modify("bonus", "BonComp", program.self, amount)).toThrow("integer");
    for (const type of [pf.competence, pf.enhancement]) {
      const effects = [pf.add(stealth, type(amount))];
      expect(() => pf.feat({ ...base, effects })).toThrow("integer");
      expect(() => pf.wondrousItem({ ...base, slot: "eyes", effects })).toThrow(/Trial.*integer/);
      expect(() => pf.wondrousItem({ ...base, slot: "eyes", toggle: true, effects })).toThrow("integer");
    }
    for (const note of [true, false]) expect(() => stance(amount, note)).toThrow(/Trial.*integer/);
  }
  expect(() => stance(2, true)).not.toThrow();
  expect(() => stance(2, false)).not.toThrow();
  expect(() => pf.wondrousItem({ ...base, slot: "eyes", effects: [pf.add(stealth, pf.competence(2))] })).not.toThrow();
});

test("gear and magic items allow zero and fractional costs and weights", () => {
  const item = { ...base, weight: 0.5, cost: 0 };
  const wondrous = (values: typeof item) => pf.wondrousItem({ ...values, slot: "eyes" });
  for (const create of [pf.gear, wondrous]) {
    expect(() => create(item)).not.toThrow();
    for (const invalid of [-1, NaN, Infinity]) {
      expect(() => create({ ...item, weight: invalid })).toThrow("weight");
      expect(() => create({ ...item, cost: invalid })).toThrow("cost");
    }
  }
  for (const build of [pf.armorProperty, pf.weaponProperty]) {
    const item = { ...base, grants: [pf.senses.scent] };
    expect(() => build({ ...item, price: { bonus: 0 } })).toThrow("price bonus");
    expect(() => build({ ...item, price: { gold: -1 } })).toThrow("gold price");
  }
});

test("DC abilities use the same six names as ability modifiers", () => {
  for (const score of ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const) {
    const record = pf.racialAbility({ ...base, dc: score });
    expect(compile(pf.catalog({ name: "Trial", records: [record] }))).toContain('group="StandardDC" tag="a' + score + '"');
  }
  // @ts-expect-error Retired spelling in a direct build.
  expect(() => pf.classAbility({ ...base, dc: "charisma" })).toThrow(/ability score.*charisma/);
});

test("typed and plain race comparisons agree and reject unrelated records", () => {
  const race = pf.chooseRace();
  const reference = pf.record(pf.components.races, "rmCheetah");
  const build = (condition: pf.Predicate) => compile(pf.adjustment({
    ...base, inputs: [race.input], effects: [pf.when(condition, pf.title("Cheetah"))],
  }));
  const byName = build(race.is("rmCheetah"));
  expect(byName).toContain("rmCheetah");
  expect(build(race.is(reference))).toBe(byName);
  // @ts-expect-error A skill ID cannot denote a race.
  expect(() => race.is(pf.skills.fly)).toThrow("race reference");
});

test("draws require an explicit replacement policy in direct builds", () => {
  // @ts-expect-error A string such as "false" is truthy in JavaScript.
  expect(() => pf.draw([1, 2], 2, { replacement: "false" })).toThrow("replacement");
});

test("race draws and menu filters check names, kinds and required fields", () => {
  const draw = { types: [pf.creatureTypes.animal], count: 1 };
  // @ts-expect-error Race draws require an explicit replacement policy.
  expect(() => pf.drawRaces(draw)).toThrow("replacement");
  // @ts-expect-error A numeric trace silently leaks into a generated debugging message.
  expect(() => pf.drawRaces({ ...draw, replacement: false, trace: 5 })).toThrow("trace");
  // @ts-expect-error A collection needs a record kind even with a valid menu.
  expect(() => pf.choose({ component: "BaseWep" })).toThrow("type");
  expect(pf.drawRaces({ ...draw, replacement: true, trace: "trial" })).toBeDefined();
});

test("empty notes and zero-round stances fail during authoring", () => {
  expect(() => pf.situational(pf.choose(pf.hero.skills), "  ")).toThrow("situation");
  expect(() => pf.ragePower({ ...base, class: pf.classes.barbarian,
    duration: 0, toggle: "Act", display: ["Gain ", " AC"],
    bonus: pf.against("melee", pf.add(pf.dodgeBonus, pf.scaling({ base: 1, everyLevels: 6 }))),
  })).toThrow("rage power duration");
});

test("abilityModifier accepts exactly one score even when mapping an array", () => {
  const scores = ["STR", "DEX"] as const;
  const modifiers = scores.map(score => pf.abilityModifier(score));
  const rule = pf.feat({ ...base, effects: modifiers.map(n => pf.add(pf.checks.will, n)) });
  const xml = compile(pf.catalog({ name: "Trial", records: [rule] }));
  const run = pathfinder(xml);
  expect(run({ scores: { aSTR: 16, aDEX: 8 } }, { id: base.id }).totals.svWill).toBe(2);
  // @ts-expect-error Array.map passes extra arguments.
  expect(() => scores.map(pf.abilityModifier)).toThrow("one score");
  // @ts-expect-error A numeric lower bound is no longer a second argument.
  expect(() => pf.abilityModifier("STR", 1)).toThrow("maximum");
});

test("misspelled menu and draw options cannot silently widen the choices", () => {
  const filter = { sizes: ["small"], type: ["animal"] } as const;
  expect(() => pf.chooseRace(filter)).toThrow(/Unknown option: type/);
  const draw = { types: [pf.creatureTypes.animal], count: 1, replacement: false, size: ["small"] } as const;
  expect(() => pf.drawRaces(draw)).toThrow(/Unknown option: size/);
  const query = { groups: { RaceSize: ["Small11"] }, excludes: [] };
  expect(() => pf.chooseDefinition(pf.components.races, query)).toThrow("excludes");
  // @ts-expect-error A direct build must reject retired modifier options.
  expect(() => pf.abilityModifier("CON", { minimum: 1 })).toThrow("maximum");
  const range = { min: 1, maximum: 2 };
  expect(() => pf.counter(range)).toThrow("maximum");

  const race = pf.chooseRace({ types: [pf.creatureTypes.animal], sizes: ["small"] });
  const xml = compile(pf.adjustment({ ...base, inputs: [race.input], effects: [pf.title(race.name)] }));
  expect(xml).toContain("HasType." + pf.creatureTypes.animal.id);
  expect(xml).toContain("RaceSize.Small11");
});

test("tracker policies use one checked layout", () => {
  const row = { target: pf.checks.will, effect: pf.luck(1).consumable() };
  const spell = { id: base.id, source: { name: base.name }, endWhen: "manual", onAdd: [row, row] } as const;
  const policy = { spendOn: "activate", costs: 2 } as const;
  const tracking = { policy };
  expect(() => compile(pf.spellAdjustment({ ...spell, layout: pf.effectPools("Trial", tracking) }))).toThrow("costs");
  // @ts-expect-error A raw pool layout must not silently choose a different editor.
  expect(() => compile(pf.spellAdjustment({ ...spell, layout: { kind: "pools", prefix: "Trial" } }))).toThrow("effectPools");
  const storage = { version: "T1", capcity: 8 };
  expect(() => compile(pf.spellAdjustment({ ...spell, layout: pf.effectPools("Trial", { storage }) }))).toThrow("capcity");
  const layout = pf.effectPools("Trial", { policy: { cost: 2, spendOn: "activate" } });
  expect(compile(pf.spellAdjustment({ ...spell, layout }))).toContain("Check to spend 2 uses.");
});

test("caster levels use the same integer range on every record that declares one", () => {
  const builders = [
    (casterLevel: number) => pf.monster({ ...monster, casterLevel }),
    (casterLevel: number) => pf.wondrousItem({ ...base, slot: "eyes", casterLevel }),
    ...[pf.weaponProperty, pf.armorProperty].map(build => (casterLevel: number) =>
      build({ ...base, grants: [pf.senses.scent], price: { bonus: 1 }, casterLevel })),
  ];
  for (const build of builders) {
    for (const invalid of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(() => build(invalid)).toThrow(/Trial.*caster level/);
    const xml = compile(pf.catalog({ name: "Trial", records: [build(7)] }));
    expect(xml).toMatch(/field="(?:iCL|rSpCastLev)" value="7"/);
  }
});

test("creature counts and ratings reject invalid values while penalties remain signed", () => {
  const attack = { kind: "bite", damage: "1d6", counts: 2 } as const;
  expect(() => pf.innate.attack(attack)).toThrow("counts");
  expect(() => creatureForm({ ...form, attacks: [attack] })).toThrow("counts");
  expect(() => pf.innate.regeneration("acid", -1)).toThrow("regeneration");
  expect(() => pf.innate.summon(pf.abilities.scent, 2, 0, "Wolf")).toThrow("daily uses");
  expect(() => pf.monster({ ...monster, modifiers: { STR: 1.5 } })).toThrow("STR");
  expect(() => pf.animalCompanion({ ...creature, classes: [pf.classes.druid], byLevel: {}, hands: -1 })).toThrow("hands");
  expect(() => creatureForm({ ...form, strength: -2, naturalArmor: -1 })).not.toThrow();
  expect(() => creatureForm({ ...form, naturalArmor: NaN })).toThrow("naturalArmor");
  for (const invalid of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => pf.channelDice("positive", invalid)).toThrow("channel dice");
    expect(() => pf.senses.darkvision(invalid)).toThrow("rating");
    expect(() => pf.feat({ ...base, uses: { count: invalid, per: "day" } })).toThrow("use count");
  }
});

test("ordinary adjustments accept only known categories and keep the spell default", () => {
  const build = (options: Pick<Parameters<typeof pf.adjustment>[0], "category" | "placement">) =>
    compile(pf.adjustment({ ...base, effects, ...options }));
  expect(build({})).not.toContain("OthAdjCat");
  expect(build({ placement: "spell" })).toContain('group="OthAdjCat" tag="Spell"');
  expect(build({ category: pf.categories.skills })).toContain('group="OthAdjCat" tag="SkillProf"');
  // @ts-expect-error Unchecked builds must also reject misspelled category IDs.
  expect(() => build({ category: "Equipmnt" })).toThrow(/Trial.*category.*Equipmnt/);
  // @ts-expect-error A misspelled export must not silently select the default.
  expect(() => build({ placement: "spell", category: pf.categories.spells })).toThrow(/category/);
});

test("the custom item builder owns its analysis", () => {
  const editor = pf.purchaseEditor({ id: "Boot", title: "Boot", panel: "Fit", template: "Skills",
    defaultSlot: "feet", excludedSlots: [] }, pf.selectionList({ target: "skill" }));
  // @ts-expect-error Compiler results cannot be passed back as authoring options.
  expect(() => pf.customMagicItem({ identity: base, editor, analysis: {} })).toThrow("analysis");
});

test("race menus and monster builders share creature type and size names", () => {
  const type = pf.creatureTypes.outsider;
  const size = "small";
  const item = pf.monster({ ...monster, size, type });
  const menu = pf.chooseRace({ sizes: [size], types: [type] });
  const xml = compile(pf.adjustment({ ...base, inputs: [menu.input], effects: [pf.title(menu.name)] }));
  for (const group of ["HasType", "RaceSize"]) {
    const value = item.tags!.find(t => t.group === group)!.tag;
    expect(xml).toContain(group + "." + value);
  }
  // @ts-expect-error A bare name cannot be mistaken for a typed reference.
  expect(() => pf.chooseRace({ types: ["animal"] })).toThrow("race type");
});

test("numeric expression constructors reject nonnumeric nested values in direct builds (docs/commands.md)", () => {
  const expressions: [string, (value: pf.Amount) => pf.Amount][] = [
    ["plus", value => pf.plus(2, value)], ["minus", value => pf.minus(2, value)],
    ["times", value => pf.times(2, value)], ["minimum", value => pf.minimum(2, value)],
    ["maximum", value => pf.maximum(2, value)], ["quotient", value => pf.floorDivide(value, 2)],
  ];
  for (const [, expression] of expressions) {
    expect(() => compile(pf.adjustment({ ...base, effects: [pf.add(pf.checks.will, expression(2))] }))).not.toThrow();
    for (const invalid of [undefined, null, "unknown", [], false])
      expect(() => compile(pf.adjustment({ ...base, effects: [pf.add(pf.checks.will, expression(invalid as never))] })))
        .toThrow(/Trial.*Expected a number or numeric expression, received/);
  }
});

test("shared option diagnostics include the rule, option and rejected value (docs/commands.md)", () => {
  const build = (toggle: unknown) => pf.feat({ ...base, effects, toggle: toggle as never });
  expect(() => build(true)).not.toThrow();
  for (const invalid of [false, 5, [], null])
    expect(() => build(invalid)).toThrow(/Trial/);
  expect(() => pf.gear({ ...base, effects, cost: -1, weight: 0 })).toThrow(/Trial.*cost.*-1/);
  expect(() => pf.feat({ ...base, effects, uses: { count: -1, per: "day" } })).toThrow(/Trial.*use count.*-1/);
  expect(() => pf.monster({ ...monster, pickName: false as never })).toThrow(/Trial.*pickName.*false/);
});


test("invalid function options report their type without exposing their source (docs/commands.md)", () => {
  const invalid = () => "body that does not belong in a diagnostic";
  expect(() => pf.monster({ ...monster, pickName: invalid as never }))
    .toThrow("Trial (xTrial) — Expected text for pickName, received function");
});
