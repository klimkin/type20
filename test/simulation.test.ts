import { expect, test } from "bun:test";
import { compareXml, parseXml } from "../tools/xml";
import { script, valid } from "./simulation/script";
import type { Fields } from "./simulation/expressions";
import { hero } from "./simulation/expressions";
import { adjustments, granted } from "./simulation/adjustments";
import { rows } from "./simulation/reading";
import { morale, spellAdjustment } from "type20/pf1";
import { schedule } from "./simulation/schedule";
import { compile } from "type20/herolab";
import { program as p } from "type20/core";
import { pathfinder } from "./simulation/pathfinder";
import { catalog, catalogRef, feat, hasFeat, hasRecord, feats, when, abilityModifier, activation, add, adjustment, checks, naturalArmorBonus } from "type20/pf1";

// Live counts in docs/property-testing.md, Repeated tag assignment.
test("tagcount includes duplicates and one deletion clears every copy", () => {
  for (const tag of ["Custom.t20RptZ9", "Hero.RageStance", "Helper.Keen", "Hero.EquipOff"]) {
    const fields = { livename: "" };
    const read = `field[livename].text &= "" & hero.tagcount[${tag}]`;
    const assign = `perform hero.assign[${tag}]`;
    script([read, assign, read, assign, read, `perform hero.delete[${tag}]`, read].join("\n"))(
      fields, { knownTags: ["Custom.t20RptZ9"] });
    expect(fields.livename).toBe("0120");
  }
});

test("a formatted numeric value is stored as text before a later display reads it", () => {
  // docs/property-testing.md, Numeric text assignment: the live prepare/display probe showed Fmt 4.
  const rule = adjustment({ id: "pTextValue", name: "Text value", programs: [
    p.on("prepare", [p.set(p.state.text(), p.format(p.sum(1, 3)))]),
    p.on("display", [p.set(p.state.name, p.format("Fmt ", p.state.text()))]),
  ] });
  const result = pathfinder(compile(rule))({}, { id: rule.id });
  expect(result.entries[rule.id]).toMatchObject({ abText: "4", livename: "Fmt 4" });
});

test("text assignment coerces a number while numeric assignment preserves its value", () => {
  // The live numeric-text observation applies to the field's text representation, not numeric storage.
  const fields = { abText: "", abValue: 0 };
  script("field[abText].text = 1 + 3\nfield[abValue].value = 1 + 3")(fields);
  expect(fields).toEqual({ abText: "4", abValue: 4 });
});

test("a feat in this catalog is visible to checks through its record or named reference", () => {
  const gift = feat({ id: "fGift", name: "Training" });
  const observer = feat({ id: "fObserver", name: "Observer", effects: [
    when(hasFeat(gift), add(checks.will, 2)),
    when(hasRecord(gift), add(checks.reflex, 3)),
    when(hasRecord(catalogRef(gift)), add(checks.fortitude, 4)),
  ] });
  const run = pathfinder(compile(catalog({ name: "Training", records: [observer, gift] })));
  const entry = { id: "fObserver" };
  expect(run({}, entry).totals).toMatchObject({ svWill: 0, svRef: 0, svFort: 0 });
  expect(run({}, entry, { id: "fGift" }).totals).toMatchObject({ svWill: 2, svRef: 3, svFort: 4 });
});

test("simulation interleaves activation and parent evaluations by phase and priority", () => {
  const apply = adjustments(`<document>
    <thing id="parent">
      <eval phase="PostAttr" priority="5000">field[log].text &amp;= "C"</eval>
      <eval phase="PreLevel" priority="9000">field[log].text &amp;= "A"</eval>
    </thing>
    <thing id="child">
      <eval phase="PostAttr" priority="1000">root.field[log].text &amp;= field[key].text</eval>
    </thing>
  </document>`);
  const fields = { log: "" };
  apply("parent", fields, {}, [{ id: "child", fields: { key: "B" } }]);
  expect(fields.log).toBe("ABC");
  for (const event of ['phase="Mystery"', 'phase="First" priority="bad"'])
    expect(() => schedule([parseXml(`<document><eval ${event}/></document>`)])).toThrow("Unsupported simulation schedule");
});

