import { withRuleContext } from "../src/compiler/identity";
import { rejects } from "./rejects";
import { expect, test } from "bun:test";
import { compile, companion } from "type20/herolab";
import * as pf from "type20/pf1";
import { creatureForm } from "type20/custom-forms";
import { program as p } from "type20/core";

test("author errors cannot mask a crash inside a builder", () => {
  // A failing callback is a programming error, even if its message names an option.
  const crash = new TypeError("effects");
  const build = () => withRuleContext("Example", () => { throw crash; });
  expect(build).toThrow(TypeError);
  expect(() => rejects(build, /effects/)).toThrow(TypeError);
  expect(() => rejects(() => { throw Error("effects", { cause: crash }); }, /effects/)).toThrow(TypeError);
});

test("tag inheritance always targets the current record (examples/advanced/field-study.ts)", () => {
  const leopard = pf.record(pf.components.races, "rmLeopard");
  // @ts-expect-error A direct build must also reject an extra destination.
  rejects(() => pf.inheritTags(leopard, "HasType", p.hero), /inheritTags.*current record/);
});

// docs/dsl.md and docs/commands.md: only declared reads are available.
// See the fighter trial in docs/adjustments.md for the two valid reads.
test("dynamic expressions cannot invent numeric reads or change their arguments", () => {
  const trial = { id: "pTrial", name: "Trial" };
  for (const build of [
    (amount: pf.Amount) => compile(pf.adjustment({ ...trial, effects: [pf.add(pf.checks.will, amount)] })),
    (amount: pf.Amount) => compile(pf.catalog({ name: "Trial", records: [
      pf.feat({ ...trial, effects: [pf.add(pf.checks.will, amount)] }),
    ] })),
  ]) {
    for (const name of ["unknown", "constructor"])
      rejects(() => build({ kind: "macro", name } as never), /Unknown numeric expression/);
    rejects(() => build({ kind: "macro", name: "skillranks" } as never), /skill ID/);
    rejects(() => build({ kind: "macro", name: "BAB", id: "skFly" } as never), /takes no argument/);
    expect(() => build(pf.baseAttack)).not.toThrow();
    expect(() => build(pf.skillRanks(pf.skills.stealth))).not.toThrow();
  }
});

test("missing builder inputs produce authored diagnostics", () => {
  const builders: ((input: never) => unknown)[] = [
    pf.adjustment, pf.spellAdjustment, pf.feat, pf.gear, pf.wondrousItem, pf.customMagicItem,
    pf.classAbility, pf.racialAbility, pf.ragePower, pf.barbarianStance, pf.conferredChecks,
    pf.ability, pf.activation, pf.activations, pf.resource, pf.monster, pf.creatureSubtype,
    pf.deity, pf.animalTrick, pf.inheritedTemplate, pf.equipmentOccupancy, pf.casterLevelManeuvers,
    pf.animalCompanion, creatureForm, pf.selectionList, pf.uniqueSelections,
    pf.armorProperty, pf.weaponProperty, pf.thrownAttack, pf.catalog, pf.catalogRef, compile, companion,
  ];
  for (const build of builders) {
    for (const value of [undefined, null])
      rejects(() => build(value as never), /options object|definition|identity|record/i);
  }
  for (const build of [compile, companion])
    rejects(() => build([undefined as never]), /definition/);
  rejects(() => pf.catalog({ name: "Trial", records: [undefined as never] }), /Catalog record/);
  rejects(() => pf.adjustment({ id: "pTest", name: "Test", profiles: [undefined as never] }), /profile/);
});

test("missing operands are diagnosed before an operation uses them", () => {
  const missing = undefined as never;
  rejects(() => pf.forEach(missing, () => [pf.title("Test")]), /forEach/);
  rejects(() => pf.forEach(pf.hero.weapons, missing), /callback/);
  rejects(() => pf.against("traps", missing), /only add/);
  rejects(() => pf.against(missing, pf.add(pf.checks.reflex, 2)), /situation/);
  for (const build of [pf.maneuverBonus, pf.maneuverDefense])
    rejects(() => build(missing), /maneuver/);
  rejects(() => pf.switchedOff({} as never), /ability ID.*switchedOff/);
});

