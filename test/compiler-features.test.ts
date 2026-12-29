import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { parseXml } from "../tools/xml";
import { pathfinder } from "./simulation/pathfinder";
import { hero, type Fields } from "./simulation/expressions";
import { script } from "./simulation/script";
import { schedule } from "./simulation/schedule";
import { creatureForm } from "type20/custom-forms";
import { offset } from "../src/compiler/expressions";
import { declaredTags } from "./simulation/tags";
import { granted } from "./simulation/adjustments";
import { pools } from "./simulation/pools";

const identity = { id: "pFeature", name: "Feature" };
const rule = (...effects: pf.Action[]) => pf.adjustment({ ...identity, effects });
const records = (...entries: Parameters<typeof pf.catalog>[0]["records"]) =>
  parseXml(compile(pf.catalog({ name: "Features", records: entries })));
const program = (...body: p.Effect[]) => parseXml(compile(pf.adjustment({
  ...identity, programs: [p.on("initialize", body)],
}))).one("thing").one("eval").text;

test("a direct save penalty affects only Will", () => {
  // Pathfinder Core Rulebook, saving throws: an untyped -2 applies in full.
  const run = pathfinder(compile(rule(pf.add(pf.checks.will, -2))));
  expect(run({}, identity).totals).toMatchObject({ svWill: -2, svFort: 0, svRef: 0 });
});

for (const [name, type, expected] of [
  ["luck", (amount: pf.Amount) => pf.luck(amount), [3, 0, -2]],
  ["morale", (amount: pf.Amount) => pf.morale(amount), [3, 0, -2]],
  ["competence", (amount: pf.Amount) => pf.competence(amount), [3, 0, 0]],
] as const) {
  test(`${name} situational notes display the calculated signed modifier`, () => {
    // docs/bonus-verification.md: luck/morale retain penalties, competence floors at zero.
    const run = pathfinder(compile(rule(pf.against("fear", pf.add(pf.checks.will, type(pf.abilityModifier("CHA")))))));
    for (const [index, aCHA] of [16, 10, 6].entries()) {
      const result = run({ scores: { aCHA } }, identity);
      expect(result.totals.svWill).toBe(0);
      expect(result.notes).toHaveLength(1);
      expect(result.notes[0]).toMatchObject({ target: "svWill", source: identity.name });
      expect(Number(/^[+-]\d+/.exec(result.notes[0]!.text)?.[0])).toBe(expected[index]!);
    }
  });
}

// docs/DESIGN.md and docs/adjustments.md: shared code still reads each
// adjustment's own counter, and an unchecked adjustment has no effect.
test("shared evaluations retain the calling record's counter and switch", () => {
  function bonus(id: string) {
    const amount = pf.counter({min:1,max:8});
    return pf.adjustment({id,name:id,inputs:[amount],effects:[pf.add(pf.checks.will,amount)]});
  }
  const xml = compile([bonus("pFirst"),bonus("pSecond")]);
  const doc = parseXml(xml);
  const calls = doc.all("thing").map(t => t.one("eval").text.trim());
  expect(calls[0]).toMatch(/^call /);
  expect(calls[0]).toBe(calls[1]!);
  const run = pathfinder(xml);
  const first = {id:"pFirst",fields:{pAdjust:2,pIsOn:1}};
  const second = {id:"pSecond",fields:{pAdjust:5,pIsOn:1}};
  expect(run({},first,second).totals.svWill).toBe(7);
  expect(run({},{id:first.id,fields:{pAdjust:2,pIsOn:0}},second).totals.svWill).toBe(5);
});