test("an active child shares the hero and honors its parent's switch", () => {
  const xml = compile(adjustment({ id: "pTrial", name: "Trial",
    effects: [add(naturalArmorBonus, abilityModifier("CON"))],
    grants: [activation({ id: "aTrial", name: "Focus", effects: [add(checks.will, 2)] })],
  }));
  const apply = adjustments(xml);
  for (const pIsOn of [0,1]) for (const abilActive of [0,1]) {
    const h = hero();
    apply("pTrial", { pIsOn }, { hero: h, modifiers: { aCON: 3 } }, [{ id: "aTrial", fields: { abilActive } }]);
    expect(h.sheet.mNatural ?? 0).toBe(pIsOn * 3);
    expect(h.sheet.svWill ?? 0).toBe(pIsOn * abilActive * 2);
  }
});

test("the simulator rejects unsupported grant conditions and misdirected field writes", () => {
  for (const requirement of ["!hero#Custom.Wolf", "hero#Custom.Wolf & hero#Custom.Bear"])
    expect(() => granted(requirement, ["Custom.Wolf"])).toThrow("Unsupported grant condition");
  for (const [target, field] of [["svWill", "abDC"], ["Speed", "abDC"], ["Damage", "tSpeed"], ["Damage", "Bonus"]])
    expect(() => script(`hero.child[${target}].field[${field}].value += 4`)).toThrow("Unsupported target field");
});

// Classic rejected this binding on the Harrowing row (docs/adjustment-storage.md).
test("a tracker counter cannot be bound to an adjustment", () => {
  const publish = script("trustme\nfield[trkUser].value = 1");
  const fields = { trkUser: 0 };
  expect(() => publish(fields, { component: "InPlay" })).toThrow("field[trkUser] on InPlay");
  publish(fields, { component: "Tracker" });
  expect(fields.trkUser).toBe(1);
});

// docs/simulator.md, Shared button and label procedures. Classic retains
// scratch locals between calls, even when the caller resets the result.
test("procedure scratch survives calls within one evaluation", () => {
  const count = "var result as number\nvar scratch as number\nscratch += 1\nresult = scratch";
  const run = script([
    "var result as number", "result = 0", "call count", 'field[livename].text = "Trial " & result',
    "result = 0", "call count", 'field[livename].text &= " then " & result',
  ].join("\n"), "", new Map([["count", count]]));
  for (let i = 0; i < 2; i++) {
    const fields = { livename: "" };
    run(fields);
    expect(fields.livename).toBe("Trial 1 then 2");
  }
});

test("pick procedures cannot borrow a button's permission to edit Notes", () => {
  const write = 'field[Notes].text = "C112"';
  const button = (body: string) => script("trustme\ncall edit", "Trigger", new Map([["edit", body]]));
  expect(() => button(write)).toThrow(/edit.*trustme.*Notes/);
  for (const line of ['root.field[pDuration].text &= "1"', "field[pAdjust].value += 1",
    "field[trkUser].value -= 1", "field[usrIndex].value = 2"])
    expect(() => button(line)).toThrow(/edit.*trustme/);
  const fields = { Notes: "" };
  button("trustme\n" + write)(fields);
  expect(fields.Notes).toBe("C112");
});

test("a procedure can return a value without leaking scratch variables or ending its caller", () => {
  const procedures = new Map([["offer", "var price as number\nvar scratch as number\nscratch = 0.5\nprice += scratch\ndone"]]);
  const call = script("var price as number\nprice = 2\ncall offer\nfield[gCost].value = price", "", procedures);
  const fields = { gCost: 0 };
  call(fields);
  expect(fields.gCost).toBe(2.5);
  expect(() => script("call offer\nfield[gCost].value = scratch", "", procedures)({}, { component: "Gear" })).toThrow(/Undeclared.*scratch/);
  expect(() => script("call unknown", "", procedures)).toThrow("call unknown");
  expect(() => script("call outer", "", new Map([["outer", "call missing"]]))).toThrow("call missing");
  expect(() => script("call outer", "", new Map([["outer", "call inner"], ["inner", "call outer"]]))).toThrow(/Recursive/);
});

// docs/simulator.md, Nested procedure calls. Hero Lab exchanges
// matching names even if they were meant to be private.
test("the simulator reproduces name leakage at a nested call", () => {
  const run = script("call outer", "", new Map([
    ["outer", "var scratch as number\nscratch = 5\ncall inner\nfield[livename].text = \"Outer \" & scratch"],
    ["inner", "var scratch as number\nscratch = 77"],
  ]));
  const fields = { livename: "" };
  run(fields);
  expect(fields.livename).toBe("Outer 77");
});

