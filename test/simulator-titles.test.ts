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

test("a later exit cannot hide an earlier title or warn about a nonexistent one", () => {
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
  expect(result.entries.pFirst!.livename).toBe("Fixed");
  expect(result.diagnostics.filter(d => d.field === "livename")).toEqual([]);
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
    expect(result.entries.pWriter!.livename).toBe("Plain");
    expect(result.entries.target!.livename).toBe(value === 4 ? "+4" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance))
      .toEqual(value === 4 ? [] : ["target"]);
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
    expect(result.entries[id]!.livename).toBe("Fixed");
    for (const instance of ["left","right"])
      expect(result.entries[instance]!.livename).toBe(value === 4 && id === "pLoop" ? "4" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["left","right"]);
  }
});

// A previous iteration can supply text or decide whether another pass
// occurs. A skipped assignment cannot replace a value from an earlier step.
test("loop-carried reads and skipped assignments preserve title dependencies", () => {
  const i = p.local("i"), n = p.local("n"), label = p.local("label","string");
  const value = p.format("",total), enabled = p.present(p.numberField("pIsOn"));
  const fixed = p.procedure("ptFix",{ outText: "string" },({ outText }) => [p.set(outText,"Fixed")]);
  const early = p.procedure("ptEarly",{ outText: "string" },({ outText }) => [
    p.set(outText,value),p.stopIf(enabled),p.set(outText,"Fixed"),
  ]);
  const on = (...effects: p.Effect[]) => p.on("display",effects);
  const api = createSimulator(buildCatalog("loops",[
    dataFile("Procedures",[compileProcedure(fixed.definition),compileProcedure(early.definition)]),
    display("pStop",on(p.declare(i),p.range(i,1,3,[p.append(live,"*"),p.stopIf(p.lt(total,5))]))),
    display("pLocal",on(p.declare(i),p.declare(label),p.range(i,1,2,[p.append(live,label),p.set(label,value)]))),
    display("pFlag",on(p.declare(n),p.set(n,0),p.repeatWhile(p.lt(n,3),[
      p.append(live,"*"),p.increase(n,1),p.when(p.lt(total,5),[p.exitLoop]),
    ]))),
    display("pSkip",on(fixed.bind,p.set(fixed.parameters.outText,value),
      p.when(p.absent(p.numberField("pIsOn")),[fixed.invoke()]),p.set(live,fixed.parameters.outText))),
    display("pEarly",on(early.bind,p.set(early.parameters.outText,""),early.invoke(),p.set(live,early.parameters.outText))),
    display("pAcross",on(store),on(p.stopIf(enabled),p.set(p.state.text(),"Fixed")),on(show)),
  ]));
  const expected = { pStop: "*", pLocal: "4", pFlag: "*", pSkip: "4", pEarly: "4", pAcross: "4" };
  const ids = Object.keys(expected).sort();
  for (const number of [4,7]) {
    const result = api.evaluate({ character, entries: ids.map(id => ({ id })), imported: imported(number) });
    expect(result.blocked).toEqual([]);
    for (const [id, text] of Object.entries(expected))
      expect(result.entries[id]!.livename).toBe(number === 4 ? text : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(number === 4 ? [] : ids);
  }
});

// docs/simulator.md, annotations belong to their recipients. The current
// pick at the read can differ from either recipient at the writes.
test("a shared check reaches both recipients after changing loops or focus", () => {
  const item = wondrousItem({ id: "ioPair", name: "Pair", slot: "neck", cost: 1, effects: [] });
  const pair = p.tagged("thingid","ioPair"), each = p.textField("livename",p.each);
  const n = p.local("n"), s = p.local("s","string");
  const api = createSimulator(buildCatalog("targets",catalog({ name: "Gear", records: [item] }),[
    display("pSum",p.on("display",[p.declare(n),p.set(n,0),
      p.forEachPick("BaseSkill",[p.increase(n,p.numberField("skTotal",p.each))],p.tagged("Helper","SkCatKnow")),
      p.forEachPick("BaseEquip",[p.append(each,p.format("",n))],pair)])),
    display("pOnce",p.on("display",[p.declare(s),p.declare(n),p.set(n,0),
      p.forEachPick("BaseEquip",[p.when(p.eq(n,0),[p.set(s,p.format("",total))]),p.increase(n,1),p.append(each,s)],pair)])),
    display("pFocus",p.on("display",[p.declare(s),p.set(s,p.format("",total)),
      p.forEachPick("BaseEquip",[p.concentrate(p.each),p.append(p.textField("livename",p.focus),s)],pair)])),
  ]));
  const supplied = { ...character, knownTags: ["thingid.ioPair"],
    skills: { ...character.skills, skKnowArca: { base: 4, knowledge: true } } };
  for (const id of ["pSum","pOnce","pFocus"]) for (const value of [4,7]) {
    const entries = [{ id: "ioPair", instance: "left" },{ id: "ioPair", instance: "right" },{ id }];
    const result = api.evaluate({ character: supplied, entries,
      imported: { ...imported(value), skKnowArca: { value, includes: [] } } });
    expect(result.blocked).toEqual([]);
    for (const instance of ["left","right"])
      expect(result.entries[instance]!.livename).toBe(value === 4 ? "4" : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["left","right"]);
  }
});

// docs/simulator.md, a false guard can suppress a title. Observe it on
// the affected iteration even if another instance received a write.
test("conditional annotations keep earlier, outer and excluded picks distinct", () => {
  const item = (id: string) => wondrousItem({ id, name: id, slot: "neck", cost: 1, effects: [] });
  const pair = p.tagged("thingid","ioPair"), other = p.tagged("thingid","ioOther");
  const each = p.textField("livename",p.each), focus = p.textField("livename",p.focus);
  const n = p.local("n"), k = p.local("k");
  const ready = p.atLeast(total,5);
  const on = (...effects: p.Effect[]) => p.on("display",effects);
  const rules = {
    pPartial: on(p.declare(n),p.declare(k),p.set(n,0),p.forEachPick("BaseEquip",[
      p.increase(n,1),p.set(k,0),p.when(p.eq(n,1),[p.set(k,1)]),p.when(ready,[p.set(k,1)]),
      p.when(p.eq(k,1),[p.append(each,"*")]),
    ],pair)),
    pExit: on(p.forEachPick("BaseEquip",[p.append(each,"*"),p.stopIf(p.lt(total,5))],pair)),
    pEquip: on(p.forEachPick("BaseEquip",[p.when(p.present(p.numberField("gIsEquip",p.each)),[
      p.when(ready,[p.append(each,"Ready")]),
    ])],pair)),
    pTwo: on(p.forEachPick("BaseEquip",[p.append(each,p.format("",total))],pair),
      p.forEachPick("BaseEquip",[p.append(each,"Fixed")],other)),
    pInner: on(p.forEachPick("BaseEquip",[p.concentrate(p.each),p.forEachPick("BaseSkill",[
      p.when(p.atLeast(p.numberField("skTotal",p.each),5),[p.append(focus,"Ready")]),
    ],p.tagged("Helper","SkCatKnow"))],pair)),
    pNested: on(p.when(ready,[p.forEachPick("BaseEquip",[p.concentrate(p.each),p.forEachPick("BaseSkill",[
      p.append(focus,"Ready"),
    ],p.tagged("Helper","SkCatKnow"))],pair)])),
    pCurrent: on(p.forEachPick("BaseEquip",[p.concentrate(p.each)],other),
      p.forEachPick("BaseEquip",[p.when(ready,[p.concentrate(p.each),p.append(focus,"Ready")])],pair)),
    pLate: on(p.declare(n),p.set(n,total),p.forEachPick("BaseEquip",[p.concentrate(p.each)],pair),
      p.when(p.atLeast(n,5),[p.append(focus,"Ready")])),
  };
  const api = createSimulator(buildCatalog("guards",catalog({ name: "Gear", records: [item("ioPair"),item("ioOther")] }),
    Object.entries(rules).map(([id,program]) => display(id,program))));
  const supplied = { ...character, knownTags: ["thingid.ioPair","thingid.ioOther"],
    skills: { ...character.skills, skKnowArca: { base: 4, knowledge: true } } };
  for (const id of Object.keys(rules)) for (const value of [4,7]) {
    const result = api.evaluate({ character: supplied, entries: [
      { id: "ioPair", instance: "left", fields: { gIsEquip: 1 } },
      { id: "ioPair", instance: "right", fields: { livename: "Named" } },
      { id: "ioOther", instance: "other" },{ id },
    ], imported: { ...imported(value), skKnowArca: { value, includes: [] } } });
    expect(result.blocked).toEqual([]);
    const affected = id === "pEquip" ? ["left"] : id === "pLate" ? ["right"] : ["left","right"];
    const warnings = result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort();
    expect(warnings).toEqual(value === 4 ? [] : affected);
    if (value === 7) for (const instance of affected) expect(result.entries[instance]!.livename).toBeUndefined();
    if (id === "pEquip") expect(result.entries.right!.livename).toBe("Named");
    if (id === "pTwo") expect(result.entries.other!.livename).toBe("Fixed");
  }
});

// docs/simulator.md, imported totals and display fields.
// A title read back after an append or optional replacement can still
// contain the original check. Only the actual readers inherit that value.
test("copying a title preserves earlier checks through appends and conditional edits", () => {
  const pair = p.tagged("thingid","ioPair");
  const item = wondrousItem({ id: "ioPair", name: "Pair", slot: "neck", cost: 1, effects: [] });
  const copy = p.forEachPick("BaseEquip",[p.append(p.textField("livename",p.each),live)],pair);
  const rule = (id: string, edit: p.Effect) =>
    display(id,p.on("display",[p.set(live,p.format("",total)),edit,copy]));
  const api = createSimulator(buildCatalog("copies",catalog({ name: "Gear", records: [item] }),[
    rule("pAppend",p.append(live,"!")),
    rule("pEdit",p.when(p.absent(p.numberField("pIsOn")),[p.set(live,"Fixed")])),
  ]));
  for (const id of ["pAppend","pEdit"]) for (const value of [4,7]) {
    const result = api.evaluate({ character: { ...character, knownTags: ["thingid.ioPair"] },
      imported: imported(value), entries: [{ id: "ioPair", instance: "left" },
        { id: "ioPair", instance: "right", fields: { livename: "Named" } },{ id, instance: "writer" }] });
    const text = id === "pAppend" ? "4!" : "4";
    expect(result.entries.left!.livename).toBe(value === 4 ? text : undefined);
    expect(result.entries.right!.livename).toBe(value === 4 ? "Named" + text : undefined);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["left","right","writer"]);
  }
});