// docs/catalogs.md: authored procedure calls resolve by ID in Hero Lab.
test("sharing an evaluation cannot capture a call to an external procedure", () => {
  const rules = ["pNorth","pSouth"].map(id => pf.adjustment({id,name:id,effects:[pf.add(pf.checks.reflex,2)]}));
  const external = parseXml(compile(rules)).one("procedure").attr("id").toLowerCase();
  const caller = pf.adjustment({id:"pOther",name:"Other",effects:[pf.call(pf.procedure(external),"checks")]});
  const bundle = parseXml(compile([...rules,caller]));
  expect([...bundle.procedures.keys()].map(id => id.toLowerCase())).not.toContain(external);
  expect(bundle.one("thing",{id:caller.id}).one("eval").text).toContain("call "+external);
  const target = p.callable(external, {});
  const wrapper = p.procedure("Wrapper", {}, () => [target.invoke()]);
  const nested = pf.catalog({ name: "Trial", procedures: [wrapper.definition], records: [
    pf.feat({ id: "fWrapper", name: "Wrapper", programs: [p.on("level", [wrapper.invoke()])] }),
  ] });
  const output = parseXml(compile([...rules, nested]));
  expect([...output.procedures.keys()].map(id => id.toLowerCase())).not.toContain(external);
});

test("concentration keeps the largest luck bonus and the largest luck penalty in either order", () => {
  // See mode 17 in docs/bonus-verification.md. Same-type luck penalties do not stack.
  for (const [a, b, expected] of [[2, 3, 3], [-2, -3, -3]] as const) {
    const rules = [a, b].map((amount, index) => pf.conferredChecks({
      id: "pLuck" + index, name: "Luck " + index, duration: "1 round", targets: [pf.checks.concentration], bonus: pf.luck(amount),
    }));
    const run = pathfinder(compile(pf.catalog({ name: "Concentration", records: rules })));
    const entries = rules.map((entry, index) => ({ id: entry.identity.id, fields: { pAdjust: index === 0 ? a : b } }));
    for (const order of [entries, [...entries].reverse()]) expect(run({}, ...order).totals.concentration).toBe(expected);
  }
});

test("an inherited template retains its own page, society policy and CR threshold", () => {
  // Authored test template: society legal, page 37, +2 CR beginning at 8 HD.
  const template = records(pf.inheritedTemplate({ id: "tmFeature", name: "Feature", page: 37, societyLegal: true,
    summoning: "A willing ally", challenge: { fromHD: 8, increase: 2 }, grants: [],
    defenses: { reduction: { ability: pf.abilities.coldIronDamageReduction, tiers: [{ fromHD: 1, amount: 0 }, { fromHD: 8, amount: 2 }] }, saves: [] },
  })).one("thing");
  expect(template.one("fieldval", { field: "srcPageNum" }).attr("value")).toBe("37");
  expect(template.one("arrayval", { field: "tmCRArray", index: "8" }).attr("value")).toBe("2");
  expect(template.all("tag").filter(tag => tag.attr("group") === "Helper")).toEqual([]);
});

test("conferred ability checks produce only ability notes", () => {
  // Authored test rule promises +2 luck on ability checks only.
  const bonus = pf.conferredChecks({ id: "pAbilities", name: "Ability luck", duration: "1 round", bonus: pf.luck(2), targets: [pf.checks.abilities] });
  const run = pathfinder(compile(pf.catalog({ name: "Abilities", records: [bonus] })));
  const before = run({}, { id: "pAbilities", fields: { pIsOn: 0, pAdjust: 2 } });
  const after = run({}, { id: "pAbilities", fields: { pAdjust: 2 } });
  expect(after.totals).toEqual(before.totals);
  expect(after.scores).toEqual(before.scores);
  expect(after.notes).toEqual(["aSTR", "aDEX", "aCON", "aINT", "aWIS", "aCHA"].map(target => ({
    target, text: "+2 luck to ability checks", source: "Ability luck",
  })));
});

test("a property benefits the hero only when equipped and switched on", () => {
  // docs/catalogs.md, equipment effects require wearing and an authored toggle when present.
  for (const build of [pf.armorProperty, pf.weaponProperty]) for (const toggle of [undefined, true] as const) {
    const property = build({ id: "iWard", name: "Ward", price: { bonus: 1 },
      ...(toggle && { toggle }), effects: () => [pf.add(pf.checks.will, 2)] });
    const apply = schedule([records(property).one("thing")]);
    for (const gIsEquip of [0, 1]) for (const abilActive of [0, 1]) {
      const character = hero();
      character.sheet.svWill = 0;
      for (const step of apply) step.evaluate({ abilActive }, { hero: character, carrier: { gIsEquip } });
      expect(character.sheet.svWill).toBe(gIsEquip && (!toggle || abilActive) ? 2 : 0);
    }
  }
});

