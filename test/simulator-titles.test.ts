import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { adjustment, annotate, catalog, choose, components, feat, gizmo, hero, inGizmo, pickOf, record, signed,
  skillBonus, skills, title, totalOf, wondrousItem } from "type20/pf1";
import { buildCatalog } from "type20/simulator/build";
import { createSimulator, type Character } from "type20/simulator";
import { dataFile } from "../src/compiler/document";
import { compileProcedure } from "../src/compiler/program";

// docs/simulator.md, imported totals and display fields. The Core skill
// table gives untrained Stealth +4 from Dexterity 18.
const character: Character = { scores: { aDEX: 18 }, skills: { skStealth: { base: 0, ability: "aDEX" } },
  weapons: { blade: { attack: 0, damage: 0, attackAbility: null, damageAbility: null } } };
const total = p.numberField("skTotal",p.child("skStealth"));
const live = p.textField("livename");
const store = p.set(p.state.text(),p.format("",total));
const show = p.set(live,p.state.text());
const get = p.procedure("ptGet",{ outText: "string" },({ outText }) => [p.set(outText,p.format("",total))]);
const load = p.set(get.parameters.outText,"");
const display = (id: string, ...programs: p.Program[]) => adjustment({ id, name: id, effects: [], programs });
const imported = (value: number) => ({ skStealth: { value, includes: [] } });

// docs/simulator.md, imported totals. Only one instance reads the
// unreliable check. A different rule copies its annotation.
test("withholding stays local to a rule instance and follows copied text", () => {
  const choice = p.selection("pChosen").chosen;
  const input = [choose(hero.weapons)];
  const api = createSimulator(buildCatalog("instances",[
    adjustment({ id: "pWrite", name: "Writer", inputs: input, effects: [], programs: [
      p.on("display",[p.set(live,"Fixed"),p.when(p.atLeast(p.numberField("pAdjust"),1),[
        p.append(p.textField("livename",choice),p.format("",total)),
      ])]),
    ] }),
    adjustment({ id: "pRead", name: "Reader", inputs: input, effects: [], programs: [
      p.on("display",[p.set(live,p.displayName(choice))]),
    ] }),
  ]));
  const result = api.evaluate({ character, imported: imported(7), entries: [
    { id: "pWrite", instance: "writer", menus: ["blade"], fields: { pAdjust: 1 } },
    { id: "pWrite", instance: "plain", menus: ["blade"], fields: { pAdjust: 0 } },
    { id: "pRead", menus: ["blade"] },
  ] });
  expect(result.blocked).toEqual([]);
  expect(result.entries.writer!.livename).toBeUndefined();
  expect(result.entries.plain!.livename).toBe("Fixed");
  expect(result.entries.pRead!.livename).toBeUndefined();
  expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort()).toEqual(["pRead","writer"]);
});

test("title dependencies follow exits, procedure results and fields shared between evaluations", () => {
  const api = createSimulator(buildCatalog("display",[
    dataFile("Procedures",[compileProcedure(get.definition)]),
    display("pExit",p.on("display",[p.when(p.atLeast(total,5),[p.stop]),p.set(live,"Low")])),
    display("pOwn",p.on("display",[store,show])),
    display("pLater",p.on("display",[store]),p.on("display",[show])),
    display("pCall",p.on("display",[get.bind,load,get.invoke(),p.set(live,get.parameters.outText)])),
  ]));
  const ids = ["pExit","pOwn","pLater","pCall"];
  const entries = ids.map(id => ({ id }));
  for (const value of [4,7,4]) {
    const result = api.evaluate({ character, entries, imported: imported(value) });
    for (const id of ids) {
      expect(result.entries[id]!.livename).toBe(value === 7 ? undefined : id === "pExit" ? "Low" : "4");
      const warnings = result.diagnostics.filter(d => d.id === id && d.field === "livename");
      expect(warnings).toHaveLength(value === 7 ? 1 : 0);
      if (value === 7) expect(warnings[0]!.message).toContain("skStealth");
    }
  }
});

test("a later check hides every title the rule can write, with no warning for nonwriters", () => {
  const exit = p.stopIf(p.lt(total,3));
  const note = p.append(p.textField("livename",p.selection("pChosen").chosen),"!");
  const weapon = (id: string, ...body: p.Effect[]) => adjustment({ id, name: id, effects: [],
    inputs: [choose(hero.weapons)], programs: [p.on("display",body)] });
  const api = createSimulator(buildCatalog("exit",[
    weapon("pFirst",p.set(live,"Fixed"),exit,note),
    weapon("pNote",exit,note),
    display("pCustom",p.on("display",[exit,p.set(p.state.text(),"!")]))
  ]));
  const result = api.evaluate({ character, imported: imported(7), entries: [
    { id: "pFirst", menus: ["blade"] }, { id: "pNote", menus: ["blade"] }, { id: "pCustom" },
  ] });
  expect(result.blocked).toEqual([]);
  expect(result.entries.pFirst!.livename).toBeUndefined();
  expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.id)).toEqual(["pFirst"]);
});