test("the simulator rejects unknown instructions even in unreachable branches", () => {
  expect(() => script("if (0 = 1) then\nperform mystery[Example]\nendif")).toThrow("Unsupported statement");
  expect(() => script("field[x].value = mystery(42)")).toThrow("Unsupported function");
  expect(() => script("if (1 = 1) then\ndone")).toThrow("Missing endif");
  expect(() => script("for i = 1 to 3\nloop")).toThrow("Expected next");
  expect(() => script("field[x].value = field[y].value")({ x: 0 })).toThrow("field[y]");
});

test("the simulator rejects nested macro arguments even in inactive branches", () => {
  for (const line of [
    "#applybonus[BonInsight,hero.child[svWill],#attrmod[aCHA]]",
    "#applypenalty[PenMorale,hero.child[Attack],1 + #attrmod[aCHA]]",
    "#situational[hero.child[svWill],signed(#BAB[]),field[name].text]",
  ]) expect(() => script("if (0 = 1) then\n" + line + "\nendif")).toThrow("Nested macro");
});

test("one script can run repeatedly with independent locals and a nested early exit", () => {
  const evaluate = script([
    "var total as number",
    "for index = 1 to 5",
    "  total += index * 2 + 1",
    "  if (index = field[stop].value) then",
    '    field[result].text = "count & total = " & total',
    "    done",
    "  endif",
    "next",
    'field[result].text = "finished"',
  ].join("\n"));
  for (const [stop,expected] of [[2,"count & total = 8"],[1,"count & total = 3"],[6,"finished"]] as const) {
    const fields: Fields = {stop, result: ""};
    evaluate(fields);
    expect(fields.result).toBe(expected);
  }
});

test("XML parsing preserves CDATA, escaped characters, repeated children and script text", () => {
  const doc = parseXml('<document><eval a="A&amp;B">a<![CDATA[ < ]]><![CDATA[b]]><before/><before/></eval></document>');
  const event = doc.one("eval");
  expect(event.text).toBe("a < b");
  expect(event.attr("a")).toBe("A&B");
  expect(event.all("before")).toHaveLength(2);
  expect(() => parseXml("<document><a/>unexpected</document>")).toThrow("mixed content");
  expect(() => parseXml("<document><a></document>")).toThrow();
});

test("only catalog comparison relaxes initializer order and script formatting", () => {
  const doc = (body: string) => parseXml("<document><thing>"+body+"</thing></document>");
  const tag = '<tag group="Helper" tag="A"/>', field = '<fieldval field="x" value="3"/>';
  const left = doc(tag+field+"<eval>~ comment\n  done</eval>");
  const right = doc(field+tag+"<eval>done</eval>");
  compareXml(left,right,"catalog",true);
  expect(() => compareXml(left,right,"import")).toThrow();
  expect(() => compareXml(left,doc(field+tag+"<eval>doneif (x)</eval>"),"catalog",true)).toThrow("statement 1");
  expect(() => compareXml(left,doc(field+tag+tag+"<eval>done</eval>"),"catalog",true)).toThrow("child count");
  const a = '<bootstrap thing="a"/>', b = '<bootstrap thing="b"/>';
  expect(() => compareXml(doc(a+b),doc(b+a),"catalog",true)).toThrow("thing differs");
});

test("the simulator rejects unknown destinations and nonstacking circumstance macros", () => {
  for (const source of [
    "hero.child[svWil].field[Bonus].value += 3", "#applybonus[BonLuck,hero.child[svWil],3]",
    "#skillbonus[skTypo] += 2", "herofield[tTypo].value = 2", "#value[xClmb] += 20", "typo = 3",
    "#applybonus[ModCirc,hero.child[svWill],3]",
  ]) expect(() => script(source)({})).toThrow(/Unknown|Undeclared|Circumstance/);
  const h = hero();
  script("var points as number\npoints = 3\nhero.child[svWill].field[Bonus].value += points")({}, { hero: h });
  expect(h.sheet.svWill).toBe(3);
});