// docs/commands.md: dynamic inputs still need validation at runtime.
// The public signatures require a component, procedure and bootstrap callback.
test("definition operations diagnose missing and malformed operands", () => {
  const race = pf.record(pf.components.races, "rHuman");
  for (const missing of [undefined, null, false]) {
    rejects(() => pf.record(missing as never, "rHuman"), /Record component/);
    rejects(() => pf.record(pf.components.races, missing as never), /Hero Lab ID/);
    rejects(() => pf.definitionCount(missing as never), /definition query/);
    rejects(() => pf.call(missing as never, "checks"), /Procedure call/);
    rejects(() => pf.forEachBootstrap(missing as never, () => [pf.title("Test")]), /forEachBootstrap/);
    rejects(() => pf.forEachBootstrap(race, missing as never), /callback.*forEachBootstrap/);
  }
  rejects(() => pf.record({} as never, "rHuman"), /record component/);
  rejects(() => pf.call({ kind: "definition", id: "rHuman" } as never, "checks"), /procedure/);
  rejects(() => pf.forEachBootstrap(pf.hero.weapons as never, () => [pf.title("Test")]), /definition reference/);
  expect(pf.record(pf.hero.weapons, "wDagger").recordType).toBe("weapon");
  expect(() => pf.call(pf.procedure("Trial"), "checks")).not.toThrow();
  expect(() => pf.forEachBootstrap(race, () => [pf.title("Trial")])).not.toThrow();
});

// docs/adjustments.md and docs/beast-shape.md: calls need a named stage
// and the hooks of a native form are procedures, not record references.
test("procedure calls and native form hooks validate their operands", () => {
  const base = { id: "pHook", name: "Hook" };
  const form = pf.beastShape(1).polyForm;
  for (const step of [undefined, "check", "toString"])
    rejects(() => compile(pf.adjustment({ ...base, effects: [
      pf.call(pf.procedure("Trial"), step as never),
    ] })), /Hook.*Trial.*stage/);
  rejects(() => pf.adjustment({ ...base, polyForm: { ...form, procedures: {
    ...form.procedures, abilities: { kind: "definition", id: "rHuman" } as never,
  } } }), /abilities.*procedure/);
});

// Classic's script branch limit (recorded in compiler/program.ts) permits
// splitting independent actions, but a single action has to fit together.
test("a large rule can split at independent actions but not inside one guard", () => {
  const build = (...effects: pf.Action[]) => compile(pf.adjustment({ id: "pLarge", name: "Large", effects }));
  const lines = Array.from({ length: 70 }, () => pf.when(pf.equal(1, 1), pf.add(pf.checks.will, 1)));
  expect(() => build(...lines)).not.toThrow();
  rejects(() => build(pf.when(pf.equal(1, 1), ...lines)), /too many conditions/i);
});

// docs/catalogs.md: each record owns a single editor.
test("a catalog cannot silently discard a second record editor", () => {
  const editor = { id: "Trial", title: "Trial", panel: "Edit", template: "Trial", width: 150, height: 50,
    rows: [{ controls: [{ kind: "button", id: "drop", label: "Drop", actions: [p.stop] }], top: 10, left: 10 }] } as const;
  const feat = pf.feat({ id: "fEditor", name: "Trial", editor });
  expect(() => pf.catalog({ name: "Trial", records: [feat] })).not.toThrow();
  rejects(() => pf.catalog({ name: "Trial", records: [{ ...feat, editor }] }), /Conflicting record editors.*fEditor/);
});

// docs/simulator.md: the forged skill menu actually granted a weapon bonus.
test("pick identity and menu source must agree even when types are skipped", () => {
  const root = { id: "fStudy", name: "Study" };
  const weaponAsSkill = { ...pf.hero.weapons, type: "skill" } as const;
  const fake = { kind: "choice", from: weaponAsSkill } as never;
  const menu = pf.choose(pf.hero.skills);
  const { ...copy } = menu, { ...fixed } = pf.pickOf(pf.skills.fly);
  for (const input of [fake, copy as never]) {
    rejects(() => pf.feat({ ...root, inputs: [input] }), /builder/);
    rejects(() => compile(pf.adjustment({ ...root, inputs: [input], effects: [pf.title("Study")] })), /builder/);
  }
  rejects(() => pf.skillBonus(fixed as never), /builder/);
  rejects(() => pf.choose(weaponAsSkill), /weapon/);
  rejects(() => pf.choose({ ...pf.hero.skills, menu: pf.hero.weapons.menu }), /weapon/);
  rejects(() => pf.forEach(weaponAsSkill, () => [pf.title("Trial")]), /weapon/);
  expect(() => pf.feat({ ...root, inputs: [menu], effects: [pf.add(pf.skillBonus(menu), 2)] })).not.toThrow();
});

