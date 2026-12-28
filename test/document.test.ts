import { rally } from "./fixtures/documents";
import { expect, test } from "bun:test";
import { program, select } from "type20/core";
import { companion, compile, dataFile, structureFile } from "type20/herolab";
import { checks, draw, effectPools, morale, spellAdjustment } from "type20/pf1";
import training from "../examples/training";

const structure = companion(rally)!;

test("missing XML attributes cannot become literal undefined values", () => {
  const file = dataFile("Trial", [
    // @ts-expect-error Simulate a missing value in an unchecked build.
    ["thing", { id: "fTrial", name: undefined, compset: "Feat" }],
  ]);
  expect(() => compile(file)).toThrow("Invalid value for thing.name");
});

test("a fixed pool rule generates one ability for duplicate bonuses and a linked editor", () => {
  const aug = compile(structure);
  const user = compile(rally);
  expect(aug).toContain('<entity id="RlyEnt" form="RlyForm"/>');
  expect(user).toContain('<child entity="RlyEnt"');
  expect(user).toContain('<checkbox field="pAdjust" message="Edit effects"/>');
  expect(user).toContain('<templateref template="RlyBody" dynamic="yes"/>');
  expect(user).toContain('portal[row1].visible = showrow');
  expect(user).not.toContain("gizmo.child");
  expect(user.match(/<thing /g)).toHaveLength(2);
  expect(user).toContain('<tag group="OthAdjCat" tag="Spell"');
  expect(compile(training)).toContain('<tag group="OthAdjCat" tag="Spell"');
  expect(user).toContain('<panel id="RlyForm" name="Rally" entity="RlyEnt">');
  expect(user).toContain("Open the wrench to review or edit effects.");
  expect(user).not.toContain("reading");
  expect(user.match(/compset="Ability"/g)).toHaveLength(1);
  expect(user).toMatch(/#applybonus\[BonMorale,\s*hero\.child\[Initiative\],/);
  expect(user).toContain("hero.child[svWill].field[Penalty].value -= amount * 2");
  expect(user).not.toContain("BonLuck");
  expect(companion(training)).toBeUndefined();
  const drill = compile({ ...training, layout: rally.layout! });
  expect(drill).toContain("hero.child[Attack].field[Penalty].value -= 2");
  expect(drill).toMatch(/#applybonus\[BonMorale,\s*hero\.child\[Initiative\],/);
});

test("sampled pools can opt into a confirmed reroll independently of expiry", () => {
  const layout = effectPools("Gift", { reroll: true });
  const target = checks.initiative;
  const user = compile(spellAdjustment({
    id: "pGift", source: { name: "Gift" }, layout, endWhen: "allConsumed",
    onAdd: draw([1, 2, 3], 2, { replacement: false }).map(n => ({ target, effect: morale(n).consumable() })),
  }));
  expect(user).toContain('buttontext="Reroll" confirm="Replace all 2 results');
  expect(user).toContain("field[Notes].text");
  expect(user.match(/<bootstrap thing="GiftUse"/g)).toHaveLength(3);
  expect(user.match(/<thing [^>]*compset="Ability"/g)).toHaveLength(1);
  expect(user).not.toContain("Opposite alignment");
  expect(user).toContain("Effects end with the last use.");
  expect(compile(rally)).not.toContain("Reroll");
  expect(() => compile({ ...rally, layout })).toThrow("Reroll needs");
});

test("a choice of tactics generates named controls independent of alignment", () => {
  const tactics = spellAdjustment({
    id: "pTactics", source: { name: "Tactics" }, layout: rally.layout!, endWhen: "manual",
    onAdd: [{ target: checks.attack, effect: select([
      { tags: [], input: "BOLD", effect: morale(2).consumable() },
      { tags: [], input: "SAFE", effect: morale(1).consumable() },
    ], "Pick a tactic", { missing: "Select a tactic", choice: "Tactic" }) }],
  });
  const user = compile(tactics);
  expect(user).toContain('buttontext="BOLD"');
  expect(user).toContain('buttontext="SAFE"');
  expect(user).toContain('@text = "Tactic"');
  expect(user).not.toContain('buttontext="Reroll"');
});

test("document IDs are case insensitive within a kind and shared with generated rules", () => {
  const extra = dataFile("Other", [["thing", { id: "PT20DRILL", name: "Other", compset: "Ability" }]]);
  expect(() => compile([extra, training])).toThrow("Duplicate thing");
  expect(() => compile([training, extra])).toThrow("Duplicate thing");
  // @ts-expect-error A structure file must contain an entity.
  expect(() => compile(structureFile("Empty", []))).toThrow("Empty Hero Lab document");
});

test("mixed layout bundles share one ordered set of sections and linked entities", () => {
  const pooledDrill = { ...training, id: "pPoolDrill", layout: effectPools("Drill") } as const;
  const bundle = compile([rally, pooledDrill, training]);
  expect(bundle.lastIndexOf("<thing ")).toBeLessThan(bundle.indexOf("<portal "));
  expect(bundle.lastIndexOf("<layout ")).toBeLessThan(bundle.indexOf("<panel "));
  expect(companion([rally, pooledDrill, training])!.entries).toHaveLength(2);
  expect(() => compile([rally, { ...pooledDrill, layout: rally.layout! }])).toThrow("Duplicate");
});

test("pool definitions reject ambiguous lifetimes and unsupported sizes", () => {
  const base = { id: "pDemo", source: { name: "Demo" }, layout: rally.layout!, endWhen: "manual" } as const;
  const effect = morale(1);
  const row = { target: checks.attack, effect: effect.consumable() };
  expect(() => compile(spellAdjustment({ ...base, onAdd: [row, { ...row, effect: effect.persistent() }] })))
    .toThrow("one lifetime");
  expect(compile(spellAdjustment({ ...base, onAdd: Array(10).fill(row) }))).toContain('"P2"');
  expect(() => compile(spellAdjustment({ ...base, onAdd: Array(36).fill(row) }))).toThrow("counter capacity");
  // Two distinct symbols can store zero or one use, never two.
  const layout = effectPools("Bin", { storage: { version: "B1", codec: program.counterCodec("01") } });
  const binary = (n: number) => spellAdjustment({ ...base, layout, onAdd: Array(n).fill(row) });
  for (const build of [compile, companion]) {
    expect(() => build(binary(1))).not.toThrow();
    expect(() => build(binary(2))).toThrow(/counter capacity/);
  }
  const four = compile(spellAdjustment({ ...base, onAdd: [1, 2, 3, 4].map(n => ({
    target: checks.will, effect: morale(n).consumable(),
  })) }));
  expect(four.match(/<bootstrap thing="RlyUse"/g)).toHaveLength(4);
});

test("a permanent aura needs no activation, usage slot or child ability", () => {
  const aura = spellAdjustment({
    id: "pAura",source: { name: "Aura" },layout: effectPools("Aura"),
    onAdd: [{ target: checks.will,effect: morale(2).persistent() }],endWhen: "manual",
  });
  expect(compile(aura)).not.toMatch(/<bootstrap|compset="Ability"|abilActive/);
  expect(compile(aura)).toMatch(/#applybonus\[BonMorale,\s*hero\.child\[svWill\],/);
  expect(() => compile({ ...aura,endWhen: "allConsumed" })).toThrow("Expiry");
  expect(() => compile(spellAdjustment({
    id: "pRows", source: { name: "Aura" }, endWhen: "allConsumed",
    onAdd: [{ target: checks.will, effect: morale(2).persistent() }],
  }))).toThrow("Expiry");
});

test("XML attributes and script text reject forbidden characters before serialization", () => {
  for (const value of ["\0", "\f", "\u001f", "\ud800", "\ufffe"]) {
    expect(() => compile(dataFile("Trial", [
      ["thing", { id: "fTrial", name: "A" + value, compset: "Feat" }],
    ]))).toThrow("Invalid XML character");
    expect(() => compile(dataFile("Trial", [
      ["procedure", { id: "tTrial" }, "text" + value],
    ]))).toThrow("Invalid XML character");
  }
  expect(compile(dataFile("Trial", [
    ["thing", { id: "fTrial", name: "🌙\tMoon\r\n", compset: "Feat" }],
  ]))).toContain("🌙&#9;Moon&#13;&#10;");
});

test("companion files reject invalid pool settings even without a primary build", () => {
  for (const [layout, reason] of [
    [effectPools("Longer"), /prefix/],
    [effectPools("Test", { policy: { cost: 4 } }), /activation cost/],
    [effectPools("Test", { storage: { version: "T1", capacity: 5 } }), /layout/],
  ] as const) {
    const input = { ...rally, layout };
    expect(() => companion(input)).toThrow(reason);
    expect(() => compile(input)).toThrow(reason);
  }
});

test("unreachable tracker hooks fail in the primary and companion builds", () => {
  for (const layout of [effectPools("Tmp", { onReset: [] }), effectPools("Tmp", { onSpend: () => [] }),
    effectPools("Tmp", { onActivate: () => [] }), effectPools("Tmp", { policy: { cost: 1 } })]) {
    const rule = spellAdjustment({ id: "pLast", source: { name: "Last" }, layout, endWhen: "manual",
      onAdd: [{ target: checks.will, effect: morale(1).persistent() }] });
    for (const build of [companion, compile]) expect(() => build(rule)).toThrow(/reroll|consumable/);
  }
});