test("equipment retains its calculated daily maximum in inventory", () => {
  // docs/catalogs.md, Equipment and daily uses. The item grants 3 + Cha uses a day.
  const uses = { count: pf.plus(pf.abilityModifier("CHA"), 3), per: "day" } as const;
  const editor = { id: "Rv8Ed", title: "Uses", template: "Rv8T", panel: "Uses", width: 140, height: 80,
    rows: [{ controls: [{ kind: "caption", id: "note", text: "Daily uses" }], left: 0, top: 0, width: 140 }] } as const;
  for (const item of [
    pf.gear({ ...identity, cost: 1, weight: 1, uses }),
    pf.wondrousItem({ ...identity, slot: "head", uses }),
    pf.customMagicItem({ identity, editor, uses }),
    pf.weaponProperty({ ...identity, price: { bonus: 1 }, uses }),
    pf.armorProperty({ ...identity, price: { bonus: 1 }, uses }),
  ]) {
    const apply = schedule([records(item).one("thing")]);
    for (const gIsEquip of [0, 1]) {
      const fields: Fields = { gIsEquip, trkMax: 0, trkUser: 1 };
      for (const step of apply) step.evaluate(fields, { modifiers: { aCHA: 2 }, carrier: { gIsEquip } });
      expect(fields).toMatchObject({ trkMax: 5, trkUser: 1 });
    }
  }
});

test("properties with different grants keep separate worn-item gates", () => {
  // docs/catalogs.md, properties grant abilities while their receiving equipment is worn.
  const xml = records(
    pf.armorProperty({ id: "iDark", name: "Dark", price: { bonus: 1 }, grants: [pf.senses.darkvision(30)] }),
    pf.armorProperty({ id: "iScent", name: "Scent", price: { bonus: 1 }, grants: [pf.abilities.scent] }),
  );
  const gates = new Map<string, string>();
  for (const [id, grant] of [["iDark", "raDarkVis"], ["iScent", "xScent"]] as const) {
    const property = xml.one("thing", { id });
    const tag = property.one("tag", { group: "Custom" }).attr("tag");
    const mechanic = xml.all("thing").find(thing => thing.all("bootstrap").some(value => value.attr("thing") === grant))!;
    const guard = mechanic.one("bootstrap", { thing: grant }).one("containerreq");
    expect(guard.text).toBe("hero#Custom." + tag);
    const character = hero();
    const apply = schedule([property]);
    for (const step of apply) step.evaluate({}, { hero: character, carrier: { gIsEquip: 0 }, knownTags: ["Custom." + tag] });
    expect(character.tags).toEqual([]);
    for (const step of apply) step.evaluate({}, { hero: character, carrier: { gIsEquip: 1 }, knownTags: ["Custom." + tag] });
    expect(character.tags).toEqual(["Custom." + tag]);
    gates.set(id, tag);
  }
  expect(gates.get("iDark")).not.toBe(gates.get("iScent"));
});

test("one, two and four claws retain one, one pair and two pairs", () => {
  // docs/property-testing.md, Fixed creature profiles, Four-clawed kite.
  for (const [count, pairs] of [[1, [1]], [2, [2]], [4, [2, 2]]] as const) {
    const form = creatureForm({ id: "tClaws", name: "Claws", size: "medium", speed: 30, attacks: [{ kind: "claws", damage: "1d4", count }] });
    const thing = parseXml(compile(pf.adjustment({ ...identity, profiles: [form] }))).one("thing", { id: identity.id });
    const claws = thing.all("bootstrap").filter(grant => grant.attr("thing") === "wClaw");
    expect(claws.map(grant => Number(grant.one("autotag", { group: "Value" }).attr("tag")))).toEqual([...pairs]);
  }
});