test("a populated field cannot authorize the wrong path or hide a bad note", () => {
  const h = hero();
  h.sheet.svWill = 4;
  h.sheet.tSize = 0;
  h.abilities.xFocus = { abValue: 3 };
  for (const source of [
    "herofield[svWill].value += 2", "#value[svWill] += 3", "herofield[xFocus].value += 2",
    "hero.child[tSize].field[Bonus].value += 1",
    '#situational[hero.child[svWil],"Trial",field[name].text]',
  ]) expect(() => script(source)({ name: "Trial" }, { hero: h })).toThrow(/Unknown simulation target/);
  script("hero.child[svWill].field[Bonus].value += 5\n#value[xFocus] += 1")({}, { hero: h });
  expect(h.sheet).toEqual({ svWill: 9, tSize: 0 });
  expect(h.abilities.xFocus!.abValue).toBe(4);
});

test("a weapon field fails on an adjustment when the script runs, as in Classic", () => {
  const rule = adjustment({ id: "pTrial", name: "Trial", programs: [p.on("checks", [
    p.increase(p.numberField("wSizeMod"), 1),
  ])] });
  const xml = compile(rule);
  const apply = adjustments(xml);
  expect(() => apply(rule.id, { pIsOn: 1 })).toThrow(/wSizeMod.*InPlay/);
  expect(() => pathfinder(xml)({}, { id: rule.id, fields: { wSizeMod: 0 } })).toThrow(/wSizeMod.*InPlay/);
  const weapon: Fields = {};
  script("field[wSizeMod].value += 1")(weapon, { component: "Weapon" });
  expect(weapon.wSizeMod).toBe(1);
});

test("native fields follow the owner through parents, menus, and loops", () => {
  const h = hero(), weapon = { fields: {}, tags: [] }, skill = { fields: {}, tags: [] };
  h.weapons.push(weapon);
  const options = { hero: h, component: "Feat", parent: {}, parentComponent: "InPlay",
    components: new Map([[skill.fields, "Skill"]]), menus: { usrChosen1: skill.fields, usrChosen2: weapon.fields } };
  for (const [line, reason] of [
    ["trustme\nfield[pAdjust].value += 1", /pAdjust.*Feat/],
    ["doneif (field[pChosen].ischosen = 0)", /pChosen.*Feat/],
    ["doneif (field[gInnaSkl1].ischosen = 0)", /gInnaSkl1.*Feat/],
    ["root.field[gCost].value = 1", /gCost.*InPlay/],
    ["field[usrChosen1].chosen.field[gWeight].value += 1", /gWeight.*Skill/],
    ["field[usrChosen2].chosen.field[skItem].value = 2", /skItem.*Weapon/],
    ["foreach pick in hero from BaseWep\neachpick.field[abDuration].value += 1\nnexteach", /abDuration.*Weapon/],
  ] as const) expect(() => script(line)({}, options)).toThrow(reason);
  script("field[usrChosen2].chosen.field[wSizeMod].value += 2")({}, options);
  expect(() => script("perform field[usrChosen4].chosen.setfocus")({}, { component: "Skill" })).toThrow(/usrChosen4.*Skill/);
  expect(() => script("doneif (field[gInnaSkl4].ischosen = 0)")({}, { component: "Wondrous" })).toThrow(/gInnaSkl4/);
  expect(weapon.fields).toEqual({ wSizeMod: 2 });
  expect(skill.fields).toEqual({});
});

test("simulated writes cannot create a misspelled field on any record", () => {
  const fields = { abValue: 4 }, pick = { fields: {}, tags: [] }, h = hero();
  h.weapons.push(pick);
  const options = { hero: h, parent: {}, carrier: {}, chosen: pick, menus: { usrChosen2: {} },
    skills: { gInnaSkl1: {} }, children: { child: {} } };
  for (const path of ["", "root.", "parent.", "field[pChosen].chosen.", "field[usrChosen2].chosen.",
    "field[gInnaSkl1].chosen.", "gizmo.child[child].", "root.gizmo.child[child]."]) {
    expect(() => script(path + "field[abVaule].value += 2")(fields, options)).toThrow(/abVaule/);
  }
  expect(() => script("foreach pick in hero from BaseWep\neachpick.field[livname].text &= \"!\"\nnexteach")
    (fields, options)).toThrow(/livname/);
  expect(() => script('field[pModeTabel].arraytext[1] = "Mode"')(fields)).toThrow(/pModeTabel/);
  expect(fields).toEqual({ abValue: 4 });
});

