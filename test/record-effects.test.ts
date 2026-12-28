import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, add, against, armorProperty, checks, catalog, choose, classAbility, components, customMagicItem,
  damageBonus, energyResistance, feat, gear, racialAbility,
  hero, itemSpell, prerequisite, atLeast, characterLevel, circumstance, naturalArmorBonus, speedBonus, dodgeBonus,
  pickOf, plus, record, skills, senses, situational, skillBonus, weaponBonus, weaponProperty, wondrousItem,
} from "type20/pf1";

type Records = Parameters<typeof catalog>[0]["records"];
const generate = (...entries: Records) => compile(catalog({ name: "Test", records: entries }));
const rush = { id: "fRush", name: "Rush", requirements: [] };

test("a feat toggle guards every phase of its effects", () => {
  const xml = generate(feat({ ...rush, toggle: "Charging", effects: [add(checks.attack, 1), add(damageBonus, 2)] }));
  expect(xml).toContain('field="actName" value="Charging"');
  expect(xml).toContain('group="User" tag="Activation"');
  expect(xml.match(/doneif \(tagis\[Helper.FtDisable\] <> 0\)\ndoneif \(field\[abilActive\].value = 0\)/g)).toHaveLength(2);
  expect(xml).not.toContain("pIsOn");
});

test("passive effects need no checkbox and item effects require wearing the item", () => {
  const passive = generate(feat({ ...rush, effects: [add(checks.initiative, 2)] }));
  expect(passive).not.toContain("abilActive");
  expect(passive).not.toContain("Activation");
  const item = generate(wondrousItem({
    id: "ioCap", name: "Cap", slot: "head", cost: 10, toggle: true,
    effects: [add(skillBonus(pickOf(skills.perception)), 3)],
  }));
  expect(item).toContain("doneif (field[gIsEquip].value = 0)\ndoneif (field[abilActive].value = 0)");
  expect(item).not.toContain("actName");
  expect(item).toContain('group="Helper" tag="ShowSpec"');
});

test("feats reject empty toggles and undeclared inputs", () => {
  // @ts-expect-error A toggle needs effects to switch.
  expect(() => feat({ ...rush, toggle: true })).toThrow("Toggle without effects");
  expect(() => feat({ ...rush, toggle: "", effects: [add(checks.attack, 1)] })).toThrow("Empty toggle label");
  expect(() => feat({ ...rush, effects: [add(weaponBonus(choose(hero.weapons)), 1)] })).toThrow("Undeclared feat input");
});

test("every toggle builder rejects false and other invalid values even in a direct build", () => {
  const effects = [add(checks.will, 1)];
  const editor = { id: "Edit", title: "Edit", template: "Edit", panel: "Edit", width: 140, height: 80, rows: [] };
  const builders: ((toggle: true | string) => Records[number])[] = [
    toggle => feat({ ...rush, toggle, effects }),
    toggle => classAbility({ ...rush, toggle, effects }),
    toggle => racialAbility({ ...rush, toggle, effects }),
    toggle => gear({ ...rush, toggle, effects, cost: 1, weight: 1 }),
    toggle => wondrousItem({ ...rush, toggle, effects, slot: "eyes" }),
    toggle => customMagicItem({ identity: { id: rush.id, name: rush.name }, editor, toggle, effects }),
    toggle => armorProperty({ ...rush, toggle, effects: () => effects, price: { bonus: 1 } }),
    toggle => weaponProperty({ ...rush, toggle, effects: () => effects, price: { bonus: 1 } }),
  ];
  for (const build of builders) {
    for (const invalid of [false, 0, null, {}, []]) {
      // @ts-expect-error Single-file compilation does not check TypeScript types.
      expect(() => build(invalid)).toThrow(/Rush.*toggle/);
    }
    expect(() => build("   ")).toThrow("Empty toggle label");
    expect(() => build(true)).not.toThrow();
    expect(() => build("Charging")).not.toThrow();
  }
});

test("combined gear notes require a fixed contribution and a free tracker", () => {
  const spec = { id: "gCoat", name: "Coat", cost: 1, weight: 1 };
  const combinedNote = against("cold", add(checks.fortitude, 2));
  // @ts-expect-error A supplement requires a combined note.
  expect(() => gear({ ...spec, supplements: record(components.gear, "gLayer") })).toThrow("needs a combined note");
  // @ts-expect-error The combined note occupies the daily tracker.
  expect(() => gear({ ...spec, combinedNote, uses: { count: 1, per: "day" } })).toThrow("share a tracker");
  expect(() => gear({ ...spec, combinedNote: against("cold", add(checks.fortitude, abilityModifier("CHA"))) }))
    .toThrow("positive integer");
});

test("daily uses and grants work on feats, gear, wondrous items and properties", () => {
  const options = { uses: { count: 2, per: "day" }, grants: [senses.darkvision(60), energyResistance("fire", 10)] } as const;
  const item = { id: "ioLens", name: "Lens", ...options };
  for (const entry of [
    feat({ ...rush, ...options }), gear({ ...item, cost: 1, weight: 1 }),
    wondrousItem({ ...item, cost: 1, slot: "eyes" }), weaponProperty({ ...item, price: { bonus: 1 } }),
  ]) {
    const xml = generate(entry);
    expect(xml).toContain('field="trkMax" value="2"');
    expect(xml).toContain('group="Usage" tag="Day"');
    expect(xml).toContain('group="User" tag="Tracker"');
    expect(xml).toContain('<bootstrap thing="raDarkVis">');
    expect(xml).toContain('<bootstrap thing="xDamRsFire">');
    expect(xml).toContain('group="Value" tag="60"');
    expect(xml).toContain('group="Value" tag="10"');
    if (entry.component === "Gear" || entry.component === "Wondrous")
      expect(xml.match(/fieldval:gIsEquip <> 0/g)).toHaveLength(2);
  }
  expect(() => senses.blindsense(0)).toThrow("positive rating");
  expect(() => energyResistance("cold", -1)).toThrow("positive rating");
});