test("a profile cannot grant a skill and repeated ability improvements reach both abilities", () => {
  // docs/catalogs.md grant kinds and the authored creature's two independent improvements.
  expect(() => compile(pf.adjustment({ ...identity, profiles: [{ id: "tSkill", name: "Skill", grants: [
    // @ts-expect-error A skill is not a grantable profile benefit.
    pf.skills.fly,
  ] }] }))).toThrow(/skill/);
  const creature = pf.monster({ id: "rFeature", name: "Feature", size: "medium", type: pf.creatureTypes.animal,
    alignment: "N", role: "combat", pickName: "Feature", environment: "Any", organization: "Solo", treasure: "None",
    hitDice: 2, hp: 11, challenge: 1, modifiers: {}, grants: [], improve: [
      { ability: pf.abilities.regeneration, amount: 2 }, { ability: pf.abilities.coldIronDamageReduction, amount: 3 },
    ] });
  const character = hero();
  character.abilities = { xRegen: { abImprove: 0 }, xDamRdIron: { abImprove: 0 } };
  for (const step of schedule([records(creature).one("thing")])) step.evaluate({}, { hero: character });
  expect(character.abilities).toEqual({ xRegen: { abImprove: 2 }, xDamRdIron: { abImprove: 3 } });
});

test("a companion actor without a fixed race receives no race bootstrap", () => {
  // docs/catalogs.md, an attached actor may leave its race for the user to choose.
  const actor = pf.raceActor("mFree");
  const xml = parseXml(compile(pf.adjustment({ ...identity, minion: actor.minion, effects: [pf.add(pf.checks.will, 1)] })));
  const minion = xml.one("thing").one("minion", { id: "mFree" });
  expect(minion.all("bootstrap")).toEqual([]);
});

test("a minimum ability modifier uses one for negative and zero modifiers", () => {
  // Authored minimum 1, evaluated against ordinary Pathfinder ability modifiers.
  const run = pathfinder(compile(rule(pf.add(pf.checks.will, pf.maximum(pf.abilityModifier("CHA"), 1)))));
  for (const [aCHA, expected] of [[8, 1], [10, 1], [16, 3]] as const)
    expect(run({ scores: { aCHA } }, identity).totals.svWill).toBe(expected);
});

test("locals sharing ten initial letters keep independent values", () => {
  // docs/dsl.md, typed program locals denote distinct storage.
  const first = p.local("sharedPrefixOne"), second = p.local("sharedPrefixTwo");
  const run = script(program(p.declare(first), p.declare(second), p.set(first, 7), p.set(second, 3),
    p.allowEdits, p.set(p.numberField("pAdjust"), p.subtract(first, second))));
  const fields = { pIsOn: 1, pAdjust: 0 };
  run(fields);
  expect(fields.pAdjust).toBe(4);
});

test("nested subtraction and division preserve arithmetic parentheses", () => {
  // Ordinary arithmetic: 20-(8-2)=14, 24/(3*2)=4.
  const fields = { pIsOn: 1, pAdjust: 0, livename: "" };
  script(program(p.allowEdits, p.set(p.numberField("pAdjust"), p.subtract(20, p.subtract(8, 2))),
    p.set(p.textField("livename"), p.format("Quotient ", p.divide(24, p.multiply(3, 2))))))(fields);
  expect(fields).toEqual({ pIsOn: 1, pAdjust: 14, livename: "Quotient 4" });
});

test("offsets preserve unit and triple strides with positive and negative offsets", () => {
  // Ordinary arithmetic: offset(i,stride,delta) = i*stride+delta.
  for (const stride of [1, 3]) for (const delta of [-4, 4]) {
    const fields = { pIsOn: 1, pAdjust: 5 };
    script(program(p.allowEdits, p.set(p.numberField("pAdjust"), offset(p.numberField("pAdjust"), stride, delta))))(fields);
    expect(fields.pAdjust).toBe(5 * stride + delta);
  }
});

