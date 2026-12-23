import { verify } from "../tools/verify-herolab";
import { expect, test } from "bun:test";
import { select, transferLegacyPools } from "type20/core";
import { companion, compile, dataFile, structureFile } from "type20/herolab";
import { checks, drawOnce, morale, penalty, spellAdjustment } from "type20/pf1";
import training from "../examples/training";

const rally = spellAdjustment({
  id: "pRally", source: { name: "Rally" }, layout: { kind: "pools", prefix: "Rly", view: "effects" },
  onAdd: [
    { target: checks.initiative, effect: morale(3).consumable() },
    { target: checks.initiative, effect: morale(3).consumable() },
    { target: checks.will, effect: penalty(2).persistent() },
  ],
  endWhen: "manual",
});
const structure = companion(rally)!;

test("data preserves repeated fields, script text and timing dependencies through import", async () => {
  const input = dataFile("Fixture", [
    ["procedure", { id: "t20Demo" }, 'debug "A ]]> B"'],
    ["thing", { id: "t20Demo", name: 'Élan & "Luck"\n<2>', compset: "Ability" },
      ["tag", { group: "Helper", tag: "ShowSpec" }],
      ["tag", { group: "Helper", tag: "SpecUp" }],
      ["eval", { phase: "First", priority: 50 }, "call t20Demo",
        ["after", { name: "Prepare" }], ["before", { name: "Finish" }]],
    ],
  ]);
  const xml = compile(input);
  expect(xml).toContain('Élan &amp; &quot;Luck&quot;&#10;&lt;2&gt;');
  expect(xml).toContain("]]]]><![CDATA[>");
  expect(xml.indexOf("ShowSpec")).toBeLessThan(xml.indexOf("SpecUp"));
  await Bun.write("dist/Type20-fixture.user", xml);
  await Bun.write("dist/Type20-reading.user", compile(rally));
  await Bun.write("dist/Type20-reading.aug", compile(structure));
  await verify(["dist/Type20-fixture.user", "dist/Type20-reading.user", "dist/Type20-reading.aug"]);
}, 30000);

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
  const grid = compile({ ...rally, layout: { kind: "pools", prefix: "Rly" } });
  expect(grid).not.toContain("<checkbox");
  expect(user).toContain('<panel id="RlyForm" name="Rally reading" entity="RlyEnt">');
  expect(user.match(/compset="Ability"/g)).toHaveLength(1);
  expect(user).toContain("#applybonus[BonMorale,hero.child[Initiative],bonus]");
  expect(user).toContain("hero.child[svWill].field[Penalty].value -= amount * 2");
  expect(user).not.toContain("BonLuck");
  expect(companion(training)).toBeUndefined();
  const drill = compile({ ...training, layout: rally.layout! });
  expect(drill).toContain("hero.child[Attack].field[Penalty].value -= 2");
  expect(drill).toContain("#applybonus[BonMorale,hero.child[Initiative],bonus]");
});

test("only a transfer build reads the old counter and controller picks", () => {
  const legacy = compile(transferLegacyPools(rally));
  expect(legacy).toContain("gizmo.child[RlyEdit].field[pDuration].text");
  expect(legacy).toContain("gizmo.child[RlyC10].field[pAdjust].value");
  expect(legacy).toContain("doneif (length(field[Notes].text) <> 0)");
  expect(compile(rally)).not.toContain("RlyEdit");
  expect(() => transferLegacyPools(training)).toThrow("pooled");
});

test("sampled pools can opt into a confirmed reroll independently of expiry", () => {
  const layout = { kind: "pools", prefix: "Gift", view: "effects", reroll: true } as const;
  const target = checks.initiative;
  const user = compile(spellAdjustment({
    id: "pGift", source: { name: "Gift" }, layout, endWhen: "allConsumed",
    onAdd: drawOnce([1, 2, 3], 2).map(n => ({ target, effect: morale(n).consumable() })),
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
  expect(() => compile(structureFile("Empty", []))).toThrow("Empty Hero Lab document");
});

test("mixed layout bundles share one ordered set of sections and linked entities", () => {
  const pooledDrill = { ...training, id: "pPoolDrill", layout: { kind: "pools", prefix: "Drill" } } as const;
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
  const four = compile(spellAdjustment({ ...base, onAdd: [1, 2, 3, 4].map(n => ({
    target: checks.will, effect: morale(n).consumable(),
  })) }));
  expect(four.match(/<bootstrap thing="RlyUse"/g)).toHaveLength(4);
});

test("a permanent aura needs no activation, usage slot or child ability", () => {
  const aura = spellAdjustment({
    id: "pAura",source: { name: "Aura" },layout: { kind: "pools",prefix: "Aura",view: "effects" },
    onAdd: [{ target: checks.will,effect: morale(2).persistent() }],endWhen: "manual",
  });
  expect(compile(aura)).not.toMatch(/<bootstrap|compset="Ability"|abilActive/);
  expect(compile(aura)).toContain("#applybonus[BonMorale,hero.child[svWill],bonus]");
  expect(() => compile({ ...aura,endWhen: "allConsumed" })).toThrow("Expiry");
});