// docs/adjustments.md: inputs are counters, text controls or selection menus.
// A selected menu must carry its source collection before emission can use it.
test("adjustment controls diagnose missing values and malformed selection sources", () => {
  const build = (input: pf.Control) => compile(pf.adjustment({
    id: "pInputs", name: "Inputs", inputs: [input], effects: [pf.title("Trial")],
  }));
  for (const missing of [undefined, null, false]) {
    rejects(() => build(missing as never), /Inputs .*Adjustment input.*options object/);
    rejects(() => build({ kind: "choice", from: missing } as never), /Collection.*options object/);
  }
  expect(() => build(pf.counter())).not.toThrow();
  expect(() => build(pf.text())).not.toThrow();
  expect(() => build(pf.choose(pf.hero.weapons))).not.toThrow();
  expect(() => build(pf.chooseDefinition(pf.components.races))).not.toThrow();
});

test("native skill lookups require a definition even when the string is a valid ID", () => {
  // @ts-expect-error docs/adjustments.md uses a skill definition for ranks.
  rejects(() => pf.skillRanks("will"), /skill/);
  rejects(() => pf.skillRanks("skFly" as never), /skill/);
  expect(() => pf.skillRanks(pf.skills.fly)).not.toThrow();
  expect(() => pf.hasRace("rHuman")).not.toThrow();
});

test("a timed rage power reports the invalid class or bonus in game terms", () => {
  const power = { id: "cPower", name: "Power", class: pf.classes.barbarian, duration: 3,
    toggle: "Act", display: ["Gain ", " AC"] as const, bonus: pf.add(pf.dodgeBonus, 1) };
  rejects(() => pf.ragePower({ ...power, class: {} as never }), /barbarian class.*object \{\}/);
  // @ts-expect-error Dynamic calls still require a dodge bonus.
  rejects(() => pf.ragePower({ ...power, bonus: pf.add(pf.checks.will, 1) }), /Power .*Expected a dodge bonus to AC$/);
  const stance = { id: power.id, name: power.name, toggle: power.toggle, display: power.display };
  // @ts-expect-error A situation does not turn a save into dodge.
  rejects(() => pf.barbarianStance({ ...stance, bonus: pf.against("fear", pf.add(pf.checks.will, 1)) }), /Expected a dodge bonus/);
  // @ts-expect-error Only fixed amounts and class scaling work in a rage power.
  rejects(() => pf.ragePower({ ...power, bonus: pf.add(pf.dodgeBonus, pf.characterLevel) }), /fixed amount or scaling/);
});

test("invalid catalog, adjustment and form inputs cannot become ordinary rules", () => {
  const base = { id: "pTest", name: "Test" };
  const effect = pf.add(pf.checks.will, 1);
  // @ts-expect-error An empty catalog must also fail in a direct build.
  rejects(() => pf.catalog({ name: "Trial", records: [] }), /Empty catalog/);
  // @ts-expect-error A predicate group needs a condition.
  for (const empty of [pf.all(), pf.any()])
    rejects(() => compile(pf.adjustment({ ...base, effects: [pf.when(empty, effect)] })), /Empty predicate/);
  rejects(() => pf.damageType(pf.choose(pf.hero.weapons), "slash" as never, "replace"), /damage type/);
  // @ts-expect-error A thrown attack requires its critical range.
  rejects(() => pf.thrownAttack({ ...base, damage: "1d6", damageType: "piercing" }), /critical/);
  for (const rank of [0, 1.5, 5]) rejects(() => pf.beastShape(rank as never), /Beast Shape rank/);
  // @ts-expect-error Only profile adjustments can be exclusive.
  rejects(() => compile(pf.adjustment({ ...base, exclusive: "tTest", effects: [effect] })), /require profiles/);
});