test("tag group typos cannot create tags, hide choices or silently fail a condition", () => {
  const h = hero(), chosen = { fields: {}, tags: ["Helper.Keen"] };
  h.weapons.push(chosen);
  for (const line of [
    "perform hero.assign[Helpr.Keen]", "perform field[pChosen].chosen.delete[Helpr.?]",
    "foreach pick in hero from BaseWep\nperform eachpick.assign[Helpr.Keen]\nnexteach",
    'foreach pick in hero from BaseWep where "Helpr.Keen"\ndone\nnexteach',
    "doneif (tagis[Helpr.ShowSpec] = 0)", "doneif (hero.tagcount[Helpr.Keen] = 0)",
    "doneif (field[pChosen].chosen.tagis[Helpr.Keen] = 0)",
  ]) expect(() => script(line)({}, { hero: h, chosen })).toThrow(/Helpr/);
  expect(h.tags).toEqual([]);
  expect(chosen.tags).toEqual(["Helper.Keen"]);
});

test("tag names are checked before any branch, loop, or write runs", () => {
  const h = hero(), chosen = { fields: {}, tags: ["Helper.Keen"] };
  for (const line of [
    "perform hero.assign[Helper.Kene]", "perform field[pChosen].chosen.delete[Helper.Kene]",
    "foreach pick in hero from BaseWep\nperform eachpick.assign[wType.Slash]\nnexteach",
    'foreach pick in hero from BaseWep where "!Helper.Kene"\ndone\nnexteach',
    "doneif (tagis[Helper.ShowSpecc] = 0)", "doneif (hero.tagcount[Helper.Kene] = 0)",
    "doneif (field[pChosen].chosen.tagis[Helper.Kene] = 0)",
    "perform assign[CalcAttr.aSTT]", "perform delete[SpecialTab.GRRign]",
    "if (0 = 1) then\nperform hero.assign[Helper.Kene]\nendif",
  ]) {
    const run = () => script("perform hero.assign[Helper.Keen]\n" + line)({}, { hero: h, chosen });
    expect(run, line).toThrow(/Unknown simulation tag/);
    expect(h.tags).toEqual([]);
    expect(chosen.tags).toEqual(["Helper.Keen"]);
  }
  script('field[livename].text = "tagis[Helper.Kene]"\nperform hero.assign[Helper.Keen]')({}, { hero: h });
  expect(h.tags).toEqual(["Helper.Keen"]);
  script("perform hero.delete[Helper.?]")({}, { hero: h });
  expect(h.tags).toEqual([]);
});

test("tag checks also cover called procedures, validation and conditional grants", () => {
  const procedures = new Map([["mark", "perform hero.assign[Helper.Kene]"]]);
  expect(() => script("if (0 = 1) then\ncall mark\nendif", "", procedures)({})).toThrow("Helper.Kene");
  expect(() => valid("validif (hero.tagis[Helper.Kene] = 0)", {})).toThrow("Helper.Kene");
  expect(() => granted("hero#Custom.Wlof", [], ["Custom.Wolf"])).toThrow("Custom.Wlof");
  expect(granted("hero#Custom.Wolf", [], ["Custom.Wolf"])).toBe(false);
  expect(granted("hero#Custom.Wolf", ["Custom.Wolf"], ["Custom.Wolf"])).toBe(true);
});

test("the same script checks exact tag declarations independently on each character", () => {
  const trial = adjustment({ id: "pTest", name: "Trial", programs: [p.on("checks", [
    p.assignTag(p.hero, "Campaign", "Trained"),
  ])] });
  const run = pathfinder(compile(trial)), entry = { id: trial.id };
  expect(run({ knownTags: ["Campaign.Trained"] }, entry).hero.tags).toEqual(["Campaign.Trained"]);
  expect(() => run({ knownTags: ["Campaign.Train"] }, entry)).toThrow("Campaign.Trained");
});

test("a fixture can supply an extra field and a specific tag to a compiled rule", () => {
  const rule = adjustment({ id: "pTrial", name: "Trial", programs: [p.on("checks", [
    p.increase(p.numberField("usrCount"), 2), p.assignTag(p.hero, "Campaign", "Trained"),
  ])] });
  const apply = adjustments(compile(rule));
  expect(() => apply(rule.id, { pIsOn: 1 }, { knownTags: ["Campaign.Trained"] })).toThrow("usrCount");
  expect(() => apply(rule.id, { pIsOn: 1, usrCount: 3 })).toThrow("Campaign");
  const h = hero(), fields = { pIsOn: 1, usrCount: 3 };
  expect(() => apply(rule.id, fields, { hero: h, knownTags: ["Campaign.Train"] })).toThrow("Campaign.Trained");
  apply(rule.id, fields, { hero: h, knownTags: ["Campaign.Trained"] });
  expect(fields.usrCount).toBe(5);
  expect(h.tags).toEqual(["Campaign.Trained"]);
});