test("record programs emit effects before validations and requirements regardless of declaration order", () => {
  // docs/semantics.md and Hero Lab's record ordering contract.
  const effects = p.on("initialize", [p.set(p.numberField("abValue"), 2)]);
  const validation = p.validate("Validate", [p.eq(1, 1)]);
  const requirement = p.requireThat("Require", p.eq(1, 1));
  const prerequisite = p.prerequisite("Prerequisite", p.eq(1, 1));
  for (const programs of [[requirement, validation, prerequisite, effects], [effects, prerequisite, validation, requirement]]) {
    const thing = records(pf.racialAbility({ id: "raOrder", name: "Order", programs })).one("thing");
    expect(thing.children.filter(child => ["eval", "evalrule", "exprreq", "prereq"].includes(child.tag)).map(child => child.tag))
      .toEqual(["eval", "evalrule", "exprreq", "prereq"]);
  }
});

test("procedure IDs differing only in letter case are refused", () => {
  // Hero Lab identifiers are case insensitive; docs/property-testing.md, Record IDs.
  expect(() => compile(pf.catalog({ name: "Procedures", records: [pf.feat({ id: "fEmpty", name: "Empty" })],
    procedures: [p.procedure("CaseProc", {}, () => [p.stop]).definition, p.procedure("caseproc", {}, () => [p.stop]).definition],
  }))).toThrow(/duplicate/i);
});

test("fixed class language grants follow the granting class's earned thresholds", () => {
  // docs/property-testing.md, Fixed class abilities: rogue 1/2/3 receives one/one/two earned entries.
  const thing = records(pf.classAbility({ id: "cGift", name: "Gift", grants: [pf.languages.auran] })).one("thing");
  const grant = thing.one("bootstrap").one("containerreq").text;
  const field = /^fieldval:(\w+) <> 0$/.exec(grant)![1]!;
  for (const [classLevel, count] of [[1, 1], [2, 1], [3, 2]] as const) {
    let granted = 0;
    for (const threshold of [1, 3]) {
      const fields: Fields = { xExtraLev: 0, xEffectLev: 0 };
      const steps = schedule([thing]).filter(step => step.label.startsWith("Pre-levels/"));
      for (const step of steps) step.evaluate(fields, { classLevel, tags: ["ClSpecWhen." + threshold] });
      granted += Number(fields[field]);
    }
    expect(granted).toBe(count);
  }
  const option = records(pf.classAbility({ id: "cOption", name: "Option", optionFor: [pf.classes.rogue], grants: [pf.languages.auran] })).one("thing");
  expect(option.attr("compset")).toBe("CustomSpec");
  expect(option.one("tag", { group: "SpecSource" }).attr("tag")).toBe("cHelpRog");
  expect(option.one("bootstrap", { thing: "lAuran" }).all("containerreq")).toEqual([]);
});

function checkProfile(effects: pf.Action[], expectedWill: number) {
  // docs/property-testing.md, Profiles: no selection has no profile effects.
  const profiles = [
    { id: "tOne", name: "One", effects },
    { id: "tTwo", name: "Two", effects: [pf.add(pf.checks.reflex, 3)] },
  ];
  const xml = parseXml(compile(pf.adjustment({ ...identity, profiles })));
  const thing = xml.one("thing", { id: identity.id });
  for (const [selected, will, reflex] of [["", 0, 0], ["tOne", expectedWill, 0], ["tTwo", 0, 3]] as const) {
    const character = hero();
    character.sheet = { svWill: 0, svRef: 0 };
    const selectedThing = selected ? xml.one("thing", { id: selected }) : undefined;
    const tags = selectedThing?.all("tag").map(tag => tag.attr("group") + "." + tag.attr("tag")) ?? [];
    const fields = { pIsOn: 1, name: identity.name, livename: "" }, ownTags: string[] = [];
    for (const step of schedule([thing])) step.evaluate(fields, {
      hero: character, tags: ownTags, knownTags: declaredTags(xml.all("thing")),
      ...(selected && { chosen: { fields: { id: selected, name: selected }, tags } }),
    });
    expect(character.sheet).toEqual({ svWill: will, svRef: reflex });
  }
}