test("calculated uses stay independent of a feat's activation", () => {
  const xml = generate(feat({
    id: "fEcho", name: "Echo", uses: { count: plus(3, abilityModifier("CHA")), per: "day" },
    toggle: true, effects: [add(checks.will, 1)],
  }));
  const tracker = xml.match(/<eval phase="PostAttr"[^]*?<\/eval>/)![0];
  expect(tracker).toContain("field[trkMax].value += (3 + #attrmod[aCHA])");
  expect(tracker).toContain("Helper.FtDisable");
  expect(tracker).not.toContain("abilActive");
  expect(xml).toContain("field[abilActive].value = 0");
  expect(() => feat({ ...rush, uses: { count: 0, per: "day" } })).toThrow("positive use count");
});

test("equipment spells require a fixed daily count and use their own spell for information by default", () => {
  const spec = {
    id: "ioStar", name: "Star", weight: 1, cost: 10,
    grants: [itemSpell(record(components.spells, "spLight0"))],
  };
  expect(() => gear(spec)).toThrow("fixed daily");
  expect(() => gear({ ...spec, uses: { count: 2, per: "roundsPerDay" } })).toThrow("fixed daily");
  const xml = generate(gear({ ...spec, uses: { count: 3, per: "day" } }));
  expect(xml).toContain('group="SpInfo" tag="spLight0"');
  expect(xml).toContain('<assignval field="trkMax" value="3"');
  expect(xml).not.toContain('group="User" tag="Tracker"');
});

test("equipment and properties accept the same prerequisites and defense targets as feats", () => {
  const spec = {
    id: "ioSwift", name: "Swift",
    requirements: [prerequisite("Requires level 3", atLeast(characterLevel, 3))],
  };
  const effects = [add(dodgeBonus, 1), add(naturalArmorBonus, 2), add(speedBonus, 10)];
  for (const entry of [feat({ ...spec, effects }), gear({ ...spec, cost: 1, weight: 1, effects }),
    weaponProperty({ ...spec, price: { bonus: 1 }, effects: () => effects })]) {
    const xml = generate(entry);
    expect(xml).toContain("Requires level 3");
    expect(xml).toContain("hero.child[ArmorClass].field[tACDodge].value += 1");
    expect(xml).toContain("hero.child[mNatural].field[Bonus].value += 2");
    expect(xml).toContain("hero.child[Speed].field[Bonus].value += 10");
  }
});

test("Hero Lab receives situation scripts before shared requirements", () => {
  const xml = generate(feat({ ...rush, effects: [situational(pickOf(skills.perception), "At night")],
    requirements: [{ message: "Only elves", raceGroup: "Elf" }],
  }));
  expect(xml).toContain('<eval phase="Final" priority="25000"');
  expect(xml).toContain('doneif (tagis[Helper.FtDisable] <> 0)');
  expect(xml).toMatch(/<eval [^]*<\/eval>\s*<exprreq /);
});

test("omitting supplements is distinct from an unresolved gear reference", () => {
  const spec = { id: "gFur", name: "Furs", cost: 2, weight: 1 };
  const combinedNote = against("cold", add(checks.fortitude, 2));
  // @ts-expect-error A skill cannot supply an item's tracker.
  expect(() => gear({ ...spec, combinedNote, supplements: skills.fly })).toThrow("gear reference");
  for (const item of [spec, { ...spec, combinedNote }]) {
    expect(() => generate(gear(item))).not.toThrow();
    for (const supplements of [undefined, null]) {
      // @ts-expect-error Direct builds can supply an unresolved reference.
      expect(() => generate(gear({ ...item, supplements }))).toThrow("Furs (gFur) — Missing supplement target");
    }
  }
});

test("supplements can only update a matching note in either catalog order", () => {
  const outfit = record(components.gear, "gCoat");
  const common = { cost: 2, weight: 1 };
  const note = against("cold", add(checks.fortitude, 3));
  const fur = gear({ ...common, id: "gFur", name: "Fur", supplements: outfit, combinedNote: note });
  const coat = { ...common, id: "gNewCoat", name: "Coat", replaces: outfit };
  expect(() => generate(fur)).toThrow("matching combined note");
  for (const base of [gear({ ...coat, uses: { count: 2, per: "day" } }),
    ...[against("fear", add(checks.fortitude, 2)), against("cold", add(checks.will, 2)),
      against("cold", add(checks.fortitude, circumstance(2)))].map(combinedNote => gear({ ...coat, combinedNote }))]) {
    expect(() => generate(base, fur)).toThrow("matching combined note");
    expect(() => generate(fur, base)).toThrow("matching combined note");
  }
  expect(() => generate(fur, gear({ ...coat, combinedNote: note }))).not.toThrow();
});