// docs/simulator.md, focus changes and imported checks. A loop leaves
// the last selected item in focus. Skipping the loop retains the old one.
test("focus survives branch and loop boundaries without blaming unrelated gear", () => {
  const item = (id: string) => wondrousItem({ id, name: id, slot: "neck", cost: 1, effects: [] });
  const group = (id: string, ...body: p.Effect[]) => p.forEachPick("BaseEquip",body,p.tagged("thingid",id));
  const ready = p.atLeast(total,5), worn = p.present(p.numberField("gIsEquip",p.each));
  const select = p.concentrate(p.each), mark = p.append(p.textField("livename",p.focus),"Ready");
  const previous = group("ioOther",select), last = group("ioPair",select);
  const scenarios: [string, string[], p.Effect[]][] = [
    ["pBoth",["left","right"],[p.when(ready,[group("ioPair",p.cases([[worn,[select]]],[select]),mark)])]],
    ["pWorn",["left"],[p.when(ready,[group("ioPair",p.when(worn,[select]),mark)])]],
    ["pNested",["right"],[group("ioOther",p.when(ready,[select,last,mark]))]],
    ["pLast",["right"],[p.when(ready,[last,mark])]],
    ["pPrior",["right"],[previous,p.when(ready,[last,mark])]],
    ["pChange",["other","right"],[previous,p.when(ready,[last]),mark]],
  ];
  const climb = p.numberField("skTotal",p.child("skClimb"));
  const api = createSimulator(buildCatalog("joins",catalog({ name: "Gear", records: [item("ioPair"),item("ioOther")] }),
    scenarios.map(([id,,body]) => display(id,p.on("display",body))),
    display("pClimb",p.on("display",[p.set(p.state.text(),p.format("",climb))]))));
  for (const [id,affected] of scenarios) for (const value of [4,7,4]) {
    const result = api.evaluate({ character: { ...character, knownTags: ["thingid.ioPair","thingid.ioOther"],
      skills: { ...character.skills, skClimb: { base: 2 } } },
      entries: [{ id: "ioPair", instance: "left", fields: { gIsEquip: 1 } },{ id: "ioPair", instance: "right" },
        { id: "ioOther", instance: "other", fields: { livename: "Fixed" } },{ id },{ id: "pClimb" }],
      imported: { ...imported(value), skClimb: { value: 10, includes: [] } } });
    expect(result.blocked).toEqual([]);
    expect(result.entries.pClimb!.abText).toBe("2");
    const warnings = result.diagnostics.filter(d => d.field === "livename");
    for (const warning of warnings) expect(warning.message).toContain("skStealth");
    expect(warnings.map(d => d.instance).sort()).toEqual(value === 4 ? [] : affected);
    if (value === 7) for (const instance of affected) expect(result.entries[instance]!.livename).toBeUndefined();
    if (id !== "pChange") expect(result.entries.other!.livename).toBe("Fixed");
    else if (value === 4) expect(result.entries.other!.livename).toBe("FixedReady");
  }
});