test("an annotation belongs to the active feat that displays it", () => {
  const target = pickOf(record(components.feats,"fTarget"));
  const api = createSimulator(buildCatalog("cross",catalog({ name: "Feats", records: [
    feat({ id: "fTarget", name: "Target" }),
  ] }),adjustment({ id: "pWriter", name: "Writer", effects: [
    title("Plain"), annotate(target,signed(totalOf(skillBonus(pickOf(skills.stealth))))),
  ] })));
  const entries = [{ id: "fTarget", instance: "target" },{ id: "pWriter" }];
  for (const value of [4,7]) {
    const result = api.evaluate({ character, entries, imported: imported(value) });
    expect(result.entries.pWriter!.livename).toBe(value === 4 ? "Plain" : undefined);
    expect(result.entries.target!.livename).toBe(value === 4 ? "+4" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["pWriter","target"]);
  }
});

// A BaseEquip loop can visit several active instances of one definition.
test("each equipment annotation reports its own instance", () => {
  const item = wondrousItem({ id: "ioPair", name: "Pair", slot: "neck", cost: 1, effects: [] });
  const annotateEach = p.forEachPick("BaseEquip",[
    p.append(p.textField("livename",p.each),p.format("",total)),
  ], p.tagged("thingid","ioPair"));
  const conditional = p.when(p.atLeast(total,5),[p.forEachPick("BaseEquip",[
    p.append(p.textField("livename",p.each),"Ready"),
  ], p.tagged("thingid","ioPair"))]);
  const api = createSimulator(buildCatalog("loop",catalog({ name: "Gear", records: [item] }),
    display("pLoop",p.on("display",[p.set(live,"Fixed"),annotateEach])),
    display("pGuard",p.on("display",[p.set(live,"Fixed"),conditional]))));
  for (const id of ["pLoop","pGuard"]) for (const value of [4,7]) {
    const entries = [{ id: "ioPair", instance: "left" },{ id: "ioPair", instance: "right" },{ id }];
    const result = api.evaluate({ character: { ...character, knownTags: ["thingid.ioPair"] }, entries, imported: imported(value) });
    expect(result.entries[id]!.livename).toBe(value === 4 ? "Fixed" : undefined);
    for (const instance of ["left","right"])
      expect(result.entries[instance]!.livename).toBe(value === 4 && id === "pLoop" ? "4" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["left",id,"right"]);
  }
});

// docs/simulator.md, isolated evaluations. The only assignment to Mark is
// inside the high-Stealth branch and must be local to that evaluation.
test("evaluating a rule never changes the package's child tags", () => {
  const slots = gizmo("Slots",record(components.adjustments,"pChild"));
  const pack = buildCatalog("isolation",[
    display("pChild",p.on("display",[p.set(p.state.text(),"child")])),
    adjustment({ id: "pOwner", name: "Owner", effects: [], gizmo: slots, programs: [p.on("display",[
      p.set(p.state.text(),"clean"),
      p.forEachPick(inGizmo(slots,components.adjustments),[
        p.when(p.eq(p.tagValue(p.each,"Custom","Mark"),1),[p.set(p.state.text(),"seen")]),
        p.when(p.atLeast(total,5),[p.assignTag(p.each,"Custom","Mark")]),
      ]),
    ])] }),
    display("pLabel",p.on("display",[p.forEachPick("BaseWep",[
      p.concentrate(p.each),p.append(p.textField("livename",p.focus),p.format("",total)),
    ])])),
  ]);
  const original = structuredClone(pack), api = createSimulator(pack);
  for (const [base,value] of [[0,4],[0,7],[0,4],[3,7],[0,4]] as const) {
    const result = api.evaluate({ character: { ...character, knownTags: ["Custom.Mark"],
      skills: { skStealth: { base, ability: "aDEX" } } },
      entries: [{ id: "pOwner" },{ id: "pLabel" }], ...(base === 0 && value === 7 && { imported: imported(value) }) });
    expect(result.blocked).toEqual([]);
    expect(result.entries.pOwner!.abText).toBe("clean");
    expect(pack).toEqual(original);
  }
});