// docs/semantics.md: an ordered block needs a step, and conditions
// and nested actions must be well formed even on an inactive branch.
test("direct builds validate nested actions before scheduling them", () => {
  const build = (action: pf.Action) => compile(pf.adjustment({ id: "pNested", name: "Nested", effects: [action] }));
  const guard = pf.equal(0, 1);
  // @ts-expect-error Empty sequences have no step.
  rejects(() => pf.sequenceOf(), /sequence step/);
  rejects(() => build(pf.when(guard, undefined as never)), /effect|action/i);
  rejects(() => build({ kind: "when", test: guard, effects: false } as never), /array/i);
  rejects(() => build(pf.when({ kind: "all", terms: "bad" } as never, pf.title("Invalid"))), /array/i);
  rejects(() => build(pf.title({ kind: "join", parts: false } as never)), /array/i);
  rejects(() => build(pf.add(pf.checks.attack, 0.5)), /integer/i);
});

test("a selection must have a menu and only one owner", () => {
  const owned = pf.inGizmo(pf.gizmo("Trial"), pf.hero.weapons);
  rejects(() => pf.inGizmo(pf.gizmo("Other"), owned), /already has an owner/);
  rejects(() => p.forEachThing(owned, []), /query scope/);
  rejects(() => pf.feat({ id: "fTest", name: "Test", inputs: [pf.choose(owned)] }), /current hero/);
  rejects(() => pf.chooseDefinition(""), /query component/);
  rejects(() => pf.definitionIs(pf.chooseRace().input, undefined as never), /definition reference/);
  const pick = pf.choose(pf.components.weapons);
  rejects(() => compile(pf.adjustment({ id: "pMenu", name: "Menu", inputs: [pick],
    effects: [pf.title(pf.nameOf(pick))] })), /selection menu/);
});

// docs/adjustments.md: an activation's optional counter has the same
// bounds as an adjustment counter, and its callback must return effects.
test("activation groups reject bad counters and malformed effects", () => {
  const group = { id: "aGift", name: "Gift", instances: [{ label: "Small", value: 1 }],
    effects: () => [pf.add(pf.checks.will, 1)] };
  const bounds = { min: 1, max: 3, initial: 1 };
  const amount = pf.counter(bounds);
  expect(() => pf.activations({ ...group, amount })).not.toThrow();
  rejects(() => pf.activations({ ...group, amount: { ...bounds, kind: "number" } as never }), /counter/);
  rejects(() => pf.activations({ ...group, amount: { ...bounds, kind: "counter", initial: 4 } as never }), /counter range/);
  rejects(() => pf.activations({ ...group, effects: () => undefined as never }), /array from effects/);
});

// docs/dsl.md: a computed list remains usable and is checked at build time.
test("computed ability and activation effects must produce at least one action", () => {
  const actions = (enabled: boolean): pf.Action[] => enabled ? [pf.add(pf.checks.will, 1)] : [];
  for (const grant of [pf.ability, pf.activation]) {
    const build = (enabled: boolean) => compile(pf.adjustment({
      id: "pGift", name: "Gift", grants: [grant({ id: "aGift", name: "Gift", effects: actions(enabled) })],
    }));
    expect(() => build(true)).not.toThrow();
    rejects(() => build(false), /Empty (ability|activation)/);
  }
});

test("empty actions and labels cannot silently disappear during compilation", () => {
  const rule = { id: "pEmpty", name: "Empty" };
  for (const grant of [pf.ability, pf.activation]) {
    // @ts-expect-error An ability or activation needs an effect.
    const empty = grant({ id: "aGift", name: "Gift", effects: [] });
    rejects(() => compile(pf.adjustment({ ...rule, grants: [empty] })), /Empty (ability|activation)/);
  }
  // @ts-expect-error Empty conditions and labels remain invalid at runtime.
  for (const action of [pf.when(pf.equal(1, 1)), pf.forEach(pf.hero.weapons, () => []), pf.title(pf.join())])
    rejects(() => compile(pf.adjustment({ ...rule, effects: [action] })), /Empty (effect block|label)/);
});

