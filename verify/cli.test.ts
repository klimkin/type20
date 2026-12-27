import { parseXml } from "../tools/xml";
import { $ } from "bun";
import { beforeAll, expect, test } from "bun:test";
import { pathToFileURL } from "node:url";
import { symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { verificationWorkspace } from "./workspace";
import { compile, companion } from "type20/herolab";
import { checks, draw, effectPools, luck, penalty, spellAdjustment } from "type20/pf1";
import { build } from "../src/cli";
import { legacy } from "../test/fixtures/legacy";
import training from "../examples/training";
import harrowing from "../rules/harrowing";
import beasts from "../rules/beast-shape";
import { checkProbe } from "../test/simulation/probe";
import { checkRows } from "../test/simulation/rows";
import { checkHarrowing, checkSpending, checkEditing } from "../test/simulation/harrowing";
import { checkTraining, checkWards, checkReserve, checkNativeDraw } from "../test/simulation/trackers";

const dir = verificationWorkspace();
const file = (name: string) => join(dir, name);
const output = (name: string) => join(dir, "output", name);
const harrowingPath = output("Type20-Harrowing-DSL");

test("a single-file build rejects old catalog names before writing a file", async () => {
  const source = file("old-role.ts");
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  await Bun.write(source, `import { catalog, monster } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Trial", records: [monster({
      id: "rOwl", name: "Owl", role: "Spell", alignment: "N", size: "medium",
      type: "tpAnimal", grants: [], pickName: "Owl", environment: "Forest",
      organization: "Solitary", treasure: "None", hitDice: 1, hp: 4, challenge: 1, modifiers: {},
    })] });`);
  const result = await $`bun ${resolve("src/cli.ts")} ${source} ${file("old-role.user")}`.quiet().nothrow();
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain("Owl (rOwl) — Unknown monster role: Spell");
  expect(await Bun.file(file("Type20-old-role.user")).exists()).toBe(false);
});

test("direct builds accept an equipment query but preserve known gear kinds", async () => {
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  const source = file("belt.ts"), out = file("Type20-belt.user");
  const buildBelt = async (target: string) => {
    await Bun.write(source, `import { catalog, components, equipment, record, wondrousItem } from ${JSON.stringify(pf1)};
      export default catalog({ name: "Belts", records: [wondrousItem({
        id: "ioTrial", name: "Trial belt", slot: "waist", replaces: ${target},
      })] });`);
    return $`bun ${resolve("src/cli.ts")} ${source} ${out}`.quiet().nothrow();
  };
  expect((await buildBelt('record(components.gear, "ioBelt")')).exitCode).toBe(0);
  const previous = await Bun.file(out).text();
  expect(previous).toContain('replaces="ioBelt"');
  const failure = await buildBelt("equipment.furs");
  expect(failure.exitCode).not.toBe(0);
  expect(failure.stderr.toString()).toContain("Trial belt (ioTrial) — Expected a wondrous item replacement, received gear");
  expect(await Bun.file(out).text()).toBe(previous);
});

test("explain reads a rule without building artifacts", async () => {
  const before = [...new Bun.Glob("**/*").scanSync({ cwd: dir })].sort();
  const result = await $`bun ${resolve("src/cli.ts")} explain ${resolve("examples/gear.ts")}`.cwd(dir).quiet();
  expect(result.text()).toContain("Native enhancement bonus stacking");
  expect([...new Bun.Glob("**/*").scanSync({ cwd: dir })].sort()).toEqual(before);
});
beforeAll(async () => {
  // Run the real default build with only the source rules linked into its working directory.
  await symlink(resolve("rules"), file("rules"), "junction");
  await $`bun ${resolve("src/cli.ts")} build`.cwd(dir);
  await $`bun ${resolve("src/cli.ts")} ${resolve("diagnostics/probe.ts")}`.cwd(dir);
  await Bun.write(file("Type20-legacy.user"), compile(legacy));
});

test("the CLI explains usage and refuses ambiguous arguments without building", async () => {
  const cli = resolve("src/cli.ts");
  const cwd = file("usage");
  const source = resolve("examples/training.ts");
  await Bun.write(join(cwd, "Type20-sentinel.user"), "previous");
  const help = await $`bun ${cli} --help`.cwd(cwd).quiet();
  expect(help.text()).toContain("type20 explain");
  for (const args of [["biuld"], ["build", "sentinel.user"], [source, "sentinel.user", "extra"],
    ["explain", source, "extra"]]) {
    const run = await $`bun ${cli} ${args}`.cwd(cwd).quiet().nothrow();
    expect(run.exitCode).not.toBe(0);
    expect(run.stderr.toString()).toContain("Usage: type20");
  }
  expect(await Bun.file(join(cwd, "Type20-sentinel.user")).text()).toBe("previous");
});

test("a late name collision preserves the last complete pair in a batch", async () => {
  const cwd = file("batch");
  const source = pathToFileURL(resolve("examples/wards.ts")).href;
  for (const name of ["first.ts", "second.ts"]) {
    await Bun.write(join(cwd, "rules", name),
      `export { default } from ${JSON.stringify(source)}; export const outputName = "Trial";`);
  }
  const pair = ["user", "aug"].map(ext => join(cwd, "output", "Type20-Trial." + ext));
  for (const path of pair) await Bun.write(path, "previous");
  const run = await $`bun ${resolve("src/cli.ts")} build`.cwd(cwd).quiet().nothrow();
  expect(run.exitCode).not.toBe(0);
  expect(run.stderr.toString()).toContain("Duplicate output");
  for (const path of pair) expect(await Bun.file(path).text()).toBe("previous");
});

test("output comparison reports changes and missing companions without rewriting the reference", async () => {
  const previous = file("reference");
  const name = "Type20-Harrowing-DSL.user";
  await Bun.write(join(previous, name), "old output");
  const compare = () => $`bun tools/compare-output.ts ${previous} rules/harrowing.ts`.quiet();
  const report = (await compare()).text();
  expect(report).toMatch(/Changed +Type20-Harrowing-DSL.user/);
  expect(report).toMatch(/New +Type20-Harrowing-DSL.aug/);
  expect(await Bun.file(join(previous, name)).text()).toBe("old output");
  expect(await Bun.file(join(previous, "Type20-Harrowing-DSL.aug")).exists()).toBe(false);
  await Bun.write(join(previous, name), Bun.file(output(name)));
  expect((await compare()).text()).toMatch(/Unchanged +Type20-Harrowing-DSL.user/);
});

test("comparison flags a leftover companion only for the selected rule", async () => {
  const dir = file("old-training");
  const companion = join(dir, "Type20-Training-drill-DSL.aug");
  await Bun.write(companion, "old editor");
  await Bun.write(join(dir, "Unrelated.aug"), "unrelated");
  const report = (await $`bun tools/compare-output.ts ${dir} examples/training.ts`.quiet()).text();
  expect(report).toMatch(/Previous only +Type20-Training-drill-DSL.aug/);
  expect(report).not.toContain("Unrelated");
  expect(await Bun.file(companion).text()).toBe("old editor");
});

test("the CLI builds both pooled documents", async () => {
  const bytes = await Bun.file(harrowingPath + ".user").bytes();
  expect(new TextDecoder().decode(bytes)).toBe(compile(harrowing));
  expect(await Bun.file(harrowingPath + ".aug").text()).toBe(compile(companion(harrowing)!));
});

test("Harrowing has one picker entry, one parameterized ability and no storage picks", () => {
  const xml = compile(harrowing);
  expect(xml.match(/<thing [^>]*compset="InPlay"/g)).toHaveLength(1);
  expect(xml.match(/<thing [^>]*compset="Ability"/g)).toHaveLength(1);
  expect(xml.match(/<bootstrap thing="T20HaUse"/g)).toHaveLength(12);
  expect(xml.match(/<assignval field="abValue2"/g)).toHaveLength(12);
  const things = parseXml(xml).all("thing");
  expect(things.map(t => t.attr("name")).sort()).toEqual(["Harrowing", "Harrowing bonus"]);
  expect(things.flatMap(t => t.all("bootstrap")).map(b => b.attr("thing"))).toEqual(Array(12).fill("T20HaUse"));
  expect(xml).toContain('<child entity="T20HaEnt"/>');
});

test("the default build replaces the old Beast Shape sample in place", async () => {
  expect(await Bun.file(output("Type20-Beast-Shape.user")).text()).toBe(compile(beasts));
});

test("the CLI reports each written path once, including companion files", async () => {
  const result = await $`bun ${resolve("src/cli.ts")} ${resolve("rules/harrowing.ts")} ${file("pair.user")}`.quiet();
  const lines = result.text().trim().split(/\r?\n/);
  expect(lines.filter(line => /\.(aug|user)$/.test(line))).toEqual([file("Type20-pair.user"), file("Type20-pair.aug")]);
  const probe = await $`bun ${resolve("src/cli.ts")} ${resolve("diagnostics/probe.ts")} ${file("probe.user")}`.quiet();
  expect(probe.text()).toContain(file("Type20-probe.user"));
});

test("the CLI prefixes only the filename and keeps the pair together", async () => {
  const pair = ["user", "aug"].map(ext => file(`Type20-custom.${ext}`));
  expect(await build("rules/harrowing.ts", file("custom.user"))).toEqual(pair);
  expect(await build("rules/harrowing.ts", file("Type20-custom.user"))).toEqual(pair);
  expect(await build("examples/training.ts", file("training.user"))).toEqual([file("Type20-training.user")]);
});

beforeAll(async () => {
  const gift = spellAdjustment({
    id: "pT20Gift",
    source: { name: "Test conferred effect" },
    onAdd: [
      { target: checks.attack, effect: penalty(1).persistent() },
      { target: checks.attack, effect: penalty(1).persistent() },
      { target: checks.anyD20, effect: luck(2).consumable() },
      { target: checks.attack, effect: luck(1).consumable() },
    ],
    endWhen: "allConsumed",
  });
  const drill = { ...training, layout: effectPools("Drill") } as const;
  const repeat = spellAdjustment({
    id: "pRepeat",source: { name: "Repeated choices" },endWhen: "manual",
    layout: effectPools("Rpt"),
    onAdd: draw([checks.attack,checks.reflex],4,{ replacement: true })
      .map(target => ({ target,effect: luck(1).consumable() })),
  });
  await Bun.write(file("Type20-repeat.user"),compile(repeat));
  await Bun.write(file("Type20-repeat.aug"),compile(companion(repeat)!));
  await Bun.write(file("Type20-drill.user"), compile(drill));
  await Bun.write(file("Type20-drill.aug"), compile(companion(drill)!));
  await Bun.write(file("Type20-rows.user"), compile([training, { ...gift, placement: "conferred" }]));
  await build("examples/wild-watch.ts", file("wild.user"));
  await build("examples/advanced/reserve.ts", file("reserve.user"));
  await build("examples/wards.ts", file("wards.user"));
  const expiring = spellAdjustment({
    id: "pExpire",source: { name: "Expiring wards" },endWhen: "allConsumed",
    layout: effectPools("Exp",{ policy: { cost: 2,spendOn: "activate" } }),
    onAdd: [
      ...[checks.attack,checks.reflex].flatMap(target => Array.from({ length: 3 },() => ({ target,effect: luck(1).consumable() }))),
      { target: checks.initiative,effect: penalty(1).persistent() },
    ],
  });
  await Bun.write(file("Type20-expire.user"),compile(expiring));
  await Bun.write(file("Type20-expire.aug"),compile(companion(expiring)!));
});

test("probe timing, selection and reload", () => checkProbe(output("Type20-Check-DSL.user")));
test("legacy rows across 648 readings, history and independent adjustments", () =>
  checkRows(file("Type20-legacy.user"), file("Type20-rows.user")), 30000);
test("pooled Harrowing across 648 readings and reloads", () => checkHarrowing(harrowingPath), 30000);
test("spending, expiry, pause, restoration and reroll", () => checkSpending(harrowingPath));
test("manual readings, invalidated uses and personal notes", () => checkEditing(harrowingPath));
test("fixed and repeated training effects", () => checkTraining(file("Type20-drill"), file("Type20-repeat")));
test("prepaid wards charge once and expire after the last activation", () =>
  checkWards(file("Type20-wards"), file("Type20-expire")));
test("base-36 reserves survive reload", () => checkReserve(file("Type20-reserve")));
test("native draws skip undersized catalogs and sample without replacement", () => checkNativeDraw(file("Type20-wild")));

test("direct builds refuse retired options and ambiguous fallbacks without replacing output", async () => {
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  const source = file("invalid.ts");
  const out = file("Type20-invalid.user");
  await Bun.write(out, "previous build");
  for (const [expression, error] of [
    ['thrownAttack({...base, damage:"1x6", damageType:"piercing", critical:{ minimum:20, multiplier:2 }})', "weapon damage"],
    ['gear({...base, cost:1, weight:1, clothing:"no"})', "boolean for clothing"],
    ['gear({...base, cost:1, weight:1, merge:1})', "boolean for merge"],
    ['gear({...base, cost:-5, weight:1})', "nonnegative cost"],
    ['feat({...base, grant:[]})', "Unknown option: grant"],
    ['feat({...base, requirments:[]})', "Unknown option: requirments"],
    ['adjustment({...base, category:"Equipmnt", effects:[add(checks.will,1)]})', "Unknown adjustment category: Equipmnt"],
    ['adjustment({...base, placement:"Spell", effects:[add(checks.will,1)]})', "Unknown adjustment placement: Spell"],
    ['feat({...base, replaces:skills.fly})', "Test (pTest) — Expected a feat replacement, received skill"],
    ['feat({...base, replaces:feats.dodge})', "Test (pTest) — Missing replacement target"],
    ['gear({...base, cost:1, weight:1, supplements:equipment.missingOutfit, combinedNote:against("cold",add(checks.fortitude,2))})',
      "Test (pTest) — Missing supplement target"],
    ['gear({...base, cost:1, weight:1, protection: { save: checks.will }})', "Unknown option: protection"],
    ['wondrousItem({...base, slot: "neck", inputs: [choose(hero.skills)]})', "support inputs"],
    ['wondrousItem({...base, slot: "neck", effects: [channelDice("Positive",1)]})', "Unknown channel"],
    ['adjustment({...base, inputs:[w], effects:damageType(w,"piercing","Add")})', "mode add or replace"],
    ['adjustment({...base, inputs:[w], effects:damageType(w,"piercing")})', "mode add or replace"],
    ['animalTrick({...base, dc:12, requiresFeat:domains.law})', "feat reference"],
    ['chooseRace({type:["animal"]})', "Race filter — Unknown option: type"],
    ['spellAdjustment({id:base.id,source:{name:base.name},endWhen:"manual",onAdd:[{target:checks.will,' +
      'effect:modifier({key:"A",label:"Test",field:"Bonus",operation:"add",delta:1,delat:2}).persistent()}]})',
      "Unknown option: delat"],
    ['tracker({costs:2})', "Activation policy — Unknown option: costs"],
    ['wondrousItem({...base, slot:"neck", casterLevel:-1})', "Test (pTest) — Expected caster level"],
    ['tracker({concurrency:"exclusvie"})', "Unknown concurrency"],
    ['tracker({disabled:"Pause"})', "Unknown disabled"],
    ['tracker({spendOn:"start"})', "Unknown spending"],
  ] as const) {
    await Bun.write(source, `import {gear, equipment, against, add, checks, adjustment, wondrousItem, channelDice, damageType, choose, hero,
      chooseRace, domains, animalTrick, thrownAttack, spellAdjustment, effectPools, luck, catalog, feat, feats, skills} from ${JSON.stringify(pf1)};
      import {modifier} from ${JSON.stringify(pathToFileURL(resolve("src/core.ts")).href)};
      const base = { id:"pTest", name:"Test" }, w = choose(hero.weapons);
      const tracker = policy => spellAdjustment({ id:base.id, source:{name:base.name}, endWhen:"manual",
        layout:effectPools("Tst",{policy}), onAdd:[{target:checks.will,effect:luck(1).consumable()}] });
      const rule = ${expression};
      export default rule.identity ? catalog({name:"Test", records:[rule]}) : rule;`);
    const result = await $`bun ${resolve("src/cli.ts")} ${source} ${out}`.cwd(dir).quiet().nothrow();
    expect(result.exitCode, expression).not.toBe(0);
    expect(result.stderr.toString(), expression).toContain(error);
    expect(await Bun.file(out).text()).toBe("previous build");
  }
}, 15000);

test("direct builds reject a missing or unrelated prerequisite before writing XML", async () => {
  const source = file("prerequisite.ts"), out = file("Type20-prerequisite.user");
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  for (const ref of ["skills.fly", "feats.missing"]) {
    await Bun.write(source, `import { catalog, feat, feats, skills, hasFeat, prerequisite } from ${JSON.stringify(pf1)};
      export default catalog({ name: "Trial", records: [feat({ id: "fDemo", name: "Demo",
        requirements: [prerequisite("Required", hasFeat(${ref}))] })] });`);
    const result = await $`bun ${resolve("src/cli.ts")} ${source} ${out}`.quiet().nothrow();
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain("feat reference");
    expect(await Bun.file(out).exists()).toBe(false);
  }
});

test("direct builds reject a skill in place of an alternate form ability", async () => {
  const source = file("form.ts"), out = file("Type20-form.user");
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  await Bun.write(source, `import { catalog, creatureSubtype, creatureTypes, innate, skills, spells } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Forms", records: [creatureSubtype({
      id: "stFox", name: "Fox", requiresType: creatureTypes.animal, classSkills: [],
      grants: [innate.alternateForm(spells.alterSelf, "a human", skills.fly)],
    })] });`);
  const result = await $`bun ${resolve("src/cli.ts")} ${source} ${out}`.quiet().nothrow();
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain("Expected ability reference, received skill");
  expect(await Bun.file(out).exists()).toBe(false);
});

test("direct builds reject a skill used as a poison and preserve the last good file", async () => {
  const source = file("sting.ts"), out = file("Type20-sting.user");
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  const sting = async (target: string) => {
    await Bun.write(source, `import { abilities, catalog, creatureSubtype, creatureTypes, innate, skills } from ${JSON.stringify(pf1)};
      export default catalog({ name: "Sting", records: [creatureSubtype({
        id: "stTrial", name: "Trial", requiresType: creatureTypes.animal, classSkills: [],
        grants: [innate.poison(${target}, "sting", 2, 4)],
      })] });`);
    return $`bun ${resolve("src/cli.ts")} ${source} ${out}`.quiet().nothrow();
  };
  expect((await sting("abilities.strengthPoison")).exitCode).toBe(0);
  const good = await Bun.file(out).text();
  expect(good).toContain('thing="raPoiSTR"');
  for (const target of ["skills.fly"]) {
    const result = await sting(target);
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain("Expected ability reference, received skill");
    expect(await Bun.file(out).text()).toBe(good);
  }
});

test("direct builds refuse skill grants in adjustments and forms without replacing output", async () => {
  const source = file("shape.ts"), out = file("Type20-shape.user");
  const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;
  const build = async (body: string) => {
    await Bun.write(source, `import { adjustment, abilities, creatureForm, skills } from ${JSON.stringify(pf1)};
      export default adjustment({ id: "pShape", name: "Shape", ${body} });`);
    return $`bun ${resolve("src/cli.ts")} ${source} ${out}`.quiet().nothrow();
  };
  expect((await build("grants: [abilities.scent]")).exitCode).toBe(0);
  const good = await Bun.file(out).text();
  expect(good).toContain('thing="xScent"');
  for (const body of [
    "grants: [skills.fly]",
    'profiles: [{ id: "tWing", name: "Wing", grants: [skills.fly] }]',
    'profiles: [creatureForm({ id: "tBat", name: "Bat", size: "small", speed: 20, grants: [skills.fly] })]',
  ]) {
    const result = await build(body);
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toMatch(/Shape \(pShape\).*?received skill/);
    expect(await Bun.file(out).text()).toBe(good);
  }
});
