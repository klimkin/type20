import { hero } from "./simulation/expressions";
import { parseXml } from "../tools/xml";
import { script } from "./simulation/script";
import { adjustments } from "./simulation/adjustments";
import wild from "../examples/wild-watch";
import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { adjustment, checks, catalog, components, creatureTypes, effectPools, effectTarget, draw, drawRaces, morale, spellAdjustment, where, wondrousItem } from "type20/pf1";
import { compile } from "type20/herolab";

const xml = (...effects: p.Effect[]) => compile(adjustment({
  id: "pSupplies",name: "Supplies",programs: [p.on("level",effects)],
}));

test("named fields allocate disjoint ranges and validate before updating a saved value", () => {
  const supply = p.allocate("S2",{ arrows: p.digits(2,4),mode: p.flags("AB"),oil: p.digits() });
  const { arrows,mode,oil } = supply.fields;
  expect(supply.empty).toBe("S244A0");
  const script = xml(p.allowEdits,supply.init,...supply.verify,oil.put(0,arrows.at(1)),mode.put(0,"B"));
  const apply = adjustments(script);
  for (const [Notes, expected] of [["", "S244B4"], ["S216A9", "S216B6"], ["S216X9", "S216X9"]] as const) {
    const fields = { pIsOn: 1, Notes: String(Notes) };
    apply("pSupplies", fields);
    expect(fields.Notes).toBe(expected);
  }
  expect(() => mode.put(0,"X")).toThrow("saved value");
  expect(() => arrows.put(0,10)).toThrow("saved value");
  expect(() => p.allocate("S2",{ total: p.digits(63) })).toThrow("layout");
  // @ts-expect-error A status cell cannot be used as a counter.
  p.increase(p.state.cost,mode.at());
});

test("indexed fields can be grouped, summed and addressed by a runtime key", () => {
  const records = [{ kind: "water",cost: 1 },{ kind: "fuel",cost: 5 },{ kind: "water",cost: 2 }];
  const buckets = p.groups(records,r => r.kind);
  expect(buckets.map(b => b.items.length)).toEqual([2,1]);
  const stock = p.indexed(p.state.notes,3,1,2);
  const effects = p.lookup(p.state.name,buckets,b => b.id,b => [p.set(p.state.value(2),p.sum(...b.items.map(r => r.cost)))]);
  const script = xml(...stock.total(p.state.value(),entry => p.digit(entry)),...effects);
  const apply = adjustments(script);
  for (const [name, expected] of [["water", 3], ["fuel", 5]] as const) {
    const fields = { pIsOn: 1, Notes: "S2164", livename: name, abValue: 0, abValue2: 0 };
    apply("pSupplies", fields);
    expect(fields.abValue).toBe(11);
    expect(fields.abValue2).toBe(expected);
  }
  expect(() => stock.at(3)).toThrow("outside");
  expect(() => p.lookup("a",records,r => r.kind,() => [])).toThrow("Duplicate lookup");
});

test("a resource can initialize, reset and spend two units on deactivation", () => {
  const used = p.numberField("trkUsed"),remaining = p.state.value(),active = p.state.value(2);
  const script = xml(
    ...p.initializeOrReset({ fresh: p.absent(p.length(p.state.notes)),
      initialize: [p.set(used,0)],reset: { skipWhen: p.absent(p.state.index) } }),
    ...p.lifecycle({
      requested: p.present(p.numberField("abilActive")),active: p.present(active),idle: p.absent(active),
      canActivate: [p.atLeast(remaining,2)],activate: [p.set(active,1)],
      deactivate: [p.set(active,0),...p.spend(used,remaining,2)],
    }),
  );
  expect(script).toContain("doneif (state.isload <> 0)\nfield[trkUsed].value = 0");
  expect(script).toContain("if (field[abValue].value >= 2) then");
  expect(script).toContain("elseif (field[abValue2].value <> 0) then");
  expect(script).toContain("field[trkUsed].value += 2");
  expect(script).toContain("field[abValue].value -= 2");
});

