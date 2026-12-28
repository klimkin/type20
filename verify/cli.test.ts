import { $ } from "bun";
import { beforeAll, expect, test } from "bun:test";
import { pathToFileURL } from "node:url";
import { cp, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { verificationWorkspace } from "./workspace";
import { compile, companion } from "type20/herolab";
import { build } from "../src/cli";
import harrowing from "../rules/harrowing";
import beasts from "../rules/beast-shape";
import { checkProbe } from "../test/simulation/probe";

const dir = verificationWorkspace();
const file = (name: string) => join(dir, name);
const output = (name: string) => join(dir, "output", name);
const harrowingPath = output("Type20-Harrowing-DSL");

const pf1 = pathToFileURL(resolve("src/pf1/index.ts")).href;

// docs/commands.md: a consuming project can build a standalone rule.
// Stage the published files and production dependencies offline, without
// borrowing this checkout's tsconfig, devDependencies or ambient types.
test("a packaged CLI supplies its own types in an isolated project", async () => {
  const cwd = file("consumer");
  const pkg = join(cwd, "node_modules/type20");
  await cp("package.json", join(pkg, "package.json"));
  await cp("src", join(pkg, "src"), { recursive: true });
  const copied = new Set<string>();
  async function dependencies(path: string) {
    const manifest = await Bun.file(join(path, "package.json")).json();
    for (const name of Object.keys(manifest.dependencies ?? {})) {
      if (copied.has(name)) continue;
      copied.add(name);
      const dest = join(pkg, "node_modules", name);
      await cp(join("node_modules", name), dest, { recursive: true, dereference: true });
      await dependencies(dest);
    }
  }
  await dependencies(pkg);
  await Bun.write(join(cwd, "rule.ts"), `
    import { adjustment, checks, add } from "type20/pf1";
    export default adjustment({id:"pWard", name:"Ward", effects:[add(checks.will, 1)]});
  `);
  const run = await $`bun node_modules/type20/src/cli.ts rule.ts ward.user`.cwd(cwd).quiet().nothrow();
  expect(run.exitCode, run.stderr.toString()).toBe(0);
  expect(await Bun.file(join(cwd, "Type20-ward.user")).text()).toContain('id="pWard"');
}, 15000);

// Deliberately suppress static errors in these malformed fixtures to
// exercise the independent runtime checks and output preservation.
function directBuild(name: string, source: (input: string) => string) {
  const input = file(name + ".ts"), output = Bun.file(file("Type20-" + name + ".user"));
  async function run(expression: string) {
    await Bun.write(input, "// @ts-nocheck\n" + source(expression));
    return $`bun ${resolve("src/cli.ts")} ${input} ${file(name + ".user")}`.cwd(dir).quiet().nothrow();
  }
  return {
    async accept(expression: string, expected: string) {
      const result = await run(expression);
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      expect(await output.text()).toContain(expected);
    },
    async reject(expression: string, expected: string | RegExp) {
      const previous = await output.exists() ? await output.text() : undefined;
      const result = await run(expression);
      expect(result.exitCode, expression).not.toBe(0);
      const error = expect(result.stderr.toString(), expression);
      if (typeof expected === "string") error.toContain(expected);
      else error.toMatch(expected);
      if (previous === undefined) expect(await output.exists()).toBe(false);
      else expect(await output.text()).toBe(previous);
    },
  };
}

// docs/commands.md: even a late type error must prevent all rule execution.
test("build and explain check entry points and imports before executing them", async () => {
  const cwd = file("typecheck");
  const first = join(cwd, "rules/first.ts");
  const last = join(cwd, "rules/last.ts");
  const previous = join(cwd, "Type20-saved.user");
  await Bun.write(first, 'throw Error("ran a rule"); export default {};');
  await Bun.write(last, 'import { answer } from "../answer"; export default answer;');
  await Bun.write(join(cwd, "answer.ts"), 'export const answer: number = "invalid";');
  await Bun.write(previous, "previous");
  for (const args of [["build"], [last, "saved.user"], ["explain", last]]) {
    const run = await $`bun ${resolve("src/cli.ts")} ${args}`.cwd(cwd).quiet().nothrow();
    expect(run.exitCode).not.toBe(0);
    expect(run.stderr.toString()).toContain("TS2322");
    expect(run.stderr.toString()).not.toContain("ran a rule");
    expect(await Bun.file(previous).text()).toBe("previous");
  }
});

test("a single-file build rejects old catalog names before writing a file", async () => {
  const trial = directBuild("old-role", role => `import { catalog, monster } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Trial", records: [monster({
      id: "rOwl", name: "Owl", role: "${role}", alignment: "N", size: "medium",
      type: "tpAnimal", grants: [], pickName: "Owl", environment: "Forest",
      organization: "Solitary", treasure: "None", hitDice: 1, hp: 4, challenge: 1, modifiers: {},
    })] });`);
  await trial.reject("Spell", "Owl (rOwl) — Unknown monster role: Spell");
});

test("a direct build preserves the last valid creature when a field or native size is wrong", async () => {
  const trial = directBuild("monster", body => `import { catalog, monster } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Trial", records: [monster({
      id: "rOwl", name: "Owl", role: "combat", alignment: "N", type: "tpAnimal", grants: [], pickName: "Owl",
      organization: "Solitary", treasure: "None", hitDice: 1, hp: 4, challenge: 1, modifiers: {}, ${body}
    })] });`);
  await trial.accept('environment: "Forest", size: { id: "Small11" }', 'field="rEnviron" value="Forest"');
  await trial.reject('size: "small"', /Owl.*environment/);
  await trial.reject('environment: "Forest", size: { id: "Smal11" }', /Owl.*creature size.*Smal11/);
});

test("a direct build refuses an editor button with a misspelled confirmation", async () => {
  const trial = directBuild("button", key => `import { catalog, feat } from ${JSON.stringify(pf1)};
    import { program } from ${JSON.stringify(pathToFileURL(resolve("src/core.ts")).href)};
    const button = { id: "reset", kind: "button", label: "Reset", ${key}: "Erase all?", actions: [program.stop] };
    export default catalog({ name: "Trial", records: [feat({ id: "fTrial", name: "Trial",
      editor: { id: "Reset", title: "Trial", panel: "Trial", template: "Reset", width: 150, height: 50,
        rows: [{ controls: [button], top: 5, left: 5 }] }
    })] });`);
  await trial.accept("confirm", 'confirm="Erase all?"');
  await trial.reject("confrim", "Unknown option: confrim");
});

test("direct builds accept an equipment query but preserve known gear kinds", async () => {
  const trial = directBuild("belt", target => `import { catalog, components, equipment, record, wondrousItem } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Belts", records: [wondrousItem({
      id: "ioTrial", name: "Trial belt", slot: "waist", replaces: ${target},
    })] });`);
  await trial.accept('record(components.gear, "ioBelt")', 'replaces="ioBelt"');
  await trial.reject("equipment.furs", "Trial belt (ioTrial) — Expected a wondrous item replacement, received gear");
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
      `// @ts-nocheck\nexport { default } from ${JSON.stringify(source)}; export const outputName = "Trial";`);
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

test("the default build includes the Beast Shape file", async () => {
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

// docs/commands.md assigns one extension to each Hero Lab document kind.
test("explicit outputs cannot swap data and structure files", async () => {
  const structure = file("structure.ts");
  await Bun.write(structure, `export default ${JSON.stringify(companion(harrowing))} as const;`);
  const previous = Bun.file(file("Type20-held.aug"));
  await Bun.write(previous, "original");
  for (const path of ["held.aug", "held", "held.txt", "Type20-.user"])
    await expect(build("rules/harrowing.ts", file(path))).rejects.toThrow(".user");
  expect(await previous.text()).toBe("original");
  expect(await Bun.file(file("Type20-held.aug.aug")).exists()).toBe(false);
  await expect(build(structure, file("wrong.user"))).rejects.toThrow(".aug");
  expect(await build(structure, file("layout.AUG"))).toEqual([file("Type20-layout.AUG")]);
  expect(await Bun.file(file("Type20-layout.AUG")).text()).toBe(compile(companion(harrowing)!));
}, 15000);

test("probe timing, selection and reload", () => checkProbe(output("Type20-Check-DSL.user")));

test("direct builds refuse retired options and ambiguous fallbacks without replacing output", async () => {
  const trial = directBuild("invalid", expression => `import {gear, equipment, against, add, checks, adjustment, wondrousItem, channelDice, damageType, choose, hero,
      chooseRace, domains, animalTrick, thrownAttack, spellAdjustment, effectPools, luck, catalog, feat, feats, skills} from ${JSON.stringify(pf1)};
      import {modifier} from ${JSON.stringify(pathToFileURL(resolve("src/core.ts")).href)};
      const base = { id:"pTest", name:"Test" }, w = choose(hero.weapons);
      const tracker = policy => spellAdjustment({ id:base.id, source:{name:base.name}, endWhen:"manual",
        layout:effectPools("Tst",{policy}), onAdd:[{target:checks.will,effect:luck(1).consumable()}] });
      const rule = ${expression};
      export default rule.identity ? catalog({name:"Test", records:[rule]}) : rule;`);
  await trial.accept("adjustment({...base, effects:[add(checks.will, 1)]})", 'id="pTest"');
  for (const [expression, error] of [
    ['thrownAttack({...base, damage:"1x6", damageType:"piercing", critical:{ minimum:20, multiplier:2 }})', "weapon damage"],
    ['gear({...base, cost:1, weight:1, clothing:"no"})', "boolean for clothing"],
    ['gear({...base, cost:1, weight:1, merge:1})', "boolean for merge"],
    ['gear({...base, cost:-5, weight:1})', "nonnegative cost"],
    ['adjustment({...base, effects:[add(checks.wil,1)]})', "Missing target for add"],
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
  ] as const) await trial.reject(expression, error);
}, 20000);

test("direct builds reject a missing or unrelated prerequisite before writing XML", async () => {
  const trial = directBuild("prerequisite", ref => `import { catalog, feat, feats, skills, hasFeat, prerequisite } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Trial", records: [feat({ id: "fDemo", name: "Demo",
      requirements: [prerequisite("Required", hasFeat(${ref}))] })] });`);
  for (const ref of ["skills.fly", "feats.missing"]) await trial.reject(ref, "feat reference");
});

test("direct builds validate the ability used for alternate forms and poison", async () => {
  const trial = directBuild("traits", grant => `import { abilities, catalog, creatureSubtype, creatureTypes, innate, skills, spells } from ${JSON.stringify(pf1)};
    export default catalog({ name: "Forms", records: [creatureSubtype({
      id: "stFox", name: "Fox", requiresType: creatureTypes.animal, classSkills: [], grants: [${grant}],
    })] });`);
  await trial.reject('innate.alternateForm(spells.alterSelf, "a human", skills.fly)', "Expected ability reference, received skill");
  await trial.accept('innate.poison(abilities.strengthPoison, "sting", 2, 4)', 'thing="raPoiSTR"');
  await trial.reject('innate.poison(skills.fly, "sting", 2, 4)', "Expected ability reference, received skill");
});

test("direct builds refuse skill grants in adjustments and forms without replacing output", async () => {
  const forms = pathToFileURL(resolve("src/pf1/custom-forms.ts")).href;
  const trial = directBuild("shape", body => `import { adjustment, abilities, skills } from ${JSON.stringify(pf1)};
    import { creatureForm } from ${JSON.stringify(forms)};
    export default adjustment({ id: "pShape", name: "Shape", ${body} });`);
  await trial.accept("grants: [abilities.scent]", 'thing="xScent"');
  for (const body of [
    "grants: [skills.fly]",
    'profiles: [{ id: "tWing", name: "Wing", grants: [skills.fly] }]',
    'profiles: [creatureForm({ id: "tBat", name: "Bat", size: "small", speed: 20, grants: [skills.fly] })]',
  ]) await trial.reject(body, /Shape \(pShape\).*?received skill/);
});

// Source: docs/commands.md, direct builds reject bad options before replacing either file.
test("direct tracker builds preserve output when a policy selector or owner form is invalid", async () => {
  const trial = directBuild("tracker-input", expression => `import { adjustment, checks, effectPools, luck, spellAdjustment } from ${JSON.stringify(pf1)};
    import { select } from ${JSON.stringify(pathToFileURL(resolve("src/core.ts")).href)};
    const row = { target: checks.will, effect: luck(1).consumable() };
    const tracker = (options = {}) => spellAdjustment({ id: "pInput", source: { name: "Tracker input" },
      endWhen: "manual", onAdd: [row, row], layout: effectPools("Input", options) });
    export default ${expression};`);
  await trial.accept("tracker()", 'id="pInput"');
  await trial.reject("tracker({policy:{cost:0}})", /Tracker input.*cost.*0/);
  await trial.reject('spellAdjustment({id:"pInput", source:{name:"Tracker input"}, endWhen:"manual", layout:effectPools("Input"), onAdd:[{target:checks.will,effect:select([])}]})', /Tracker input.*selector/);
  await trial.reject('adjustment({id:"pInput", name:"Tracker input", editor:{prefix:"Input",labels:[]}})', /Tracker input.*labels.*\[\]/);
});

// docs/commands.md. A typo must never report success or update saved layouts.
test("tools reject unknown switches before reading or writing artifacts", async () => {
  const baseline = Bun.file("verify/fixtures/save-layouts.json");
  const before = await baseline.text();
  for (const tool of ["save-compatibility", "build-catalogs", "compare-output",
    "verify-herolab", "import-herolab"]) {
    const run = await $`bun ${resolve("tools",tool+".ts")} --wrtie`.cwd(dir).quiet().nothrow();
    expect(run.exitCode,tool).not.toBe(0);
    expect(run.stderr.toString(),tool).toMatch(/Unknown option.*--wrtie/);
    expect(run.text(),tool).not.toContain("verified");
  }
  const extra = await $`bun tools/save-compatibility.ts extra`.quiet().nothrow();
  expect(extra.exitCode).not.toBe(0);
  expect(extra.stderr.toString()).toMatch(/Unexpected argument.*extra/);
  expect(await baseline.text()).toEqual(before);
});