// docs/simulator.md, title diagnostics. Missing inputs on an alternate
// path cannot revoke contributions that the original script supplied.
test("a missing check on a newly reached path leaves native state intact", () => {
  const missing = p.numberField("skTotal",p.child("skClimb"));
  const api = createSimulator(buildCatalog("incomplete",display("pMissing",p.on("display",[
    p.set(p.state.text(),"Original"),p.when(p.atLeast(total,5),[
      p.set(p.state.text(),"Changed"),p.forEachPick("BaseWep",[
        p.concentrate(p.each),p.append(p.textField("livename",p.focus),p.format("",missing)),
      ]),
    ]),
  ]))));
  const result = api.evaluate({ character, entries: [{ id: "pMissing" }], imported: imported(7) });
  expect(result.blocked).toEqual([]);
  expect(result.entries.pMissing!.abText).toBe("Original");
  expect(result.totals.skStealth!.value).toBe(7);
  expect(result.diagnostics.some(d => d.field === "livename" && d.message.includes("skClimb"))).toBe(true);
});

// docs/simulator.md, isolated replay. The only assignment to Mark is
// inside the high-Stealth branch and must be local to that evaluation.
test("neither native nor diagnostic writes change the package's child tags", () => {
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
test("trace selection through unresolved checks, failed trials, saves and copies", () => {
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

// docs/simulator.md, annotations belong to their recipients.
// A check can change the text written to equipped gear, but cannot
// override the independent equipment requirement on another instance.
test("value guards and repeated calls respect the destination's own equipment guard", () => {
  const item = wondrousItem({ id: "ioPair", name: "Pair", slot: "neck", cost: 1, effects: [] });
  const on = (...effects: p.Effect[]) => p.on("display",effects);
  const n = p.local("n"), ready = p.atLeast(total,5), name = p.textField("livename",p.each);
  const worn = (action: p.Effect) => p.forEachPick("BaseEquip",[
    p.when(p.present(p.numberField("gIsEquip",p.each)),[action]),
  ], p.tagged("thingid","ioPair"));
  const mark = worn(p.when(ready,[p.append(name,"Ready")]));
  const proc = p.procedure("ptMark",{},() => [mark]);
  const api = createSimulator(buildCatalog("values",[
    dataFile("Procs",[compileProcedure(proc.definition)]),
    catalog({ name: "Gear", records: [item] }),
    display("pVar",on(p.declare(n),p.set(n,0),p.when(ready,[p.set(n,1)]),worn(p.append(name,p.format("",n))))),
    display("pState",on(p.when(ready,[p.set(p.state.text(),"Ready")])),on(worn(p.append(name,p.state.text())))),
    display("pOnce",on(proc.invoke())),display("pAgain",on(proc.invoke(),proc.invoke())),
    display("pEvents",on(mark),on(mark)),
  ]));
  for (const id of ["pVar","pState","pOnce","pAgain","pEvents"]) for (const base of [0,3]) {
    const result = api.evaluate({ character: { ...character, knownTags: ["thingid.ioPair"],
      skills: { skStealth: { base, ability: "aDEX" } } }, imported: imported(9), entries: [
      { id: "ioPair", instance: "left", fields: { gIsEquip: 1 } },
      { id: "ioPair", instance: "right", fields: { livename: "Named" } },
      { id, fields: { abText: "" } },
    ] });
    expect(result.blocked).toEqual([]);
    expect(result.entries.left!.livename).toBeUndefined();
    expect(result.entries.right!.livename).toBe("Named");
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance)).toEqual(["left"]);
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
test("disjoint loops and procedure arguments keep fixed titles independent", () => {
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
    expect(result.entries.other!.livename).toBe(label);
    expect(result.diagnostics.filter(d => d.field === "livename").map(d => d.instance).sort())
      .toEqual(value === 4 ? [] : ["left","right"]);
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