test("profile effects apply only for the chosen profile", () => {
  checkProfile([pf.add(pf.checks.will, 2)], 2);
});

test("a profile caps Will after additions in either declaration order", () => {
  // docs/semantics.md, Limits and ability scores. The cap belongs only to the active profile.
  const bonus = pf.add(pf.checks.will, 9), cap = pf.capAt(pf.checks.will, 5);
  checkProfile([bonus, cap], 5);
  checkProfile([cap, bonus], 5);
});

test("an exclusive profile adjustment blocks a second adjustment in the same group", () => {
  // docs/adjustments.md, exclusive groups permit only one selected adjustment to apply.
  const make = (id: string, profile: string, amount: number) => pf.adjustment({ id, name: id, exclusive: "tExclusive",
    profiles: [{ id: profile, name: profile, effects: [pf.add(pf.checks.will, amount)] }],
  });
  const xml = parseXml(compile([make("pFirst", "tFirst", 2), make("pSecond", "tSecond", 3)]));
  const names = declaredTags(xml.all("thing"));
  for (const order of [["pFirst", "tFirst", "pSecond", "tSecond", 2], ["pSecond", "tSecond", "pFirst", "tFirst", 3]] as const) {
    const character = hero();
    character.sheet.svWill = 0;
    for (const [id, selection] of [[order[0], order[1]], [order[2], order[3]]]) {
      const chosen = xml.one("thing", { id: selection! });
      const tags = chosen.all("tag").map(tag => tag.attr("group") + "." + tag.attr("tag"));
      const thing = xml.one("thing", { id: id! });
      const fields = { pIsOn: 1, name: id!, livename: "" };
      const ownTags = thing.all("tag").map(tag => tag.attr("group") + "." + tag.attr("tag"));
      for (const step of schedule([thing])) step.evaluate(fields, {
        hero: character, tags: ownTags, knownTags: names, chosen: { fields: { id: selection!, name: selection! }, tags },
      });
    }
    expect(character.sheet.svWill).toBe(order[4]);
  }
});

test("every race in menus of 60, 61 and 121 choices binds exactly its own actor race", () => {
  // docs/property-testing.md, Profiles, script batches: every branch across a script boundary must remain reachable.
  for (const count of [60, 61, 121]) {
    const ids = Array.from({ length: count }, (_, index) => "rChoice" + index);
    const actor = pf.chooseRaceActor("mChoices", ids);
    const thing = parseXml(compile(pf.adjustment({ ...identity, minion: actor.minion,
      inputs: actor.inputs, effects: [pf.appendDescription("Choices")] }))).one("thing");
    const races = thing.one("minion").all("bootstrap");
    const names = declaredTags([thing]);
    const select = thing.all("eval").filter(step => step.attr("phase") === "First" && step.attributes.priority === "1").map(step => script(step.text));
    for (const id of ["", ...ids]) {
      const tags: string[] = [];
      for (const run of select) run({ pChosen: id }, { minions: { mChoices: tags }, knownTags: names });
      expect(races.filter(race => granted(race.one("containerreq").text, tags, names)).map(race => race.attr("thing")))
        .toEqual(id ? [id] : []);
    }
  }
});

test("59, 60, 61 and 121 guarded annotations all apply in declaration order", () => {
  // docs/property-testing.md, Profiles, script batches and docs/semantics.md, presentation order.
  for (const count of [59, 60, 61, 121]) {
    const amount = pf.counter({ min: 0, max: 1, initial: 1 });
    const effects = Array.from({ length: count }, (_, index) => pf.when(pf.equal(amount, 1), pf.appendDescription(`${index},`)));
    const thing = parseXml(compile(pf.adjustment({ ...identity, inputs: [amount], effects }))).one("thing");
    for (const pAdjust of [0, 1]) {
      const fields = { pIsOn: 1, pAdjust, DescAppend: "" };
      for (const step of schedule([thing])) step.evaluate(fields);
      expect(fields.DescAppend.split("{br}").filter(Boolean)).toEqual(pAdjust ? Array.from({ length: count }, (_, index) => `${index},`) : []);
    }
  }
});

