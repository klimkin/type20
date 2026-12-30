import { checkGroup, checks, collectionCheck, components, effectPools, luck, programEffect, spellAdjustment } from "type20/pf1";
import { script, valid } from "./simulation/script";
import { hero } from "./simulation/expressions";
import { adjustments } from "./simulation/adjustments";
import { parseXml } from "../tools/xml";
import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { adjustment, counter, title, signed, catalog, feat, monster, wondrousItem, whileEquipped } from "type20/pf1";
import { bonusItems } from "type20/bonus-items";
import { compile, companion, dataFile } from "type20/herolab";
import { pathfinder } from "./simulation/pathfinder";

// docs/native-name-verification.md, Macro parsing trial. These fields
// belong to saves and Armor Class, even in a custom item callback.
test("restricted program bonuses require a known owner", () => {
  for (const pick of [p.child, p.find]) {
    for (const save of ["svFort", "svRef", "svWill", "svAll"]) {
      expect(() => p.bonus("resistance", pick(save), 1)).not.toThrow();
      expect(() => p.bonus("dodge", pick(save), 1)).toThrow(/Armor Class/);
    }
    expect(() => p.bonus("dodge", pick("ArmorClass"), 2)).not.toThrow();
    expect(() => p.bonus("resistance", pick("ArmorClass"), 2)).toThrow(/saving throw/);
    for (const target of [pick("skStealth"), pick("svOther"), p.each, p.self]) {
      expect(() => p.bonus("resistance", target, 2)).toThrow(/saving throw/);
      expect(() => p.bonus("dodge", target, 2)).toThrow(/Armor Class/);
      expect(() => p.bonus("competence", target, 2)).not.toThrow();
    }
  }
});

const fixture = { id: "fDemo", name: "Example", requirements: [] };
const generate = (...programs: p.Program[]) => compile(catalog({
  name: "Demo", records: [wondrousItem({ id: fixture.id, name: fixture.name, slot: "hands", programs })],
}));

// Classic requires a simple right operand (docs/simulator.md). The
// changing bound must still be evaluated on every trip around the loop.
test("calculated thresholds work in validation and track a moving loop bound", () => {
  const ix = p.local("ix"), end = p.local("endAt");
  const entry = parseXml(generate(
    p.requireThat("Level check", p.lt(2, p.sum(p.totalLevels, 2))),
    p.on("level", [p.declare(ix), p.declare(end), p.set(ix, 0), p.set(end, 2),
      p.repeatWhile(p.lt(ix, p.sum(end, 1)), [p.increase(ix, 1), p.increase(end, -1)]),
      p.set(p.numberField("abValue"), ix)]),
  )).one("thing");
  const test = entry.one("prereq").one("validate").text;
  expect(valid(test, {}, { level: 0 })).toBe(false);
  expect(valid(test, {}, { level: 1 })).toBe(true);
  const fields = { abValue: 0 };
  script(entry.one("eval").text)(fields);
  expect(fields.abValue).toBe(2);
});

test("lifecycle options reject typos before generating scripts", () => {
  const check = p.present(p.loading);
  const cycle = { requested: check, active: check, idle: check, activate: [p.stop], deactivate: [p.stop] };
  const misspelled = { ...cycle, canActvate: [check] };
  expect(() => p.lifecycle(misspelled)).toThrow("canActvate");
  const reset = { requested: check, effects: [p.stop], effect: [] };
  expect(() => p.lifecycle({ ...cycle, reset })).toThrow("Unknown option: effect");
  expect(() => p.initializeOrReset({ fresh: check, initialize: [p.stop], reset: { ...reset, skipWhen: check } }))
    .toThrow(/Reset.*Unknown option/);
});

test("nested expressions preserve precedence and materialize conditional values in their branch", () => {
  const index = p.state.index;
  const charge = p.select(p.gt(index,1),p.multiply(p.sum(index,2),p.subtract(8,p.subtract(index,1))),0);
  const cost = p.state.cost;
  const xml = generate(p.on("level",[
    p.set(cost,p.sum(charge,4)),
    p.set(p.state.name,p.format("Price ",p.divide(cost,p.multiply(2,2))," modifier ",p.signed(index))),
  ]));
  const run = adjustments(xml);
  for (const [usrIndex, gCost, livename] of [
    [1, 4, "Price 1 modifier +1"], [2, 32, "Price 8 modifier +2"],
    [6, 28, "Price 7 modifier +6"],
  ] as const) {
    const fields = { usrIndex, gCost: 0, livename: "" };
    run(fixture.id, fields);
    expect(fields).toMatchObject({ gCost, livename });
  }
  expect(() => p.divide(index,0)).toThrow("zero");
  expect(() => generate(p.on("level",[p.set(cost,NaN)]))).toThrow("constant");
  expect(() => generate(p.on("display",[p.set(p.state.name,'bad"')]))).toThrow("Unsafe");
});

test("programs only accept known Pathfinder bonus and modifier names", () => {
  // @ts-expect-error Dynamic strings must not produce arbitrary macro names.
  expect(() => p.bonus("insigth", p.self, 2)).toThrow(/Unknown bonus.*insigth/);
  // @ts-expect-error Only bonus and penalty are supported here.
  expect(() => p.modify("penality", "BonLuck", p.self, 1)).toThrow(/Unknown modifier.*penality/);
});