test("pooled effects can reach new picks through their component", () => {
  const target = effectTarget("W","Worn gear",(_,stacks) => [
    p.forEachPick(where(components.armor,{ type: "armor",group: "Helper",tag: "Equipped" }),[p.increase(p.numberField("Bonus",p.each),stacks)]),
  ]);
  const script = compile(spellAdjustment({ id: "pGear",source: { name: "Gear" },
    layout: effectPools("Gr"),endWhen: "manual",
    onAdd: [{ target,effect: morale(1).consumable() },{ target,effect: morale(2).persistent() }],
  }));
  expect(script).toContain('foreach pick in hero from BaseArmor where "Helper.Equipped"');
  expect(script).toContain("eachpick.field[Bonus].value += amount");
  expect(script).toContain("eachpick.field[Bonus].value += 1");
});

test("a separate supplies editor uses named fields for repeated controls and a confirmed reset", () => {
  const stock = p.allocate("S1",{ stores: p.digits(2),mode: p.flags("AB") });
  const editor: p.Editor = {
    prefix: "Pack",title: "Supplies",width: 300,height: 130,
    content: [
      p.place({ kind: "toggle",id: "edit",label: "Manage",bind: p.state.adjustment },10,5,100),
      ...["Water","Food"].flatMap((name,i) => [
        p.place({ kind: "caption",id: name,text: name },10,35+30*i,70),
        ...stock.buttons("stores",i,6,name).map((button,j) => p.place(button,100+40*j,35+30*i,30,p.state.adjustment)),
      ]),
      p.place({ kind: "button",id: "clear",label: "Clear",confirm: "Reset supplies?",actions: [stock.reset] },10,100,60),
    ],
  };
  const build = (editor: p.Editor) => compile(adjustment({ id: "pPack",name: "Backpack",editor }));
  const script = build(editor);
  expect(script).toContain('confirm="Reset supplies?"');
  expect(script).toContain('field[Notes].text = "S100A"');
  expect(script).toContain("portal[incFood].visible = field[pAdjust].value");
  expect(script).toContain("left(field[Notes].text,3) & amount & right(field[Notes].text,1)");
  expect(() => build({ ...editor,content: [...editor.content,...editor.content] })).toThrow("Duplicate control");
});

test("sampling more indexes than the population requires replacement", () => {
  const options = { size: 2,count: 5,replacement: true };
  const run = adjustments(xml(...p.sample(options,i => [p.increase(p.state.value(),i)])));
  const fields = { pIsOn: 1, abValue: 0 };
  run("pSupplies", fields, { random: limit => limit - 1 });
  expect(fields.abValue).toBe(5);
  expect(() => p.sample({ ...options,replacement: false },() => [])).toThrow("sample count");
});

test("tracker hooks can update other entities and query installed definitions", () => {
  const script = compile(spellAdjustment({
    id: "pCamp",source: { name: "Camp" },endWhen: "manual",
    layout: effectPools("Camp",{
      title: "Camp duties",reroll: true,
      onActivate: slot => [p.set(p.state.value(),slot)],
      onSpend: () => [p.increase(p.numberField("trkUsed",p.find("tRations")),1)],
      onReset: [p.forEachThing(components.races,[p.set(p.state.text(2),p.recordId(p.eachThing))],p.tagged("RaceType","NPC"))],
    }),
    onAdd: draw([1,2],1,{ replacement: false }).map(n => ({
      target: { key: "S",label: "Skills",picks: ["AllSkills"] },effect: morale(n).consumable(),
    })),
  }));
  expect(script).toContain('name="Camp duties"');
  expect(script).toContain("field[abValue].value = slot");
  expect(script).toContain("hero.childfound[tRations].field[trkUsed].value += 1");
  expect(script).toContain('foreach thing in BaseRace where "RaceType.NPC"');
  const alt = p.allocate("T1",{ counters: p.digits(3) },p.state.savedText("usrData"),5);
  expect(xml(p.allowEdits,alt.init)).toContain('field[usrData].text = "T1000"');
});