test("record names, class tags and totals retain their distinct meanings", () => {
  for (const name of [" ", 34 as never]) rejects(() => pf.feat({ id: "fTest", name }), /record name/);
  rejects(() => pf.hasRecord("fDodge" as never), /record for hasRecord/);
  rejects(() => pf.classLevels(pf.classes.barbarian as never), /class tag/);
  rejects(() => pf.totalOf(pf.abilityScore("STR") as never), /individual skills and saves/);
  // docs/simulator.md: deflection bypassed the dodge target and survived flat-footed.
  // @ts-expect-error Only armorClassBonus accepts deflection.
  rejects(() => pf.add(pf.dodgeBonus, pf.deflection(2)), /no bonus types.*dodge/);
  // @ts-expect-error Dodge has its own field and cannot carry a morale bonus.
  rejects(() => pf.add(pf.dodgeBonus, pf.morale(1)), /no bonus types/);
});

test("program constructors reject empty arguments, aliases and invalid counts", () => {
  // @ts-expect-error A case list needs a condition.
  rejects(() => p.cases([]), /condition/);
  for (const invalid of [undefined, null, {}, [null], [[p.present(1)]], [[null, []]]])
    rejects(() => p.cases(invalid as never), /condition/);
  rejects(() => p.procedure("Test", null as never, () => []), /signature/);
  rejects(() => p.procedure("Test", {}, undefined as never), /callback/);
  rejects(() => p.procedure("Test", {}, () => undefined as never), /procedure effects/);
  rejects(() => p.callable("Test", { value: "text" as never }), /parameter type/);
  rejects(() => p.callable("Test", {}).invoke(null as never), /arguments/);
  // @ts-expect-error Formatting needs an operand.
  rejects(() => p.format(), /operands/);
  rejects(() => p.callable("Trial", { count: "number", COUNT: "number" }), /Duplicate procedure parameter/);
  for (const bad of [-1, 1.5, NaN]) {
    rejects(() => p.trimStart("label", bad), /prefix length/);
    rejects(() => p.tagged("Value", bad), /tag number/);
    rejects(() => p.repeat(bad, i => i), /repetition count/);
    rejects(() => p.decimal.segment(1, bad), /initial counter/);
  }
  rejects(() => p.decimal.segment(1, 10), /initial counter/);
  expect(() => p.decimal.segment(1, 9)).not.toThrow();
});

// docs/commands.md: runtime checks still apply when callers skip types.
// Procedure parameters come from the declared signature; priorities are integers.
test("direct programs validate explicit procedure arguments and priorities", () => {
  const procedure = p.callable("Trial", { amount: "number" });
  const invoke = (args: Parameters<typeof procedure.invoke>[0]) =>
    p.compilePrograms([p.on("level", [procedure.invoke(args)])]);
  rejects(() => invoke({ other: 1 } as never), /Invalid procedure parameter: other/);
  // @ts-expect-error An explicit undefined argument is not an omitted parameter.
  rejects(() => invoke({ amount: undefined }), /Invalid procedure parameter: amount/);
  expect(() => invoke({ amount: 1 })).not.toThrow();
  expect(() => invoke({})).not.toThrow();
  for (const priority of [0.5, NaN, Infinity])
    rejects(() => p.validate("Trial", [p.present(1)], { priority }), /integer priority/);
  expect(() => p.validate("Trial", [p.present(1)], { priority: 0 })).not.toThrow();
});

// docs/adjustments.md: filters belong to their collection's record type,
// including filters supplied as nested conditions in a direct build.
test("direct builds validate collection sources and nested filter types", () => {
  rejects(() => pf.inGizmo(pf.gizmo("Trial"), undefined as never), /Collection/);
  const target = pf.choose(pf.hero.weapons);
  rejects(() => compile(pf.adjustment({ id: "pFilter", name: "Filter", effects: [
    pf.when({ kind: "matches", target, filter: { type: "race", group: "thingid", tag: "rHuman" } } as never,
      pf.title("Trial")),
  ] })), /Expected a weapon filter, received race/);
});