test("program bonuses use native equipment macros or the same fields as ordinary additions", () => {
  // docs/native-name-verification.md, live macro parsing trial; the six Will bonuses have different types and sum to 22.
  const rule = adjustment({ id: "pBonuses", name: "Bonuses", programs: [p.on("gear", [
    p.bonus("enhancement", p.child("svWill"), 1), p.bonus("competence", p.child("svWill"), 2),
    p.bonus("resistance", p.child("svWill"), 3), p.bonus("morale", p.child("svWill"), 4),
    p.bonus("insight", p.child("svWill"), 5), p.bonus("dodge", p.child("ArmorClass"), 6),
    p.bonus("luck", p.child("svWill"), 7),
  ])] });
  const xml = compile(rule);
  expect(xml).not.toMatch(/#(?:resistance|morale|insight|dodge|luck)bonus\[/);
  const run = pathfinder(xml);
  const off = run({}, { id: rule.id, fields: { pIsOn: 0 } });
  expect(off.totals).toMatchObject({ svWill: 0, ac: 10, touch: 10, flatFooted: 10 });
  const on = run({}, { id: rule.id });
  expect(on.totals).toMatchObject({ svWill: 22, svFort: 0, svRef: 0, ac: 16, touch: 16, flatFooted: 10 });
  expect(on.hero.bonuses).toEqual({ svWill: {
    BonEnhance: 1, BonComp: 2, svResist: 3, BonMorale: 4, BonInsight: 5, BonLuck: 7,
  } });
});

test("the simulator refuses the five macro names rejected by native Pathfinder", () => {
  // docs/native-name-verification.md, Classic 8.9h / Pathfinder 14.19 rejected each during parsing.
  for (const name of ["resistance", "morale", "insight", "dodge", "luck"])
    expect(() => script(`#${name}bonus[hero.child[svWill], 2]`)).toThrow("Unsupported statement");
});

test("macro arguments use typed locals for commas and preserve simple arguments", () => {
  const existing = p.local("macroArg");
  const xml = generate(p.on("checkModifiers",[
    p.declare(existing),p.set(existing,3),
    p.when(p.present(p.state.index),[
      p.bonus("luck",p.child("svFort"),p.floor(p.divide(existing,2))),
      p.extraDamage(p.focus,p.left("frost",existing),"ice, cold"),
    ]),
    p.spellResistance(existing),
  ]));
  const body = parseXml(xml).one("thing").one("eval").text;
  // Each comma-containing argument must reach the macro as one typed local.
  const locals = [...body.matchAll(/var (\w+) as (number|string)/g)].map(([, id, type]) => [id, type] as const);
  const types = new Map(locals);
  expect(types.size).toBe(locals.length);
  const amount = /#applybonus\[BonLuck,\s*hero.child\[svFort\],\s*(\w+)\]/.exec(body)?.[1];
  const extra = /#extradamage\[focus,\s*(\w+),\s*(\w+)\]/.exec(body);
  expect(types.get(amount)).toBe("number");
  expect(amount).not.toBe("macroArg");
  expect(types.get(extra?.[1])).toBe("string");
  expect(types.get(extra?.[2])).toBe("string");
  expect(extra?.[1]).not.toBe(extra?.[2]);
  expect(body).toContain("#applysr[macroArg]");
});

test("one effect works in an equipped item, a feat, a race and an adjustment", () => {
  const protect = p.modify("bonus","BonResist",p.child("svFort"),2);
  const programs = [p.on("checkModifiers",[protect])];
  const xml = compile([catalog({ name: "Defense", records: [
    wondrousItem({ id: "ioWard",name: "Ward",slot: "neck",cost: 800,programs: [p.on("equippedSkills", [whileEquipped([protect])])] }),
    feat({ ...fixture,programs }),
    monster({ id: "rWolf",name: "Wolf",alignment: "N",size: "medium",type: "tpAnimal",grants: [],
      role: "combat",pickName: "Wolf",environment: "Forest",organization: "Pack",treasure: "None",
      hitDice: 2,hp: 12,challenge: 1,modifiers: {},programs }),
  ] }),adjustment({ id: "pWard",name: "Ward",programs })]);
  expect(xml).toContain('group="RaceRole" tag="Combat"');
  expect(xml.match(/#applybonus\[BonResist, hero.child\[svFort\], 2\]/g)).toHaveLength(4);
  expect(xml).toContain("if (field[gIsEquip].value <> 0) then\n  #applybonus");
  expect(xml).toContain("doneif (field[pIsOn].value = 0)\n#applybonus");
});

test("a form and its requirements share saved selections and calculated state", () => {
  const slots = p.repeat(2,p.state.choice);
  const controls = slots.map((bind,i): p.Control => ({ id: "pick"+i,kind: "picker",bind,component: "BaseSkill" }));
  const level: p.Control = { id: "level",kind: "counter",bind: p.state.index };
  const detail: p.Control = { id: "detail",kind: "label",body: [p.set(p.labelText,p.state.text())] };
  const locked = p.lt(p.state.index,4);
  const editor: p.Form = {
    id: "Demo",title: "Example",template: "Targets",panel: "Example",width: 280,height: 130,
    rows: [
      { controls: [level],top: 5,left: 10,width: 40 },
      { controls,top: { relativeTo: level.id,edge: "top",offset: 30 },left: 15,width: 100,gap: 12 },
      { controls: [detail],top: 75,left: 15 },
    ],
    visibility: [{ hide: [controls[1]!],when: locked }],
  };
  const build = (editor: p.Form) => catalog({ name: "Choices",records: [feat({ ...fixture,editor,programs: [
    p.on("summary",[p.choose(p.state.text(),locked,"One target","Two targets")]),
    p.required(slots[1]!,"Pick another skill",locked),
    ...p.distinct(slots,pick => p.recordId(pick),() => "Duplicate skill"),
    p.prerequisite("Requires training",p.present(p.hasChild(p.hero,"fTraining")),p.atLeast(p.totalLevels,5)),
  ] })] });
  const file = build(editor);
  const xml = compile(file);
  expect(xml).toContain("portal[pick1].left = portal[pick0].right + 12");
  expect(xml).toContain("if (field[usrIndex].value < 4) then\n  portal[pick1].visible = 0");
  expect(xml).toContain("validif (field[usrIndex].value < 4)\nvalidif (field[usrChosen2].ischosen <> 0)");
  expect(xml).toContain("compare(field[usrChosen1].chosen.idstring,field[usrChosen2].chosen.idstring)");
  expect(xml).toContain("validif (hero.childexists[fTraining] <> 0)\nvalidif (#totallevelcount[] >= 5)");
  expect(xml).toContain('@text = field[abText].text');
  expect(compile(companion(file)!)).toContain('id="gDemo" form="pDemo"');
  expect(() => build({ ...editor,rows: [...editor.rows,{ controls: [{ ...level,id: "extra" }],left: 0,top: 0 }] }))
    .toThrow("Duplicate state binding");
  expect(() => p.state.choice(5)).toThrow("state slot");
  expect(() => p.state.value(0)).toThrow("state slot");
});

test("selection checks skip indexes reserved by explicit validations", () => {
  const slots = [p.state.choice(1),p.state.choice(2)];
  const rules = p.compilePrograms([
    p.required(slots[0]!,"Pick a skill"),
    ...p.distinct(slots,pick => p.recordId(pick),() => "Duplicate skill"),
    p.validate("Requires training",[p.atLeast(p.totalLevels,5)],{ index: 2 }),
  ]);
  expect(rules.map(([tag,attrs]) => tag === "evalrule" ? attrs.index ?? 1 : undefined)).toEqual([1,3,2]);
});

test("local elimination respects bindings, nested uses and procedure parameters", () => {
  const unused = p.local("score"), used = p.local("score"), written = p.local("saved");
  const xml = generate(p.on("level",[
    p.declare(unused),p.declare(used),p.declare(written),
    p.when(p.present(p.state.index),[p.set(written,used)]),
  ]));
  const locals = [...xml.matchAll(/var (\w+) as number/g)].map(m => m[1]);
  expect(locals).toHaveLength(2);
  expect(new Set(locals).size).toBe(2);
  expect(() => generate(p.on("level",[p.declare(unused),p.declare(unused)]))).toThrow("Repeated declaration");
  const proc = p.procedure("reserve",{ shared: "number" },() => [p.stop]);
  const doc = compile(catalog({name:"Reserve",procedures:[proc.definition],records:[
    feat({ ...fixture, programs:[p.on("level",[proc.invoke()])] }),
  ]}));
  expect(doc.match(/var shared as number/g)).toHaveLength(2);
});

test("numeric identities preserve precedence and never erase dynamic operands", () => {
  const value = p.state.index;
  const xml = generate(p.on("level",[
    p.set(p.state.cost,p.multiply(3,p.sum(0,value,2,0),1)),
    p.set(p.state.weight,p.subtract(10,p.divide(p.sum(value,2),1),0)),
    p.set(p.state.value(),p.multiply(0,p.select(p.present(value),1,2))),
  ]));
  const run = adjustments(xml);
  for (const [usrIndex, gCost, gWeight] of [[0, 6, 8], [5, 21, 3], [-3, -3, 11]] as const) {
    const fields = { usrIndex, gCost: 0, gWeight: 0, abValue: 7 };
    run(fixture.id, fields);
    expect(fields).toMatchObject({ gCost, gWeight, abValue: 0 });
  }
  expect(() => generate(p.on("level",[p.allowEdits,p.set(value,p.multiply(0,p.local("missing")))]))).toThrow("Undeclared");
});

// docs/simulator.md, Shared button and label procedures. Test both public
// state handles and writes via field selectors or packed counter helpers.
function procedureTrial(body: p.Effects, context: p.Procedure["context"] = "pick") {
  const probe = p.procedure("Trial", {}, () => body, context);
  return compile(catalog({ name: "Trial", procedures: [probe.definition], records: [feat(fixture)] }));
}

function countingFeats(body: p.Effects, n: number) {
  return compile(catalog({ name: "Counters",
    records: Array.from({length: n}, (_, i) => feat({
      id: "fCount"+i, name: "Counter "+i, programs: [p.on("level", body)],
    })),
  }));
}

// Source: docs/simulator.md, the single and paired PostLevel feats.
test("evaluations need permission at the write, including before script sharing", () => {
  const write = p.set(p.state.userValue, 1);
  for (const n of [1, 2]) {
    expect(() => countingFeats([write], n)).toThrow(/allowEdits.*abUserVal/);
    expect(() => countingFeats([p.when(p.present(1), [p.allowEdits]), write], n)).toThrow(/allowEdits/);
    expect(() => countingFeats([p.allowEdits, write], n)).not.toThrow();
  }
  const edit = p.set(p.textField("pSource", p.root), "Trial");
  const rule = (body: p.Effects) => compile(adjustment({ id: "pTrial", name: "Trial", setup: [p.on("level", body)] }));
  expect(() => rule([edit])).toThrow(/allowEdits.*pSource/);
  expect(() => rule([p.allowEdits, edit])).not.toThrow();
  expect(() => script("field[abUserVal].value = 1", "PostLevel")).toThrow(/trustme/);
});

// docs/catalogs.md: sharing is optional, but every procedure needs a reset.
// The paired PostLevel trial in docs/simulator.md supplies the observed counts.
test("adding another record preserves counters that depend on fresh evaluation locals", () => {
  const count = p.local("count"), reset = p.set(count, 0);
  const tally = (...start: p.Effects) => [
    p.declare(count), ...start,
    p.forEachPick(components.weapons.component, [p.increase(count, 1)]),
    p.set(p.state.value(), count),
  ];
  function checkCounts(xml: string, ids: string[], shared: boolean) {
    expect(parseXml(xml).procedures.size).toBe(shared ? 1 : 0);
    const apply = adjustments(xml), h = hero();
    for (const name of ["Unarmed Strike", "Melee Touch", "Ranged Touch"])
      h.weapons.push({ fields: { name }, tags: [] });
    function check(expected: number) {
      for (const id of ids) {
        const fields = { abValue: 0, usrIndex: 0 };
        apply(id, fields, { hero: h });
        expect(fields.abValue).toBe(expected);
      }
    }
    check(3);
    h.weapons.push({ fields: { name: "Club" }, tags: [] });
    check(4);
  }

  for (const body of [tally(), tally(p.when(p.present(p.state.index), [reset]))]) {
    checkCounts(countingFeats(body, 1), ["fCount0"], false);
    checkCounts(countingFeats(body, 2), ["fCount0", "fCount1"], false);
    const ids = ["pFirst", "pSecond"];
    checkCounts(compile(ids.map(id => adjustment({ id, name: id, setup: [p.on("level", body)] }))), ids, false);
    expect(() => procedureTrial(body)).toThrow(/Procedure Trial must set count/);
  }
  checkCounts(countingFeats(tally(reset), 2), ["fCount0", "fCount1"], true);
});

test("procedures require their own permission before each saved edit", () => {
  const packed = p.allocate("X1", { count: p.digits(1) });
  for (const write of [
    p.append(p.state.notes, "A"), p.set(p.state.savedText("Custom"), "value"),
    p.increase(p.state.index, 1), p.decrease(p.state.trackerUsed, 1),
    p.set(p.textField("pDuration", p.root), "2"), p.set(p.numberField("pIsOn"), 0),
    packed.init, packed.fields.count.put(0, 1),
  ]) {
    expect(() => procedureTrial([write, p.allowEdits])).toThrow(/Trial.*allowEdits/);
    expect(() => procedureTrial([p.allowEdits, write])).not.toThrow();
  }
  expect(() => procedureTrial([p.set(p.state.text(), p.state.notes)])).not.toThrow();
});

test("reading a local after a conditional requires initialization on either path", () => {
  // docs/catalogs.md, procedure locals. Only assignments on every continuing path count.
  const scratch = p.local("scratch");
  function build(yes: p.Effects, no: p.Effects) {
    return procedureTrial([
      p.declare(scratch), p.when(p.present(p.state.index), yes, no), p.set(p.state.value(), scratch),
    ]);
  }
  const first = [p.set(scratch, 7)], second = [p.set(scratch, 12)];
  // Keep the other path nonempty so it cannot be optimized away.
  const unrelated = [p.set(p.state.value(2), 1)];
  expect(() => build(first, unrelated)).toThrow(/Trial.*set scratch/);
  expect(() => build(unrelated, second)).toThrow(/Trial.*set scratch/);
  expect(() => build(first, [])).toThrow(/Trial.*set scratch/);
  expect(() => build([], second)).toThrow(/Trial.*set scratch/);
  expect(() => build(first, second)).not.toThrow();
});

test("a procedure cannot read a previous call's scratch value through a branch or loop", () => {
  const count = p.local("count"), label = p.local("label", "string");
  const condition = p.present(p.state.index);
  const reset = p.set(count, 0), bump = p.increase(count, 1);
  for (const body of [
    [bump], [p.decrease(count, 1)], [p.set(count, p.sum(count, 1))],
    [p.when(condition, [reset]), bump], [p.when(condition, [reset], [bump])],
    [p.repeatWhile(condition, [reset, p.exitLoop]), bump],
    [p.forEachPick("BaseWep", [reset]), bump],
  ]) expect(() => procedureTrial([p.declare(count), ...body])).toThrow(/Trial.*set count/);
  expect(() => procedureTrial([p.declare(label), p.append(label, "X")], "label")).toThrow(/set label/);
  for (const other of [p.set(count, 4), p.stop])
    expect(() => procedureTrial([p.declare(count), p.when(condition, [reset], [other]), bump])).not.toThrow();
});

// The live feat returned 1 then 1 after clearing its private accumulator.
test("resetting a private counter makes repeated calls independent", () => {
  const counter = p.local("scratch");
  const step = p.procedure("Trial", { result: "number" }, ({result}) => [
    p.declare(counter), p.set(counter, 0), p.increase(counter, 1), p.set(result, counter),
  ]);
  const doc = parseXml(compile(catalog({ name: "Trial", procedures: [step.definition], records: [
    feat({ ...fixture, programs: [p.on("level", [
      step.invoke({ result: 0 }), p.set(p.state.name, p.format("Trial ", step.parameters.result)),
      step.invoke({ result: 0 }), p.append(p.state.name, p.format(" then ", step.parameters.result)),
    ])] }),
  ] })));
  const fields = { livename: "" };
  script(doc.one("thing").one("eval").text, "PostLevel", doc.procedures)(fields);
  expect(fields.livename).toBe("Trial 1 then 1");
});

// docs/simulator.md, Loop exits. Each loop stops at its own exit.
test("a procedure cannot exit its caller's loop or overwrite private locals", () => {
  const inner = p.local("inside"), outer = p.local("outside"), digits = p.local("digits");
  const scratch = p.local("scratch"), other = p.local("scratch"), control = p.local("t20p1");
  const step = p.procedure("Nested", {}, () => [
    p.declare(inner), p.declare(other), p.set(other, 77), p.range(inner, 1, 3, [p.exitLoop]),
  ]);
  const doc = parseXml(compile(catalog({ name: "Trial", procedures: [step.definition], records: [
    feat({ ...fixture, programs: [p.on("display", [
      p.declare(outer), p.declare(digits), p.declare(scratch), p.declare(control),
      p.set(scratch, 5), p.set(control, 6), p.set(digits, 0),
      p.range(outer, 1, 3, [
        p.set(digits, p.sum(p.multiply(digits, 10), outer)), step.invoke(),
        p.when(p.eq(outer, 2), [p.exitLoop]),
      ]),
      p.set(p.state.name, p.format("Loop ", digits, " vars ", scratch, " ", control)),
    ])] }),
  ] })));
  const fields = { livename: "" };
  script(doc.one("thing").one("eval").text, "Render", doc.procedures)(fields);
  expect(fields.livename).toBe("Loop 12 vars 5 6");
});

// docs/simulator.md, Nested procedure calls. A nested call should
// exchange the result parameter only, even for nearly identical IDs.
test("private values survive a three-procedure call chain", () => {
  const slot = p.local("value");
  const leaf = p.procedure("Rv9LongProcedure0003", {}, () => [p.declare(slot), p.set(slot, 99)]);
  const inner = p.procedure("Rv9LongProcedure0001", { seen: "number" }, ({ seen }) => [
    p.declare(slot), p.set(slot, 77), leaf.invoke(), p.set(seen, slot),
  ]);
  const other = p.callable(inner.definition.id, { seen: "number" });
  const outer = p.procedure("Rv9LongProcedure0002", { answer: "string" }, ({ answer }) => [
    p.declare(slot), p.set(slot, 5), other.invoke({ seen: 0 }),
    p.set(answer, p.format("Outer ", slot, " inner ", other.parameters.seen)),
  ]);
  const doc = parseXml(compile(catalog({ name: "Trial",
    procedures: [outer.definition, inner.definition, leaf.definition],
    records: [feat({ ...fixture, programs: [p.on("display", [
      outer.invoke(), p.set(p.state.name, outer.parameters.answer),
    ])] })],
  })));
  const fields = { livename: "" };
  script(doc.one("thing").one("eval").text, "Render", doc.procedures)(fields);
  expect(fields.livename).toBe("Outer 5 inner 77");
});

// docs/simulator.md, Nested procedure calls. The cleric's feat displayed
// 11 when the two procedures received 5 and 3 through the same variable.
test("sibling procedures can each supply their own amount", () => {
  const addOne = p.procedure("AddOne", { amount: "number" }, ({ amount }) =>
    [p.increase(p.state.value(), amount)]);
  const addDouble = p.procedure("AddDouble", { amount: "number" }, ({ amount }) =>
    [p.increase(p.state.value(), p.multiply(amount, 2))]);
  function build(...calls: p.Effect[]) {
    const both = p.procedure("Both", {}, () => calls);
    return parseXml(compile(catalog({ name: "Trial",
      procedures: [both.definition, addOne.definition, addDouble.definition],
      records: [feat({ ...fixture, programs: [p.on("display", [
        p.set(p.state.value(), 0), both.invoke(), p.set(p.state.name, p.format("Sibling sum ", p.state.value())),
      ])] })],
    })));
  }
  const first = addOne.invoke({ amount: 5 }), second = addDouble.invoke({ amount: 3 });
  for (const doc of [build(first, second), build(second, first)]) {
    const fields = { livename: "", abValue: 0 };
    script(doc.one("thing").one("eval").text, "Render", doc.procedures)(fields);
    expect(fields.livename).toBe("Sibling sum 11");
  }
  // docs/catalogs.md, sharing an input requires a fresh value at every call.
  expect(() => build(first, addDouble.invoke())).toThrow(/Both.*amount/);
  expect(() => build(addOne.invoke(), second)).toThrow(/Both.*amount/);
  expect(() => build(first, second, addOne.invoke())).toThrow(/Both.*amount/);
  expect(() => build(first, second, p.callable("AddDouble", {}).invoke())).toThrow(/Both.*amount/);
  expect(() => build(first, p.callable("AddDouble", {}).invoke())).toThrow(/Both.*AddDouble.*amount/);
  const label = p.callable("Label", { amount: "string" });
  expect(() => build(first, label.invoke({ amount: "three" }))).toThrow(/conflicting.*amount/i);
});

// docs/simulator-calibration.md, Weapon timing and procedure spelling.
test("Classic requires an exact procedure ID and shares only exact variable names", () => {
  const proc = p.procedure("T20Case",{ amount: "number" },({ amount }) => [p.set(p.state.value(),amount)]);
  const defs = catalog({ name: "Definitions", procedures: [proc.definition], records: [feat(fixture)] });
  const lookup = parseXml(compile(defs)).procedures;
  const mismatchedId = p.callable("T20CASE",{ amount: "number" }).invoke({ amount: 5 });
  const mismatchedInput = p.callable("T20Case",{ AMOUNT: "number" }).invoke({ AMOUNT: 3 });
  const exact = proc.invoke({ amount: 5 });
  const caller = (...body: p.Effect[]) => adjustment({ id: "pCaller", name: "Caller",
    programs: [p.on("display",body)] });
  const external = (call: p.Effect) => {
    const fields = { abValue: -1, pIsOn: 1 };
    script(parseXml(compile(caller(call))).one("thing").one("eval").text,"Render",lookup)(fields);
    return fields.abValue;
  };
  expect(external(exact)).toBe(5);
  expect(() => external(mismatchedId)).toThrow(/call T20CASE/);
  expect(external(mismatchedInput)).toBe(0);
  for (const [call,error] of [[mismatchedId,/T20CASE.*T20Case/],[mismatchedInput,/amount.*AMOUNT/]] as const) {
    expect(() => compile([caller(call),defs])).toThrow(error);
    const nested = p.procedure("Outer",{},() => [call]);
    expect(() => compile(catalog({ name: "Nested", procedures: [nested.definition,proc.definition],
      records: [feat(fixture)] }))).toThrow(error);
  }
  expect(() => compile([defs,caller(exact)])).not.toThrow();
  expect(() => compile(caller(exact,mismatchedInput))).toThrow(/amount.*AMOUNT/);
});

// docs/simulator-calibration.md, Weapon timing and procedure spelling.
// Classic shares matching names even when the caller omits a parameter.
test("a private local cannot be overwritten by an omitted output parameter", () => {
  const price = p.procedure("Price",{ units: "number", cost: "number" },({ units,cost }) => [
    p.set(cost,p.multiply(units,100)),
  ]);
  const call = p.callable("Price",{ units: "number" }).invoke({ units: 5 });
  function build(hint: string) {
    const saved = p.local(hint);
    return compile(catalog({ name: "Price", procedures: [price.definition], records: [feat({ ...fixture,
      programs: [p.on("display",[p.declare(saved),p.set(saved,7),call,p.set(p.state.value(),saved)])],
    })] }));
  }
  expect(() => build("cost")).toThrow(/Private local cost.*Price/);
  for (const hint of ["Cost","other"]) {
    const doc = parseXml(build(hint)), fields = { abValue: 0 };
    script(doc.one("thing").one("eval").text,"Render",doc.procedures)(fields);
    expect(fields.abValue).toBe(7);
  }
});

// docs/catalogs.md, parameter spelling. The scope reserves one spelling
// per script, even when the called procedures are installed separately.
test("two procedures with different spellings can be called from separate scripts", () => {
  const a = p.procedure("ProcA",{ amount: "number" },({ amount }) => [p.set(p.state.value(),amount)]);
  const b = p.procedure("ProcB",{ Amount: "number" },({ Amount }) => [p.set(p.state.value(),Amount)]);
  const first = a.invoke({ amount: 5 }), second = b.invoke({ Amount: 3 });
  const build = (programs: p.Program[], procedures: p.Procedure[]) => compile(catalog({ name: "Spelling",
    procedures, records: [feat({ ...fixture, programs })] }));
  const error = /amount.*Amount.*ProcA.*ProcB.*separate scripts/;
  expect(() => build([p.on("display",[first,second])],[a.definition,b.definition])).toThrow(error);
  const nested = p.procedure("Nested",{},() => [first,second]);
  expect(() => build([], [nested.definition])).toThrow(error);
  expect(() => generate(p.on("display",[a.bind,p.set(p.state.value(),b.parameters.Amount)]))).toThrow(/Unbound.*Amount/);
  const doc = parseXml(build([p.on("summary",[first]),p.on("display",[second])],[a.definition,b.definition]));
  const fields = { abValue: 0 };
  for (const [i,body] of doc.one("thing").all("eval").entries()) {
    script(body.text,"Render",doc.procedures)(fields);
    expect(fields.abValue).toBe(i === 0 ? 5 : 3);
  }
});

// docs/catalogs.md, parameter spelling. Classic distinguishes the two names
// (docs/simulator-calibration.md, Weapon timing and procedure spelling).
test("reading or writing a nested result preserves the parameter spelling diagnostic", () => {
  const a = p.callable("ProcA",{ amount: "number" }), b = p.callable("ProcB",{ Amount: "number" });
  const first = a.invoke({ amount: 5 }), second = b.invoke({ Amount: 3 });
  function build(...body: p.Effect[]) {
    const nested = p.procedure("Nested",{},() => body);
    return compile(catalog({ name: "Spelling", procedures: [nested.definition], records: [feat(fixture)] }));
  }
  const read = p.set(p.state.value(),b.parameters.Amount);
  const error = /amount and Amount in ProcA and ProcB differ only in case.*separate scripts/;
  expect(() => build(first,b.invoke())).toThrow(error);
  expect(() => build(first,second,read)).toThrow(error);
  for (const id of ["ProcA","PROCA"]) {
    const variant = p.callable(id,{ Amount: "number" }).invoke({ Amount: 2 });
    const advice = id === "ProcA" ? /differ only in case\. Use the spelling declared by ProcA\.$/
      : /differ only in case\. Use the spelling declared by ProcA\/PROCA\.$/;
    for (const body of [[first,variant],[first,variant,second],[lowerCall(),first,variant]]) {
      expect(() => build(...body)).toThrow(advice);
      expect(() => generate(p.on("display",body))).toThrow(advice);
    }
  }
  function lowerCall() { return p.callable("More",{ amount:"number" }).invoke({ amount:1 }); }
  const text = p.callable("Text",{ amount: "string" });
  const clash = text.invoke({ amount: "x" });
  const upperText = p.callable("Text",{ Amount:"string" });
  for (const pair of [[first,second],[second,first]]) {
    expect(() => build(...pair,p.set(p.state.name,text.parameters.amount))).toThrow(/Unbound procedure parameter: amount/);
    expect(() => build(...pair,p.set(p.state.name,upperText.parameters.Amount))).toThrow(/Unbound procedure parameter: Amount/);
  }
  const otherA = p.callable("ProcA",{ Amount:"number" }).invoke({ Amount:1 });
  const otherB = p.callable("ProcB",{ amount:"number" }).invoke({ amount:1 });
  expect(() => build(first,otherA,second,otherB)).toThrow(/declared by ProcA and ProcB\.$/);
  expect(() => build(first,p.callable("PROCA",{ units:"number" }).invoke(),otherA)).toThrow(/declared by ProcA\.$/);
  const same = p.procedure("Outer",{ amount:"number" },() => [p.callable("Outer",{ Amount:"number" }).invoke()]);
  expect(() => compile(catalog({ name:"Trial",procedures:[same.definition],records:[feat(fixture)] })))
    .toThrow(/declared by Outer\.$/);
  expect(() => build(p.callable("PROCA",{ Amount:"number" }).invoke(),first)).toThrow(/declared by PROCA\/ProcA\.$/);
  for (const pair of [[second,otherB],[otherB,second]]) {
    const nested = p.procedure("Outer",{ amount:"number" },() => pair);
    expect(() => compile(catalog({ name:"Trial",procedures:[nested.definition],records:[feat(fixture)] })))
      .toThrow(/declared by ProcB\. Rename one parameter\.$/);
  }
  expect(() => build(first,second,clash)).toThrow(/in ProcA and ProcB and Text differ only in case/);
  expect(() => generate(p.on("display",[first,second,clash]))).toThrow(error);
  expect(() => build(first,second,p.set(b.parameters.Amount,4))).toThrow(error);
  expect(() => build(second,first,p.set(p.state.value(),a.parameters.amount)))
    .toThrow(/Amount and amount in ProcB and ProcA differ only in case/);
  const c = p.callable("ProcC",{ cost: "number" }), d = p.callable("ProcD",{ Cost: "number" });
  expect(() => build(first,second,c.invoke({ cost: 2 }),d.invoke({ Cost: 1 }),p.set(p.state.value(),d.parameters.Cost)))
    .toThrow(/cost and Cost in ProcC and ProcD differ only in case/);
  const unused = p.callable("Unused",{ AMOUNT: "number" });
  expect(() => build(first,second,p.set(p.state.value(),unused.parameters.AMOUNT)))
    .toThrow("Unbound procedure parameter: AMOUNT");

  const third = p.callable("Third",{ Amount: "number" });
  expect(() => build(first,second,third.invoke({ Amount: 1 }),p.set(p.state.value(),third.parameters.Amount)))
    .toThrow(/amount and Amount in ProcA and ProcB and Third differ only in case/);
  const lower = p.callable("Lower",{ amount: "number" }).invoke({ amount: 2 });
  // A failed reference stops compilation before any later declarations.
  for (const later of [lower,third.invoke({ Amount: 1 })])
    expect(() => build(first,second,read,later)).toThrow(error);
  for (const tail of [[],[read]])
    expect(() => build(first,second,lower,...tail))
      .toThrow(/amount and Amount in ProcA and ProcB and Lower differ only in case/);
  const upper = unused.invoke({ AMOUNT: 6 });
  expect(() => build(first,second,upper,second)).toThrow(error);
  expect(() => build(first,second,upper,p.set(p.state.value(),unused.parameters.AMOUNT)))
    .toThrow(/amount and AMOUNT in ProcA and Unused differ only in case/);
  const wrapper = p.procedure("Wrapper",{ units: "number" },() => [first,second,read]);
  expect(() => compile(catalog({ name: "Wrapper", procedures: [wrapper.definition], records: [feat(fixture)] })))
    .toThrow(error);
  // The outer procedure owns one spelling. Its call cannot be split
  // across scripts, so only renaming is applicable (docs/catalogs.md).
  for (const body of [[second],[second,read]]) {
    const outer = p.procedure("Outer",{ amount: "number" },() => body);
    expect(() => compile(catalog({ name: "Outer", procedures: [outer.definition], records: [feat(fixture)] })))
      .toThrow(/amount and Amount in Outer and ProcB differ only in case\. Rename one parameter\.$/);
  }
});

// docs/simulator-calibration.md, Weapon timing and procedure spelling.
test("buttons and standalone data files obey the same call contract", () => {
  const calc = p.procedure("Calc",{ amount: "number" },({ amount }) => [p.set(p.state.value(),amount)]);
  const defs = catalog({ name: "Definitions", procedures: [calc.definition], records: [feat(fixture)] });
  const raw = dataFile("Imported",[["procedure",{ id: "Calc", context: "pick" },
    parseXml(compile(defs)).procedures.get("Calc")!]]);
  const button = (call: p.Effect) => adjustment({ id: "pButton", name: "Button", effects: [],
    editor: { prefix: "Btn", title: "Buttons", width: 200, height: 35,
      content: [p.place({ id: "press", kind: "button", label: "Press", actions: [call] },5,5,80)] } });
  for (const def of [defs,raw]) {
    expect(() => compile([button(calc.invoke({ amount: 3 })),def])).not.toThrow();
    expect(() => compile([button(p.callable("CALC",{}).invoke()),def])).toThrow(/CALC.*Calc/);
    const wrong = p.callable("Calc",{ AMOUNT: "number" }).invoke({ AMOUNT: 3 });
    expect(() => compile([button(wrong),def])).toThrow(/amount.*AMOUNT/);
  }
});

// docs/simulator-calibration.md, Weapon timing and procedure spelling.
// A case difference keeps two variables separate in Classic. An opaque
// data file has no signature to say which variables are parameters.
test("raw callers can keep their own differently spelled variables", () => {
  const inner = p.procedure("Inner",{ result: "number" },({ result }) => [p.set(result,77)]);
  const defs = catalog({ name: "Definitions", procedures: [inner.definition], records: [feat(fixture)] });
  const raw = dataFile("Imported",[["procedure",{ id: "Inner", context: "pick" },
    parseXml(compile(defs)).procedures.get("Inner")!]]);
  function body(hint: string) {
    const own = p.local(hint);
    return parseXml(generate(p.on("display",[p.declare(own),p.set(own,5),
      p.callable("Inner",{}).invoke(),p.set(p.state.value(),own)]))).one("thing").one("eval").text;
  }
  const caller = (code: string) => dataFile("Caller",[["thing",{ id: "fRaw", name: "Caller", compset: "Feat" },
    ["eval",{ phase: "Render" },code]]]);
  const doc = parseXml(compile([caller(body("Result")),raw]));
  const fields = { abValue: 0 };
  script(doc.one("thing").one("eval").text,"Render",doc.procedures)(fields);
  expect(fields.abValue).toBe(5);
  // Compiler pass-through only. An exact declaration takes precedence.
  for (const target of [raw,defs])
    expect(() => compile([caller(body("Result")+"\n"+body("result")),target])).not.toThrow();
});

// docs/simulator.md, Nested procedure calls. Matching declarations
// exchange values even when a call leaves out the output parameter.
test("omitted outputs cannot overwrite another result or capture a temporary", () => {
  const inner = p.procedure("Inner",{ result: "number" },({ result }) => [p.set(result,77)]);
  const defs = catalog({ name: "Definitions", procedures: [inner.definition], records: [feat(fixture)] });
  const raw = dataFile("Imported",[["procedure",{ id: "Inner", context: "pick" },
    parseXml(compile(defs)).procedures.get("Inner")!]]);
  const call = p.callable("Inner",{}).invoke();
  const choose = p.set(p.state.value(),p.select(p.gt(p.state.value(),1),2,3));
  const first = p.procedure("First",{ result: "number" },({ result }) => [p.set(result,5)]);
  const outer = p.procedure("Outer",{ result: "number" },({ result }) => [p.set(result,5),call]);
  function caller(...body: p.Effect[]) {
    return catalog({ name: "Caller", procedures: [first.definition],
      records: [feat({ id: "fCaller", name: "Caller", programs: [p.on("display",body)] })] });
  }
  for (const target of [defs,raw]) {
    for (const effects of [[choose,call],[call,choose],[choose,inner.invoke()]]) {
      const doc = parseXml(compile([caller(...effects),target]));
      const code = doc.all("thing").find(t => t.attr("id") === "fCaller")!.one("eval").text;
      const fields = { abValue: 4 };
      expect(code).toContain("var t20v1 as number");
      script(code,"Render",doc.procedures)(fields);
      expect(fields.abValue).toBe(2);
    }
    expect(() => compile([caller(first.invoke(),call,p.set(p.state.value(),first.parameters.result)),target]))
      .toThrow(/result.*First.*Inner/);
    expect(() => compile([catalog({ name: "Nested", procedures: [outer.definition],
      records: [feat({ id: "fNested", name: "Nested" })] }),target])).toThrow(/result.*Outer.*Inner|Outer.*Inner.*result/);
  }
});

// docs/simulator.md, Nested procedure calls. Matching variables also
// exchange values across the intermediate procedure's call boundary.
test("an intermediate call cannot capture a different procedure's result", () => {
  const first = p.procedure("First",{ result: "number" },({ result }) => [p.set(result,5)]);
  const deep = p.procedure("Deep",{ result: "number" },({ result }) => [p.set(result,77)]);
  const mid = p.procedure("Mid",{},() => [deep.invoke()]);
  const defs = catalog({ name: "Procedures", procedures: [first.definition,mid.definition,deep.definition],
    records: [feat(fixture)] });
  const actions = [first.invoke(),mid.invoke(),p.set(p.state.value(),first.parameters.result)] as const;
  const button = adjustment({ id: "pButton", name: "Button", effects: [],
    editor: { prefix: "Btn", title: "Buttons", width: 200, height: 35,
      content: [p.place({ id: "press", kind: "button", label: "Press", actions },5,5,80)] } });
  const label = adjustment({ id: "pLabel", name: "Label", effects: [],
    editor: { prefix: "Lbl", title: "Label", width: 200, height: 35,
      content: [p.place({ id: "info", kind: "label", body: actions },5,5,80)] } });
  const position = adjustment({ id: "pPosition", name: "Position", effects: [],
    editor: { prefix: "Pos", title: "Position", width: 200, height: 35,
      content: [...actions,p.place({ id: "title", kind: "caption", text: "Test" },5,5,80)] } });
  const display = (...body: p.Effect[]) => adjustment({ id: "pDisplay", name: "Display",
    programs: [p.on("display",body)] });
  for (const caller of [button,label,position,display(...actions),
    display(deep.invoke(),...actions),display(...actions,deep.invoke()),
    // docs/catalogs.md, output ownership applies to the whole script.
    display(actions[0],actions[2],actions[1]),display(actions[1],actions[0],actions[2])])
    expect(() => compile([caller,defs])).toThrow(/result.*First.*Mid/);

  // docs/catalogs.md, repeated calls can reuse the same procedure's parameters.
  const shared = display(deep.invoke(),mid.invoke(),p.set(p.state.value(),deep.parameters.result));
  const doc = parseXml(compile([shared,defs]));
  const fields = { pIsOn: 1, abValue: 0 };
  script(doc.one("thing",{ id: "pDisplay" }).one("eval").text,"Render",doc.procedures)(fields);
  expect(fields.abValue).toBe(77);
});

// docs/simulator.md, Nested procedure calls. The observed sibling sum
// is still 5 + 2 * 3 when one fresh input is passed through a wrapper.
test("a wrapper can use a separate, freshly supplied input with the same name", () => {
  const add = p.procedure("AddOne",{ amount: "number" },({ amount }) => [p.increase(p.state.value(),amount)]);
  const twice = p.procedure("AddDouble",{ amount: "number" },({ amount }) =>
    [p.increase(p.state.value(),p.multiply(amount,2))]);
  const first = add.invoke({ amount: 5 });
  function build(supply: boolean,...body: p.Effect[]) {
    const mid = p.procedure("Mid",{},() => [twice.invoke(supply ? { amount: 3 } : {})]);
    return compile(catalog({ name: "Wrapper", procedures: [add.definition,twice.definition,mid.definition],
      records: [feat({ ...fixture, programs: [p.on("display",body)] })] }));
  }
  const second = p.callable("Mid",{}).invoke();
  for (const body of [[first,second],[second,first]]) {
    const doc = parseXml(build(true,...body)), fields = { abValue: 0 };
    script(doc.one("thing").one("eval").text,"Render",doc.procedures)(fields);
    expect(fields.abValue).toBe(11);
  }
  expect(() => build(false,first,second)).toThrow(/amount.*AddOne.*Mid/);
  expect(() => build(true,add.invoke(),second)).toThrow(/amount.*AddOne.*Mid/);
  expect(() => build(true,first,second,add.invoke())).toThrow(/amount.*AddOne.*Mid/);
  expect(() => build(true,p.callable("Text",{ amount: "string" }).invoke({ amount: "5" }),second))
    .toThrow(/amount.*Text.*Mid/);
  expect(() => build(true,first,second,p.set(p.state.value(),add.parameters.amount))).toThrow(/amount.*AddOne.*Mid/);

  const reads = p.procedure("Reads",{},() => [
    twice.bind,p.increase(p.state.value(),twice.parameters.amount),twice.invoke({ amount: 3 }),
  ]);
  expect(() => compile(catalog({ name: "Read", procedures: [add.definition,twice.definition,reads.definition],
    records: [feat({ ...fixture, programs: [p.on("display",[first,reads.invoke()])] })] })))
    .toThrow(/amount.*AddOne.*Reads/);

  // docs/simulator.md, Nested procedure calls. Even an unused outer
  // parameter is returned to the caller. It is not a freshly supplied input.
  const mid = p.procedure("Mid",{},() => [twice.invoke({ amount: 3 })]);
  const outer = p.procedure("Outer",{ amount: "number" },() => [mid.invoke()]);
  expect(() => compile(catalog({ name: "Unused", procedures: [outer.definition,mid.definition,twice.definition],
    records: [feat({ ...fixture, programs: [p.on("display",[outer.invoke({ amount: 5 })])] })] })))
    .toThrow("Procedures Outer and Mid share parameter amount");
});

// docs/catalogs.md, shared outputs require a single owner on both sides.
test("a second output owner in the wrapper makes a shared result ambiguous", () => {
  const deep = p.procedure("Deep",{ amount: "number" },({ amount }) => [p.set(amount,77)]);
  const first = p.procedure("First",{ amount: "number" },({ amount }) => [p.set(amount,5)]);
  const mid = p.procedure("Mid",{},() => [deep.invoke({ amount: 0 }),first.invoke({ amount: 0 })]);
  const body = [deep.invoke(),mid.invoke(),p.set(p.state.value(),deep.parameters.amount)];
  expect(() => compile(catalog({ name: "Nested", procedures: [first.definition,deep.definition,mid.definition],
    records: [feat({ ...fixture, programs: [p.on("display",body)] })] }))).toThrow(/amount.*Deep.*Mid/);
});

// docs/simulator-calibration.md, Weapon timing and procedure spelling.
// Classic keeps amount and Amount in separate scripts independent.
test("case differences between unrelated outputs are safe across a nested call", () => {
  const first = p.procedure("First",{ amount: "number" },({ amount }) => [p.set(amount,5)]);
  const upper = p.procedure("Upper",{ Amount: "number" },({ Amount }) => [p.set(Amount,77)]);
  const mid = p.procedure("MidU",{},() => [upper.invoke()]);
  const body = [first.invoke(),mid.invoke(),p.set(p.state.value(),first.parameters.amount)];
  const wrap = p.procedure("Wrap",{},() => body);
  for (const nested of [false,true]) {
    const procedures = [first.definition,upper.definition,mid.definition];
    if (nested) procedures.push(wrap.definition);
    const doc = parseXml(compile(catalog({ name: "Nested", procedures,
      records: [feat({ ...fixture, programs: [p.on("display",nested ? [wrap.invoke()] : body)] })] })));
    const fields = { abValue: 0 };
    script(doc.one("thing").one("eval").text,"Render",doc.procedures)(fields);
    expect(fields.abValue).toBe(5);
  }
});

// docs/catalogs.md reserves t20v names in every caller, including controls.
test("buttons, labels and positions isolate their calculated expressions", () => {
  const proc = p.procedure("Calc",{ result: "number" },({ result }) => [p.set(result,77)]);
  const defs = catalog({ name: "Definitions", procedures: [proc.definition], records: [feat(fixture)] });
  const temp = p.local("temp");
  const actions = [p.declare(temp),p.set(temp,p.select(p.gt(p.state.value(),1),2,3)),
    p.callable("Calc",{}).invoke(),p.increase(temp,1)] as const;
  const controls = adjustment({ id: "pControls", name: "Controls", effects: [],
    editor: { prefix: "Ctr", title: "Controls", width: 200, height: 35, content: [
      ...actions,
      p.place({ id: "press", kind: "button", label: "Press", actions },5,5,80),
      p.place({ id: "info", kind: "label", body: actions },90,5,80),
    ] } });
  const doc = parseXml(compile([controls,defs]));
  for (const tag of ["trigger","labeltext","position"]) {
    const caller = [...doc.walk()].find(node => node.tag === tag && node.text.includes("call Calc"));
    expect(caller?.text).toContain("var t20v1 as number");
  }
});

// docs/simulator.md, Nested procedure calls. Only the explicit exit
// condition in this range should stop its three iterations.
test("an omitted output named exited cannot stop the caller's loop", () => {
  const proc = p.procedure("Exits",{ exited: "number" },({ exited }) => [p.set(exited,1)]);
  const ix = p.local("ix"), value = p.state.value();
  const program = p.on("display",[p.declare(ix),p.set(value,0),p.range(ix,1,3,[
    p.callable("Exits",{}).invoke(),p.when(p.gt(ix,3),[p.exitLoop]),p.increase(value,1),
  ])]);
  const doc = parseXml(compile(catalog({ name: "Loop", procedures: [proc.definition],
    records: [feat({ ...fixture, programs: [program] })] })));
  const fields = { abValue: 0 };
  script(doc.one("thing").one("eval").text,"Render",doc.procedures)(fields);
  expect(fields.abValue).toBe(3);
});

// docs/catalogs.md, nested calls. Only a procedure's own parameters
// form its signature. The inner callable's variable belongs to its call.
test("a nested call's bindings are not the outer signature", () => {
  const inner = p.procedure("Inner",{ input: "number" },({ input }) => [p.set(p.state.value(),input)]);
  const outer = p.procedure("Outer",{},() => [inner.invoke({ input: 2 })]);
  const index = p.local("StepIx");
  const doc = parseXml(compile(catalog({ name: "Nested", procedures: [inner.definition,outer.definition],
    records: [feat({ ...fixture, programs: [p.on("display",[
      p.declare(index),p.callable("Outer",{ Input: "number" }).invoke({ Input: 1 }),
      p.range(index,1,2,[p.increase(p.state.value(),index)]),
    ])] })] })));
  const fields = { abValue: 0 };
  script(doc.one("thing").one("eval").text,"Render",doc.procedures)(fields);
  expect(fields.abValue).toBe(5);
});

// docs/catalogs.md, nested calls and shared inputs. Diagnostics should
// point back to the names as written in the procedure declarations.
test("parameter errors preserve procedure and parameter spelling across case-insensitive matches", () => {
  const addOne = p.procedure("AddOne", { bonusAmount: "number" }, () => [p.stop]);
  const build = (outer: p.Procedure) => compile(catalog({ name: "Trial",
    procedures: [outer, addOne.definition], records: [feat(fixture)],
  }));
  for (const call of [addOne.invoke(), p.callable("addone", {}).invoke()]) {
    const outer = p.procedure("AddTwice", { bonusAmount: "number" }, () => [call]);
    expect(() => build(outer.definition)).toThrow("Procedures AddTwice and AddOne share parameter bonusAmount.");
  }
  const both = (name: string) => p.procedure("AddBoth", {}, () => [
    addOne.invoke({ bonusAmount: 5 }), p.callable("AddDouble", { [name]: "number" }).invoke(),
    p.callable("ADDONE", { bonusAmount: "number" }).invoke({ bonusAmount: 3 }),
  ]);
  expect(() => build(both("bonusAmount").definition))
    .toThrow("Procedure AddBoth must supply bonusAmount on every call to AddOne and AddDouble.");
  expect(() => build(both("BONUSAMOUNT").definition))
    .toThrow(/bonusAmount and BONUSAMOUNT in AddOne and AddDouble differ only in case/);
  const mixed = p.callable("Label",{ BonusAmount: "string" }).invoke({ BonusAmount: "one" });
  const calls = [addOne.invoke({ bonusAmount: 1 }),mixed];
  const spelling = /bonusAmount and BonusAmount in AddOne and Label differ only in case/;
  expect(() => generate(p.on("display",calls))).toThrow(spelling);
  expect(() => build(p.procedure("Show",{},() => calls).definition)).toThrow(spelling);
  expect(() => build(p.procedure("Show",{ bonusAmount: "number" },() => [mixed]).definition))
    .toThrow(/bonusAmount and BonusAmount in Show and Label differ only in case\. Rename one parameter\.$/);
});

// docs/simulator.md, Nested procedure calls. Hero Lab shares matching
// declarations even when the caller omits the argument.
test("a nested call cannot silently replace its caller's output parameter", () => {
  const inner = p.procedure("Inner", { result: "number" }, ({ result }) => [p.set(result, 77)]);
  const build = (call: p.Effect) => {
    const outer = p.procedure("Outer", { result: "number" }, ({ result }) => [p.set(result, 5), call]);
    return compile(catalog({ name: "Trial", procedures: [outer.definition, inner.definition], records: [feat(fixture)] }));
  };
  expect(() => build(p.callable("Inner", { RESULT: "number" }).invoke()))
    .toThrow(/result and RESULT in Outer and Inner differ only in case/);
  for (const call of [inner.invoke(), inner.invoke({ result: 3 }), p.callable("Inner", {}).invoke()]) {
    expect(() => build(call)).toThrow(/Outer.*Inner.*result|Outer.*result.*Inner/i);
  }
});

test("indirect procedure recursion fails across catalogs, shared leaves remain valid", () => {
  // docs/catalogs.md, a procedure cannot reenter its own storage.
  function part(id: string, ...calls: string[]) {
    const proc = p.procedure(id, {}, () => calls.length ? calls.map(c => p.callable(c, {}).invoke()) : [p.stop]);
    return catalog({ name: id, procedures: [proc.definition], records: [feat({ id: "f" + id, name: id })] });
  }
  const start = part("Alpha", "beta");
  expect(() => compile([start, part("Beta", "Alpha")])).toThrow(/Alpha -> Beta -> Alpha/);
  expect(() => compile([start, part("Beta", "Gamma"), part("Gamma", "ALPHA")]))
    .toThrow(/Alpha -> Beta -> Gamma -> Alpha/);
  expect(() => compile([part("Alpha","Beta"), part("Beta", "Leaf"), part("Other", "Leaf"), part("Leaf")])).not.toThrow();
  expect(() => compile(start)).not.toThrow();
});

test("a procedure cannot reenter its own private storage (docs/catalogs.md)", () => {
  const again = p.callable("Again", {});
  const recursive = p.procedure("Again", {}, () => [again.invoke()]);
  expect(() => compile(catalog({ name: "Trial", records: [feat(fixture)], procedures: [recursive.definition] })))
    .toThrow(/Recursive procedure call Again/);
});

test("a procedure parameter cannot alias a private variable of another call (docs/catalogs.md)", () => {
  for (const name of ["t20p1", "T20P23", "T20Qabcd1", "t20v1", "T20V23"]) {
    const proc = p.procedure("Trial", { [name]: "number" }, () => [p.stop]);
    expect(() => generate(p.on("level", [proc.invoke()]))).toThrow(/Reserved procedure parameter/);
  }
});

test("procedure parameters retain their full names up to the Hero Lab declaration limit", () => {
  // docs/simulator.md, Procedure parameter length. Include both sides of the former ten-letter cutoff.
  for (const length of [10, 11, 20]) {
    const name = "a".repeat(length);
    const step = p.procedure("Length", { [name]: "number" }, args => [p.increase(args[name]!, 3)]);
    const doc = parseXml(compile(catalog({ name: "Trial", procedures: [step.definition], records: [
      feat({ ...fixture, programs: [p.on("level", [
        step.invoke({ [name]: 4 }), p.set(p.state.value(), step.parameters[name]!),
      ])] }),
    ] })));
    const fields = { abValue: 0 };
    script(doc.one("thing").one("eval").text, "PostLevel", doc.procedures)(fields);
    expect(fields.abValue).toBe(7);
  }
  for (const length of [21, 25, 26]) {
    const name = "a".repeat(length);
    const call = p.callable("Length", { [name]: "string" });
    expect(() => generate(p.on("level", [call.invoke()]))).toThrow("procedure parameter " + name + ". Use 1 to 20");
    expect(() => script("var " + name + " as string")).toThrow();
  }
});

test("procedure calls exchange parameters and keep scratch variables private", () => {
  const rate = p.procedure("rate",{ units: "number",price: "number",title: "string" },({ units,price,title }) => {
    const raw = p.local("units");
    return [p.declare(raw),p.set(raw,p.multiply(units,3)),p.set(price,p.sum(raw,2)),p.set(title,p.format("Cost ",price))];
  });
  const xml = compile(catalog({ name: "Rates",procedures: [rate.definition],records: [feat({ ...fixture,programs: [
    p.on("level",[rate.invoke({ units: 2 }),p.set(p.state.cost,rate.parameters.price),
      rate.invoke({ units: 4 }),p.append(p.state.name,rate.parameters.title)]),
  ] })] }));
  const doc = parseXml(xml);
  const procedures = doc.procedures;
  const run = script(doc.one("thing").one("eval").text, "PostLevel", procedures);
  const fields = { gCost: 0, livename: "Ward " };
  run(fields);
  expect(fields).toEqual({ gCost: 8, livename: "Ward Cost 14" });
  expect(() => generate(p.on("level",[p.set(p.state.cost,rate.parameters.price)]))).toThrow("Unbound");
  expect(() => generate(p.on("level",[p.set(p.state.cost,p.local("unused"))]))).toThrow("Undeclared");
  expect(() => generate(p.on("level",[p.assignTag(p.hero,"bad]","x")]))).toThrow("Invalid record ID");
});

test("a two-save editor uses its own price, target, effect and slot rules", () => {
  const xml = compile(bonusItems({
    name: "Ward",author: "Example",slots: [{ slot: "shoulders",noun: "Cloak" }],
    procedures: { name: "wardName",weight: "wardWeight",warning: "wardWarn" },
    items: [{
      id: "ioWard",name: "Ward",target: "custom",label: "ability",controlPrefix: "save",component: "BaseSave",count: 2,min: 1,max: 5,
      appearance: { component: "Wondrous",type: "Wonder",school: "Abjur" },
      nameEffects: picks => [p.append(p.state.name," ward of "+picks.length+" saves")],
      layout: form => ({ ...form, width: 345, height: 190 }),
      apply: (pick,n) => [p.modify("bonus","BonResist",pick,n)],
      pricing: { base: 250,extra: 1,offSlot: 0.5,formula: (amount,base) => p.multiply(amount,base) },
      caster: { multiplier: 3,extra: 1 },required: "Choose a save",
      affinityGroup: "Save",affinity: { preferred: { Fortitude: ["shoulders"] } },checkSlot: "wardSlot",
      form: { id: "Ward",title: "Ward",template: "Saves",panel: "Configure",defaultSlot: "shoulders",excludedSlots: [] },
    }],
  }));
  expect(xml).toContain('id="save2"');
  expect(xml).not.toContain("chAbility");
  expect(xml).toContain('group="iSchool" tag="Abjur"');
  expect(xml).toContain('field[livename].text &= " ward of 2 saves"');
  expect(xml).toContain("width = 345\nheight = 190");
  expect(xml).toContain("bc = field[usrIndex].value * 250");
  expect(xml).toContain("#applybonus[BonResist, field[usrChosen2].chosen, field[usrIndex].value]");
  expect(xml).toContain("focus.tagis[Save.Fortitude]");
  expect(xml).not.toContain("usrChosen3");
  expect(xml).not.toContain("gInnaSkl");
  expect(xml.match(/call wardSlot/g)).toHaveLength(2);
  expect(xml.match(/<evalrule /g)).toHaveLength(3);
});

test("compound filters group alternatives and script indexes avoid reserved positions", () => {
  const filter = p.matchAll(p.without("Helper","Disabled"),p.matchAny(p.tagged("User","A"),p.tagged("User","B")));
  const change = p.forEachPick("Ability",[p.increase(p.numberField("abValue",p.each),1)],filter);
  const first = p.on("prepare",[change],{ index: 1 });
  const xml = generate(p.on("scaling",[change]),first);
  expect(xml).toContain('where "!Helper.Disabled & (User.A | User.B)"');
  expect(xml).toContain('phase="PostLevel" priority="10000" index="2"');
  expect(() => generate(first,first)).toThrow("duplicate script index");
  // @ts-expect-error A filter needs at least one term.
  expect(() => p.matchAny()).toThrow("Empty pick filter");
});

test("a survey shares adjustment guards and the program index space across both authoring APIs", () => {
  const value = counter();
  const sheet = compile(adjustment({
    id: "pSurvey",name: "Survey",inputs: [value],effects: [title(signed(value))],
    programs: [p.on("summary",[p.forEachThing("BaseSkill",[
      p.append(p.textField("DescAppend"),p.format(" / ",p.format(p.recordId(p.eachThing)," ",p.displayName(p.eachThing)))),
    ])],{ index: 1 })],
  }));
  expect(sheet).toContain('priority="99999999" index="2"');
  expect(sheet).toContain('priority="10000" index="1"');
  expect(sheet.match(/doneif \(field\[pIsOn\].value = 0\)/g)).toHaveLength(2);
  expect(sheet).toContain('field[DescAppend].text &= " / " & eachthing.idstring & " " & eachthing.livename');
});

test("a tracker combines fixed and native targets with a nonnumeric persistent program", () => {
  const knowledge = collectionCheck("knowledge","Knowledge",components.skills,p.tagged("Helper","SkCatKnow"));
  const target = checkGroup("library","Research",checks.initiative,knowledge,checks.initiative);
  const signal = programEffect("signal","Signal",count => [p.debug(p.format("signals ",count))]);
  const item = spellAdjustment({
    id: "pResearch",source: { name: "Research" },layout: effectPools("Book"),endWhen: "manual",
    onAdd: [signal.persistent(),{ target,effect: luck(12).consumable() }],
  });
  const xml = compile(item);
  expect(xml).toContain('foreach pick in hero from BaseSkill where "Helper.SkCatKnow"');
  expect(xml.match(/#applybonus\[BonLuck,hero.child\[Initiative\],12\]/g)).toHaveLength(1);
  expect(xml).toContain("#applybonus[BonLuck,eachpick,12]");
  expect(xml).toContain('debug "signals " & amount');
  expect(xml).toContain("Signal");
});

test("invalid script options cannot silently change timing or selection", () => {
  // docs/simulator.md, Script scope and phase IDs. Check the raw schedule
  // both at construction and after a caller modifies a program.
  for (const phase of ["Nonsense", "Levels", "Attributes"]) {
    // @ts-expect-error A raw phase must be a Classic ID.
    expect(() => p.on({ phase }, [p.stop])).toThrow(/Unknown script phase/);
    const program = p.on({phase: "Attr"}, [p.stop]);
    expect(() => generate(program)).not.toThrow();
    if (program.kind !== "run") throw Error("Expected an evaluation");
    Object.assign(program.stage, { phase });
    expect(() => generate(program)).toThrow(phase);
  }
  const stage = { phase: "First", priorty: 200 } as const;
  expect(() => generate(p.on(stage, [p.stop]))).toThrow("priorty");
  expect(() => generate(p.on({ phase: "First", priority: NaN }, [p.stop]))).toThrow("priority");
  const options = { index: 1, summry: "Check" };
  expect(() => generate(p.validate("Check", [p.present(1)], options))).toThrow("summry");
  const draw = { from: "picks", source: "BaseSkill", count: 1, replacement: false, filters: [] } as const;
  expect(() => p.sampleNative(draw, () => [])).toThrow("filters");
});

// docs/simulator.md, Script scope and phase IDs and Loop exits.
test("script iterators and exits require an enclosing loop of the right kind", () => {
  const pick = p.debug(p.recordId(p.each)), thing = p.debug(p.recordId(p.eachThing));
  const build = (...body: p.Effects) => generate(p.on("display",body));
  for (const action of [pick, p.forEachThing("BaseRace",[pick]),
    p.forEachThing("BaseRace",[p.forEachBootstrap(p.eachThing,[pick])])])
    expect(() => build(action)).toThrow(/eachpick/);
  expect(() => build(p.forEachPick("BaseAttr",[pick]),pick)).toThrow(/eachpick/);
  expect(() => build(p.forEachPick("BaseAttr",[thing]))).toThrow(/eachthing/);
  expect(() => build(p.forEachBootstrap(p.definition("rHuman"),[thing]))).toThrow(/forEachBootstrap/);
  expect(() => build(p.exitLoop)).toThrow(/enclosing loop/);
  expect(() => script("debug eachpick.idstring")).toThrow(/eachpick/);
});

test("a fixed range initializes scratch values only on paths reaching the next statement", () => {
  const index = p.local("index"), n = p.local("count");
  const set = p.set(n,7);
  const trial = (...body: p.Effects) => procedureTrial([
    p.declare(index), p.declare(n), p.range(index,1,1,body), p.set(p.state.cost,n),
  ]);
  expect(() => trial(set)).not.toThrow();
  expect(() => trial(set,p.exitLoop)).not.toThrow();
  expect(() => trial(p.when(p.present(p.state.index),[p.exitLoop]),set)).toThrow(/set count/);
  expect(() => trial(p.when(p.present(p.state.index),[set]))).toThrow(/set count/);
});

test("reserved words cannot be passed as explicit parameter or simulator variable names", () => {
  for (const name of ["Count","ACTIVATED"]) {
    const trial = p.procedure("Trial",{[name]:"number"},() => [p.stop]);
    expect(() => generate(p.on("level",[trial.invoke()]))).toThrow(/Reserved procedure parameter/);
    expect(() => script("var "+name+" as number")).toThrow(/Reserved variable/);
  }
});

test("Classic continues after break, while exitLoop skips the rest of the innermost loop", () => {
  const fields = {abValue:0};
  script("for idx = 1 to 4\nfield[abValue].value += 1\nbreak\nfield[abValue].value += 100\nnext")(fields);
  expect(fields.abValue).toBe(404);
  const index = p.local("idx"), n = p.numberField("abValue");
  const body = [p.increase(n,1),p.when(p.present(n),[p.exitLoop]),p.increase(n,100)];
  const xml = generate(p.on("display",[
    p.declare(index),p.set(n,0),p.range(index,1,4,body),p.repeatWhile(p.lt(n,10),body),
    p.range(index,1,2,[p.forEachPick("BaseAttr",body)]),
  ]));
  script(parseXml(xml).one("thing").one("eval").text)(fields);
  expect(fields.abValue).toBe(4);
});