test("a DC change and a condition change reach their own native fields", () => {
  // docs/adjustments.md: abilityDC changes the ability DC; flankingBonus changes the condition's value.
  const thing = parseXml(compile(rule(pf.add(pf.abilityDC(pf.pickOf(pf.abilities.regeneration)), 2), pf.add(pf.flankingBonus, 3)))).one("thing");
  const character = hero();
  character.abilities = { xRegen: { abDC: 14, abValue2: 7 }, pstFlankin: { abDC: 10, abValue2: 2 } };
  for (const step of schedule([thing])) step.evaluate({ pIsOn: 1 }, { hero: character });
  expect(character.abilities).toEqual({ xRegen: { abDC: 16, abValue2: 7 }, pstFlankin: { abDC: 10, abValue2: 5 } });
});

test("a check group combines its fixed pick and its custom handler exactly once", () => {
  // docs/dsl.md, reusable effect targets; authored +2 luck applies to Will and Knowledge skills.
  const knowledge = pf.collectionCheck("knowledge", "Knowledge", pf.components.skills, p.tagged("Helper", "SkCatKnow"));
  const combined = pf.checkGroup("study", "Study", pf.checks.will, knowledge, pf.checks.will);
  const tracker = pf.spellAdjustment({ id: "pGroup", source: { name: "Group" }, endWhen: "manual",
    layout: pf.effectPools("Group"), onAdd: [{ target: combined, effect: pf.luck(2).persistent() }],
  });
  const fixture = pools(tracker), state = fixture.fresh();
  const character = hero();
  character.skills = [
    { fields: { id: "skKnowArc", Bonus: 0 }, tags: ["Helper.SkCatKnow"] },
    { fields: { id: "skStealth", Bonus: 0 }, tags: [] },
  ];
  fixture.run(state, { hero: character });
  expect(character.bonuses).toEqual({ svWill: { BonLuck: 2 }, skKnowArc: { BonLuck: 2 } });
});

test("all inside any preserves the compound native filter's truth table", () => {
  // Ordinary logic: (slashing AND keen) OR piercing.
  const filter = p.matchAny(p.matchAll(p.tagged("wType", "S"), p.tagged("Helper", "Keen")), p.tagged("wType", "P"));
  const apply = script(program(p.forEachPick("BaseWep", [p.increase(p.numberField("Bonus", p.each), 1)], filter)));
  const character = hero();
  character.weapons = [[], ["wType.S"], ["Helper.Keen"], ["wType.P"], ["wType.S", "Helper.Keen"], ["wType.P", "wType.S", "Helper.Keen"]]
    .map(tags => ({ fields: { Bonus: 0 }, tags }));
  apply({ pIsOn: 1 }, { hero: character });
  expect(character.weapons.map(weapon => weapon.fields.Bonus)).toEqual([0, 0, 0, 1, 1, 1]);
});

test("a bootstrap loop visits each linked record once with and without a filter", () => {
  // docs/simulator.md, Script scope and phase IDs. A bootstrap visits linked definitions.
  const links = [
    { fields: { id: "wBite" }, tags: ["component.BaseNatWep"] },
    { fields: { id: "raSense" }, tags: [] },
    { fields: { id: "wClaw" }, tags: ["component.BaseNatWep"] },
  ];
  for (const filtered of [false, true]) {
    const trace: string[] = [];
    const apply = script(program(p.forEachThing("BaseRace", [
      p.forEachBootstrap(p.eachThing, [p.debug(p.recordId(p.eachThing))],
        ...(filtered ? [p.tagged("component", "BaseNatWep")] : [])),
    ], p.tagged("thingid", "rBeast"))));
    apply({ pIsOn: 1 }, { catalog: [{ fields: { id: "rBeast" }, tags: ["thingid.rBeast"] }],
      knownTags: ["thingid.rBeast"], bootstraps: { rBeast: links }, trace });
    expect(trace).toEqual(filtered ? ["wBite", "wClaw"] : ["wBite", "raSense", "wClaw"]);
  }
});