test("a custom counter alphabet uses the same representation for scripts and controls", () => {
  const codec = p.counterCodec("0123456789ABCDEF");
  const inventory = p.allocate("I1",{ stock: codec.segment(2,15) },p.state.savedText("usrData"),4);
  expect(inventory.empty).toBe("I1FF");
  expect(xml(p.allowEdits,inventory.fields.stock.put(1,12))).toContain('mid("0123456789ABCDEF",entry,1)');
  expect(() => inventory.fields.stock.put(1,16)).toThrow("saved value");
  expect(() => inventory.buttons("stock",0,16,"a")).toThrow("limit");
  expect(() => p.counterCodec("011")).toThrow("alphabet");
});

test("a single race type can draw by size with replacement and no trace", () => {
  const options = { count: 2, replacement: true };
  const draw = drawRaces({ ...options, types: [creatureTypes.magicalBeast], sizes: ["small","large"] });
  const row = { target: checks.attack, effect: morale(1).consumable() };
  const script = compile(spellAdjustment({
    id: "pTracks", source: { name: "Tracks" }, endWhen: "manual",
    onAdd: draw.classify({ magicalBeast: row }),
  }));
  expect(script).toContain('where "HasType.tpMagBeast & (RaceSize.Small11 | RaceSize.Large1) & !component.BaseComp & !Helper.Obsolete"');
  expect(script).toContain("if (eligible < 1) then");
  expect(script).not.toContain("eachthing.idstring");
  // @ts-expect-error A race draw requires a type.
  expect(() => drawRaces({ ...options, types: [] })).toThrow("distinct race types");
  expect(() => drawRaces({ ...options, types: [creatureTypes.animal,creatureTypes.animal] })).toThrow("distinct race types");
  // @ts-expect-error Each requested type must have an outcome.
  expect(() => draw.classify({ animal: row })).toThrow("Missing race outcome");
});

test("native drawers visit installed records, respect ownership, and can include repeated picks", () => {
  const script = compile(wild);
  expect(script.match(/foreach thing in BaseRace where/g)).toHaveLength(2);
  expect(script).toContain('where "(HasType.tpAnimal | HasType.tpMagBeast) & !component.BaseComp & !Helper.Obsolete"');
  expect(script).toContain("if (eligible < 3) then");
  expect(script).toContain("if (pos(selected,token) = -1) then");
  expect(script).toContain("if (eachthing.tagis[HasType.tpAnimal] <> 0) then");
  expect(script).not.toContain("rmDiTiger");
  const picks = xml(...p.sampleNative({
    from: "picks",source: "BaseWep",count: 5,replacement: true,filter: p.tagged("Helper","Equipped"),
  },weapon => [p.increase(p.numberField("Bonus",weapon),1)]));
  expect(picks).toContain("if (eligible < 1) then");
  expect(picks).toContain('foreach pick in hero from BaseWep where "Helper.Equipped"');
  expect(picks).toContain("eachpick.field[Bonus].value += 1");
  expect(picks).not.toContain("pos(selected");
  expect(xml(...p.sample({ count: 5,size: 180,replacement: false },i => [p.set(p.state.value(),i)])))
    .toContain("for ordinal = 0 to 179");
});

// docs/simulator.md: Classic rejects reserved declarations, even inside a procedure.
test("reserved names are renamed for locals and refused for named parameters", () => {
  for (const name of ["Activated", "count", "COUNT"]) {
    const value = p.local(name);
    const source = xml(p.declare(value),p.set(value,7),p.set(p.state.value(),value));
    expect(source).not.toMatch(/var (activated|count) as/i);
    const fields = {pIsOn:1,abValue:0};
    adjustments(source)("pSupplies",fields);
    expect(fields.abValue).toBe(7);
    expect(() => xml(p.callable("SetBonus",{[name]:"number"}).bind)).toThrow("procedure parameter");
  }
});