test("a creature can have four distinct movement speeds", () => {
  const h = hero();
  script("#value[xClimb] += 20\n#value[xSwim] += 10\n#value[xFly] += 50\n#value[xBurrow] += 5")({}, { hero: h });
  expect(h.sheet).toEqual({ xClimb: 20, xSwim: 10, xFly: 50, xBurrow: 5 });
});

test("a replacement feat answers both IDs but contributes its own effects once", () => {
  const replacement = feat({ id: "fNewPower", name: "New Power", replaces: feats.powerAttack,
    effects: [add(checks.fortitude, 8)] });
  const observer = feat({ id: "fObserver", name: "Observer", effects: [
    when(hasFeat(feats.powerAttack), add(checks.will, 2)),
    when(hasFeat(replacement), add(checks.reflex, 4)),
  ] });
  const run = pathfinder(compile(catalog({ name: "Trial", records: [observer, replacement] })));
  const check = { id: observer.identity.id };
  expect(run({}, check).totals).toMatchObject({ svFort: 0, svRef: 0, svWill: 0 });
  expect(run({}, check, { id: replacement.identity.id }).totals).toMatchObject({ svFort: 8, svRef: 4, svWill: 2 });
});

test("a parent and its activation see the same hero feats independent of local tags", () => {
  const trial = adjustment({ id: "pCheck", name: "Check",
    effects: [when(hasRecord(feats.rapidShot), add(checks.will, 2))],
    grants: [activation({ id: "aCheck", name: "Call", effects: [when(hasFeat(feats.rapidShot), add(checks.will, 3))] })] });
  const record = feat({ id: feats.rapidShot.id, name: "Test shot" });
  const simulate = pathfinder(compile([trial, catalog({ name: "Test", records: [record] })]));
  const parent = { id: trial.id, tags: [record.identity.id] };
  const child = { id: "aCheck", parent: parent.id, fields: { abilActive: 1 } };
  expect(simulate({}, parent, child).totals.svWill).toBe(0);
  expect(simulate({}, parent, child, { id: record.identity.id }).totals.svWill).toBe(5);
});

// Classic's one-row trial in docs/simulator.md. A row number is display text.
test("single and repeated rows show their ordinal, state, amount and save", () => {
  expect(() => script('field[livename].text = "#" & 1')).toThrow(/undeclared variable/);
  for (const count of [1, 2]) {
    const rule = spellAdjustment({ id: "pTrial", source: { name: "Watch" }, endWhen: "manual",
      onAdd: Array.from({ length: count }, () => ({ target: checks.will, effect: morale(2).consumable() })) });
    const tracker = rows(parseXml(compile(rule)).all("thing"));
    const hero = tracker.fresh();
    tracker.run(hero);
    expect(hero.slice(1).map(f => f.livename)).toEqual(["#1 READY +2 morale Will", "#2 READY +2 morale Will"].slice(0,count));
    const row = hero[count]!;
    row.pIsOn = 1;
    tracker.run(hero);
    expect(row.livename).toBe("#"+count+" ACTIVE +2 morale Will");
    row.pIsOn = 0;
    tracker.run(hero);
    hero[0]!.pAdjust = 1;
    tracker.run(hero);
    expect(row.livename).toBe("#"+count+" USED +2 morale Will");
    expect(hero[0]!.livename).toBe("Watch - "+(count-1)+" left - History");
    expect(String(hero[0]!.abText).trim()).toBe("Used: #"+count+" Will +2 morale");
  }
});

test("text joins handle numeric constants and simplified calculations", () => {
  const rule = adjustment({ id: "pWatch", name: "Watch", programs: [
    p.on("display", [p.set(p.state.name, p.format("Watch ", p.sum(1,0), " of ", 3, " at ", -2))]),
  ] });
  const hero: Fields = { pIsOn: 1 };
  script(parseXml(compile(rule)).one("thing").one("eval").text)(hero);
  expect(hero.livename).toBe("Watch 1 of 3 at -2");
});