test("a single-type native draw returns only that type and excludes obsolete and companion records", () => {
  // docs/dsl.md, Sample native records; drawRaces declares Animal as the only accepted type.
  const draw = pf.drawRaces({ types: [pf.creatureTypes.animal], count: 1, replacement: false, trace: "Animal draw" });
  const tracker = pf.spellAdjustment({ id: "pAnimals", source: { name: "Animals" }, endWhen: "manual", layout: pf.effectPools("Anml"),
    onAdd: draw.classify({ animal: { target: pf.checks.will, effect: pf.morale(2).consumable() } }),
  });
  const fixture = pools(tracker);
  const catalog = [
    { fields: { id: "rCat", name: "Cat" }, tags: ["HasType.tpAnimal"] },
    { fields: { id: "rFox", name: "Fox" }, tags: ["HasType.tpAnimal"] },
    { fields: { id: "rHound", name: "Hound" }, tags: ["HasType.tpMagBeast"] },
    { fields: { id: "rOld", name: "Old" }, tags: ["HasType.tpAnimal", "Helper.Obsolete"] },
    { fields: { id: "rPet", name: "Pet" }, tags: ["HasType.tpAnimal", "component.BaseComp"] },
  ];
  const seen = new Set<string>();
  for (const choice of [0, 1]) {
    const trace: string[] = [];
    fixture.run(fixture.fresh(), { catalog, trace, random: limit => choice % limit });
    expect(trace).toHaveLength(1);
    expect(trace[0]).toMatch(/^Animal draw 0 (rCat Cat|rFox Fox)$/);
    seen.add(trace[0]!);
  }
  expect(seen.size).toBe(2);
});

test("a refused gear supplement names both items in either catalog order", () => {
  // docs/commands.md, direct builders validate options; the author must be able to identify both mismatched items.
  const coat = { id: "gCoat", name: "Coat", cost: 1, weight: 1 };
  const note = pf.against("cold", pf.add(pf.checks.fortitude, 2));
  const supplement = pf.gear({ id: "gFur", name: "Fur", cost: 1, weight: 1,
    combinedNote: note, supplements: pf.record(pf.components.gear, "gCoat") });
  expect(() => records(pf.gear({ ...coat, combinedNote: note }), supplement)).not.toThrow();
  for (const base of [pf.gear({ ...coat, combinedNote: pf.against("fear", pf.add(pf.checks.fortitude, 2)) }),
    pf.gear({ ...coat, uses: { count: 1, per: "day" } })]) {
    for (const order of [[base, supplement], [supplement, base]])
      expect(() => records(...order)).toThrow(/Fur.*Coat.*gCoat/);
  }
});

test("spell help identifies the matching school, level and name in both editors", () => {
  // docs/trackers.md, Spell information. The two real spells share a level.
  for (const [name, school, tag] of [["Fireball", "evocation", "Evocation"], ["Haste", "transmutation", "Transmutat"]] as const)
    for (const layout of [{ childPrefix: "Trial", tagPrefix: "Trial", labelPrefix: "#" }, pf.effectPools("Trial")]) {
      const source = { name: "Test", reference: { name, school, level: 3 } };
      const rule = pf.spellAdjustment({ id: "pSchool", source, layout, endWhen: "manual",
        onAdd: [{ target: pf.checks.will, effect: pf.luck(1).consumable() }] });
      const parent = parseXml(compile(rule)).one("thing", { id: rule.id });
      const lookup = parent.all("eval").find(e => e.text.includes("BaseSpell"))!;
      const fields: Fields = {};
      script(lookup.text)(fields, { catalog: [
        { fields: { id: "right", name }, tags: ["sLevel.3", "sSchool." + tag] },
        { fields: { id: "otherSchool", name }, tags: ["sLevel.3", "sSchool.Divination"] },
        { fields: { id: "otherName", name: "Other" }, tags: ["sLevel.3", "sSchool." + tag] },
        { fields: { id: "otherLevel", name }, tags: ["sLevel.2", "sSchool." + tag] },
      ] });
      expect(fields.info).toBe("SpInfo.right");
    }
});