// docs/adjustments.md: the parent adjustment and an activation own distinct
// counters. New special abilities cannot also reference an existing record.
test("direct adjustment grants retain distinct ownership and reference roles", () => {
  const amount = pf.counter();
  const effect = pf.title("Trial");
  const build = (grants: readonly pf.Grant[], inputs: readonly pf.Control[] = []) =>
    compile(pf.adjustment({ id: "pGrantRoles", name: "Grant roles", grants, inputs }));
  const activation = pf.activation({ id: "aTrial", name: "Trial", amount, effects: [effect] });
  rejects(() => build([activation], [amount]), /Counter already owned by parent/);
  expect(() => build([activation], [pf.counter()])).not.toThrow();
  const special = pf.special("xTrial", "Trial", "Trial description");
  for (const extra of [{ recordType: "ability" }, { properties: {} }])
    rejects(() => build([{ ...special, ...extra } as never]), /new special.*existing record/);
  expect(() => build([special])).not.toThrow();
});

// The public Feature contract stores tag IDs as text, including numeric
// names. Validate them before sharing profile grants or reserving markers.
test("grant properties require text across adjustment, profile and feat grants", () => {
  const base = { id: "pGift", name: "Gift" };
  const grant = (properties: Record<string, string>) => ({ kind: "grant", id: "xGift", properties } as const);
  for (const build of [
    (gift: ReturnType<typeof grant>) => compile(pf.adjustment({ ...base, grants: [gift] })),
    (gift: ReturnType<typeof grant>) => compile(pf.adjustment({ ...base, profiles: [
      { id: "tGift", name: "Gift", grants: [gift] },
    ] })),
    (gift: ReturnType<typeof grant>) => pf.feat({ ...base, grants: [gift] }),
  ]) {
    for (const group of ["Custom", "Value"])
      rejects(() => build(grant({ [group]: 23 as never })), new RegExp("xGift.*" + group + ".*23"));
    expect(() => build(grant({ Custom: "Trial", Value: "23" }))).not.toThrow();
  }
});

// docs/commands.md: direct builds retain each builder's required input shape.
// Conferred targets name fixed picks; occupancy needs a condition to clear.
test("direct builders reject malformed prices identities and conferred targets", () => {
  const identity = { id: "pValidation", name: "Validation" };
  rejects(() => pf.weaponProperty({ ...identity, price: "gold" as never,
    effects: () => [pf.title("Trial")] }), /property price/);
  rejects(() => pf.customMagicItem({ identity: { ...identity, description: false as never },
    editor: { id: "Trial", title: "Trial", template: "Trial", panel: "Trial", width: 100, height: 100, rows: [] } }), /text for description/);
  // @ts-expect-error Occupancy needs at least one condition.
  rejects(() => pf.equipmentOccupancy({ ...identity, slot: "offHand", occupiedBy: [] }), /occupancy fields/);
  const checks = { ...identity, duration: "1 min.", bonus: pf.luck(1) };
  for (const target of [
    { key: "X", label: "Trial", picks: [] },
    { key: "X", label: "Trial", picks: ["svWill"], apply: () => [] },
  ]) rejects(() => pf.conferredChecks({ ...checks, targets: [target] }), /check with fixed picks/);
  expect(() => pf.conferredChecks({ ...checks, targets: [pf.checks.will] })).not.toThrow();
});

// docs/native-race.md: race choices use BaseRace and creature types retain
// their known identity, even when direct builds bypass their static types.
test("direct race queries retain creature identity and race components", () => {
  for (const change of [{ id: "tpDragon" }, { recordType: "ability" }])
    rejects(() => pf.chooseRace({ types: [{ ...pf.creatureTypes.animal, ...change } as never] }), /creature type/);
  expect(() => pf.chooseRace({ types: [pf.creatureTypes.animal] })).not.toThrow();
  const input = pf.chooseDefinition({ type: "race", component: "BaseSkill" }, { groups: { thingid: ["rOwl"] } });
  rejects(() => compile(pf.adjustment({ id: "pRaceInput", name: "Race input", inputs: [input],
    minion: { id: "familiar", race: { input, directSpeeds: [] } }, effects: [pf.title("Trial")] })), /Expected race choices/);
});