// docs/simulator.md, focused titles. Both the choice of recipient and
// the text depend on checks. A separate Swim read supplies neither.
test("withhold every possible focus target and report only checks read by that rule", () => {
  const item = (id: string) => wondrousItem({ id, name: id, slot: "neck", cost: 1, effects: [] });
  const select = (id: string) => p.forEachPick("BaseEquip",[p.concentrate(p.each)],p.tagged("thingid",id));
  const other = select("ioOther"), pair = select("ioPair"), ready = p.atLeast(total,5);
  const focus = p.textField("livename",p.focus), change = p.when(ready,[pair]);
  const save = p.numberField("svTotal",p.child("svRef")), mark = p.append(focus,"Ready");
  const read = (id: string) => p.set(p.state.text(),p.format("",p.numberField("skTotal",p.child(id))));
  const api = createSimulator(buildCatalog("selection",catalog({ name: "Gear", records: [item("ioPair"),item("ioOther")] }),[
    display("pChange",p.on("display",[other,change,mark])),
    display("pCopy",p.on("display",[other,change,p.set(live,focus)])),
    display("pBoth",p.on("display",[other,change,p.append(focus,p.format("",save))])),
    display("pEither",p.on("display",[other,change,p.when(p.atLeast(save,5),[pair]),mark])),
    display("pRead",p.on("display",[read("skSwim")])),
    display("pMissing",p.on("display",[p.when(ready,[read("skFly")])])),
  ]));
  const gear = [{ id: "ioOther", fields: { livename: "Other" } },{ id: "ioPair", fields: { livename: "Pair" } }];
  const supplied = { ...character, saves: { svRef: 0 }, knownTags: ["thingid.ioPair","thingid.ioOther"],
    skills: { ...character.skills, skSwim: { base: 4 } } };
  for (const id of ["pChange","pCopy"]) for (const missing of [true,false]) {
    const result = api.evaluate({ character: missing ? { ...supplied, scores: {} } : supplied,
      entries: [...gear,{ id }], ...(!missing && { imported: { skStealth: { value: 7, includes: ["gone"] } } }) });
    const affected = id === "pChange" ? ["ioOther","ioPair"] : ["pCopy"];
    expect(result.blocked).toEqual([]);
    expect(result.totals.skStealth!.status).toBe("unresolved");
    expect(result.diagnostics.filter(d => d.field === "livename" && d.message.includes("skStealth"))
      .map(d => d.instance).sort()).toEqual(affected);
    for (const key of affected) expect(result.entries[key]!.livename).toBeUndefined();
  }
  for (const id of ["pBoth","pEither","pChange"]) {
    const result = api.evaluate({ character: supplied, entries: [...gear,{ id },{ id: "pRead" },
      ...(id === "pChange" ? [{ id: "pMissing" }] : [])],
      imported: { ...imported(7), svRef: { value: 8, includes: [] }, skSwim: { value: 6, includes: [] } } });
    expect(result.blocked).toEqual([]);
    for (const item of gear) {
      const warnings = result.diagnostics.filter(d => d.field === "livename" && d.instance === item.id);
      const causes = id === "pChange" ? ["skStealth"] : ["skStealth","svRef"];
      expect(warnings).toHaveLength(causes.length);
      for (const field of causes) expect(warnings.some(d => d.message.includes(field))).toBe(true);
      expect(result.entries[item.id]!.livename).toBeUndefined();
    }
  }
});

// docs/simulator.md, imported totals and display fields. Reading a title
// through a different reference to the same pick still copies its check.
test("menu display names and focused picks carry checks back to the reader", () => {
  const item = wondrousItem({ id: "ioPair", name: "Pair", slot: "neck", cost: 1, effects: [] });
  const chosen = p.selection("pChosen").chosen, s = p.local("s","string");
  const api = createSimulator(buildCatalog("references",catalog({ name: "Gear", records: [item] }),[
    adjustment({ id: "pMenu", name: "Menu", inputs: [choose(hero.weapons)], effects: [], programs: [
      p.on("display",[p.append(p.textField("livename",chosen),p.format("",total)),p.set(live,p.displayName(chosen))]),
    ] }),
    display("pFocus",p.on("display",[p.declare(s),p.forEachPick("BaseEquip",[
      p.append(p.textField("livename",p.each),p.format("",total)),p.concentrate(p.each),
      p.set(s,p.textField("livename",p.focus)),
    ],p.tagged("thingid","ioPair")),p.set(live,s)])),
  ]));
  for (const value of [4,7]) {
    const result = api.evaluate({ character: { ...character, knownTags: ["thingid.ioPair"] },
      imported: imported(value), entries: [{ id: "ioPair" },{ id: "pFocus" },{ id: "pMenu", menus: ["blade"] }] });
    expect(result.blocked).toEqual([]);
    const ids = ["ioPair","pFocus","pMenu"];
    // The supplied weapon's initial display name is its instance ID.
    for (const id of ids) expect(result.entries[id]!.livename).toBe(value === 4 ? id === "pMenu" ? "blade4" : "4" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ids);
  }
});