// docs/dsl.md, Sampling. Explore every random branch with its probability,
// without assuming how many draws the sampler makes or their ranges.
test("samplePick gives each eligible weapon an equal chance and skips empty sets", () => {
  const apply = adjustments(xml(...p.samplePick(components.weapons,
    pick => [p.increase(p.numberField("Bonus", pick), 1)], p.tagged("Helper", "Keen"))));
  for (const count of [0, 1, 3]) {
    const probabilities = Array<number>(count).fill(0);
    function visit(prefix: number[], probability: number) {
      const character = hero();
      character.weapons = Array.from({ length: count + 1 }, (_, i) =>
        ({ fields: { Bonus: 0 }, tags: i === 0 ? [] : ["Helper.Keen"] }));
      let call = 0;
      apply("pSupplies", { pIsOn: 1 }, { hero: character, random: limit => {
        if (call < prefix.length) return prefix[call++]!;
        expect(limit).toBeGreaterThan(0);
        probability /= limit;
        for (let i = 1; i < limit; i++) visit([...prefix, i], probability);
        prefix.push(0);
        call++;
        return 0;
      } });
      const [excluded, ...eligible] = character.weapons.map(w => Number(w.fields.Bonus));
      expect(excluded).toBe(0);
      expect(eligible.filter(Boolean)).toEqual(count ? [1] : []);
      eligible.forEach((bonus, i) => { probabilities[i] = probabilities[i]! + probability * bonus });
    }
    visit([], 1);
    for (const chance of probabilities) expect(chance).toBeCloseTo(1 / count, 12);
  }
});

test("a saved index selects a complete two-character cell at runtime", () => {
  // docs/dsl.md, Collections. The index counts cells, even after a header.
  const cells = p.indexed(p.state.notes, 3, 2, 1);
  const run = adjustments(xml(p.set(p.state.text(), cells.at(p.state.index))));
  for (const [usrIndex, expected] of ["A1", "B2", "C3"].entries()) {
    const fields = { pIsOn: 1, Notes: "!A1B2C3", usrIndex, abText: "" };
    run("pSupplies", fields);
    expect(fields.abText).toBe(expected);
  }
});

// Source: docs/dsl.md, saved cells retain their neighbors when one is replaced.
test("indexed saved cells read and replace the first middle and last cell at widths one and two", () => {
  for (const width of [1, 2]) {
    const before = width === 1 ? "ABC" : "AABBCC", replacement = "X".repeat(width);
    for (let index = 0; index < 3; index++) {
      const cells = p.indexed(p.state.notes, 3, width);
      const writes = Array.from({ length: width }, (_, offset) => p.replaceCell(p.state.notes, before.length, index * width + offset, "X"));
      const apply = adjustments(xml(p.set(p.state.text(), cells.at(index)), p.allowEdits, ...writes));
      const fields = { pIsOn: 1, Notes: before, abText: "" };
      apply("pSupplies", fields);
      expect(fields.abText).toBe(before.slice(index * width, (index + 1) * width));
      expect(fields.Notes).toBe(before.slice(0, index * width) + replacement + before.slice((index + 1) * width));
    }
  }
});

// Source: docs/trackers.md, saved counters are independent decimal values.
test("three counter buttons preserve their neighbors and stop at zero and nine", () => {
  const rule = adjustment({ id: "pStores", name: "Stores", editor: { prefix: "Store", labels: ["Food", "Water", "Oil"] } });
  const doc = parseXml(compile(rule)), portals = doc.all("template")[0]!.all("portal");
  const procedures = doc.procedures;
  for (let index = 0; index < 3; index++) {
    const fields = { Notes: "C1444" };
    const click = (prefix: string) => script(portals.find(portal => portal.attr("id") === prefix + index)!.one("action").one("trigger").text, "Trigger",procedures)(fields);
    for (let n = 0; n < 12; n++) click("inc");
    expect(fields.Notes).toBe("C1" + [4, 4, 4].map((v, i) => i === index ? 9 : v).join(""));
    for (let n = 0; n < 12; n++) click("dec");
    expect(fields.Notes).toBe("C1" + [4, 4, 4].map((v, i) => i === index ? 0 : v).join(""));
  }
});

// Source: docs/dsl.md, named state bindings keep each native field independent.
test("second and third value text and skill slots keep their own fields", () => {
  const rule = wondrousItem({ id: "ioState", name: "State bindings", slot: "neck", programs: [p.on("level", [
    p.set(p.state.value(), 11), p.set(p.state.value(2), 22), p.set(p.state.value(3), 33),
    p.set(p.state.text(), "first"), p.set(p.state.text(2), "second"), p.set(p.state.text(3), "third"),
    p.set(p.numberField("Bonus", p.state.skill(2).chosen), 2),
    p.set(p.numberField("Bonus", p.state.skill(3).chosen), 3),
  ])] });
  const fields = { abValue: 0, abValue2: 0, abValue3: 0, abText: "", abText2: "", abText3: "" };
  const skills = { gInnaSkl1: { Bonus: 1 }, gInnaSkl2: { Bonus: 0 }, gInnaSkl3: { Bonus: 0 } };
  adjustments(compile(catalog({name:"State bindings",records:[rule]})))("ioState", fields, { skills });
  expect(fields).toEqual({ abValue: 11, abValue2: 22, abValue3: 33, abText: "first", abText2: "second", abText3: "third" });
  expect(skills).toEqual({ gInnaSkl1: { Bonus: 1 }, gInnaSkl2: { Bonus: 2 }, gInnaSkl3: { Bonus: 3 } });
});

// Source: docs/dsl.md, dependent counter limits preserve a minimum and a shared cap.
test("allocated counter controls support a dynamic floor and a shared increase guard", () => {
  const inventory = p.allocate("S1", { stock: p.digits(2, 1) });
  const stock = inventory.fields.stock;
  // @ts-expect-error Direct builds must reject misspelled dependent limits.
  expect(() => inventory.buttons("stock", 0, 9, "bad", { minimums: 1 })).toThrow("minimums");
  const content = [0, 1].flatMap(index => inventory.buttons("stock", index, 9, String(index), {
    minimum: 1, canIncrease: p.lt(p.sum(stock.at(0), stock.at(1)), 3),
  }).map((button, j) => p.place(button, 10 + 40 * j, 10 + 30 * index, 30)));
  const doc = parseXml(compile(adjustment({ id: "pStock", name: "Stock",
    editor: { prefix: "Stock", title: "Stock", width: 150, height: 90, content },
  })));
  const portals = doc.all("template")[0]!.all("portal");
  const fields = { Notes: "" };
  const click = (id: string) => script(portals.find(portal => portal.attr("id") === id)!.one("action").one("trigger").text, "Trigger")(fields);
  click("inc0");
  expect(fields.Notes).toBe("S121");
  click("inc1");
  expect(fields.Notes).toBe("S121");
  click("dec0");
  expect(fields.Notes).toBe("S111");
  click("dec0");
  expect(fields.Notes).toBe("S111");
});

// Source: docs/simulator.md, Classic refused the first stricter-validation probes.
test("pool validation avoids the decoded-counter comparison rejected by Classic", () => {
  const award = { target: checks.will, effect: morale(1).consumable() };
  const output = compile(spellAdjustment({ id: "pValid", source: { name: "Validation" }, endWhen: "manual",
    layout: effectPools("Valid"), onAdd: [award, award],
  }));
  expect(output).not.toMatch(/(?:>|<|>=|<=) \(asc\(mid/);
});