// docs/simulator.md, annotations belong to their recipients. Neither a
// loop variable nor a procedure name identifies a particular piece of gear.
// See docs/simulator-calibration.md, Repeated procedure calls on different items.
test("the rule covers disjoint loops and repeated procedure calls, even for fixed text", () => {
  const item = (id: string) => wondrousItem({ id, name: id, slot: "neck", cost: 1, effects: [] });
  const pair = p.tagged("thingid","ioPair"), other = p.tagged("thingid","ioOther");
  const each = p.textField("livename",p.each), s = p.local("s","string");
  const on = (...effects: p.Effect[]) => p.on("display",effects);
  const left = p.forEachPick("BaseEquip",[p.append(each,p.format("",total))],pair);
  const right = (...body: p.Effect[]) => p.forEachPick("BaseEquip",body,other);
  const note = p.procedure("ptNote",{ msg: "string" },({ msg }) => [p.append(p.textField("livename",p.focus),msg)]);
  const first = p.forEachPick("BaseEquip",[
    p.concentrate(p.each),p.set(note.parameters.msg,p.format("",total)),note.invoke(),
  ],pair);
  const second = right(p.concentrate(p.each),p.set(note.parameters.msg,"Fixed"),note.invoke());
  const fixed = p.set(each,"Fixed"), suffix = p.set(each,p.format(each,"!"));
  const api = createSimulator(buildCatalog("separate",[
    dataFile("Procedures",[compileProcedure(note.definition)]),
    catalog({ name: "Gear", records: [item("ioPair"),item("ioOther")] }),
    display("pFixed",on(left,right(fixed,suffix))),
    display("pLocal",on(p.declare(s),left,right(fixed,p.set(s,each),p.append(each,s)))),
    display("pThird",on(left,right(p.append(each,"Fixed")),right(suffix))),
    display("pCalls",on(note.bind,first,second)),
    display("pGuard",on(note.bind,p.when(p.atLeast(total,5),[first]),second)),
    display("pReverse",on(note.bind,second,p.when(p.atLeast(total,5),[first]))),
  ]));
  const labels = { pFixed: "Fixed!", pLocal: "FixedFixed", pThird: "Fixed!", pCalls: "Fixed", pGuard: "Fixed", pReverse: "Fixed" };
  for (const [id,label] of Object.entries(labels)) for (const value of [4,7]) {
    const result = api.evaluate({ character: { ...character, knownTags: ["thingid.ioPair","thingid.ioOther"] },
      imported: imported(value), entries: [{ id: "ioPair", instance: "left" },{ id: "ioPair", instance: "right" },
        { id: "ioOther", instance: "other" },{ id }] });
    expect(result.blocked).toEqual([]);
    expect(result.entries.other!.livename).toBe(value === 4 ? label : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["left","other","right"]);
  }
});

// docs/simulator.md, imported totals and display fields. Only a skipped
// first branch can lead to the second test, so the original value matters.
test("elseif reads the check from before the skipped assignment", () => {
  const n = p.local("n"), off = p.absent(p.numberField("pIsOn"));
  const chooseLabel = (value: p.Field<number>) => p.cases([
    [off,[p.set(value,0)]], [p.atLeast(value,5),[p.set(live,"High")]],
  ],[p.set(live,"Low")]);
  const proc = p.procedure("ptPick",{ num: "number" },({ num }) => [chooseLabel(num)]);
  const api = createSimulator(buildCatalog("branches",[
    dataFile("Procedures",[compileProcedure(proc.definition)]),
    display("pInline",p.on("display",[p.declare(n),p.set(n,total),chooseLabel(n)])),
    display("pProc",p.on("display",[proc.bind,p.set(proc.parameters.num,total),proc.invoke()])),
    display("pSkip",p.on("display",[p.declare(n),p.set(n,total),
      p.cases([[off,[p.set(n,0)]],[p.atLeast(n,5),[p.set(live,"High")]]])])),
  ]));
  const ids = ["pInline","pProc","pSkip"];
  for (const value of [4,7]) {
    const result = api.evaluate({ character, entries: ids.map(id => ({ id })), imported: imported(value) });
    expect(result.blocked).toEqual([]);
    for (const id of ids)
      expect(result.entries[id]!.livename).toBe(value === 4 && id !== "pSkip" ? "Low" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ids);
  }
});
