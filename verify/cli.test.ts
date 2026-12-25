import { $ } from "bun";
import { beforeAll, expect, test } from "bun:test";
import { symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { verificationWorkspace } from "./workspace";
import { compile, companion } from "type20/herolab";
import { checks, draw, effectPools, luck, penalty, spellAdjustment } from "type20/pf1";
import { build } from "../src/cli";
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

test("explain reads a rule without building artifacts", async () => {
  const before = [...new Bun.Glob("**/*").scanSync({ cwd: dir })].sort();
  const result = await $`bun ${resolve("src/cli.ts")} explain ${resolve("examples/gear.ts")}`.cwd(dir).quiet();
  expect(result.text()).toContain("Native enhancement bonus stacking");
  expect([...new Bun.Glob("**/*").scanSync({ cwd: dir })].sort()).toEqual(before);
});
const original = { ...harrowing, id: "pTsH9Rows", layout: { ...harrowing.layout, kind: "pools", prefix: "TsH" } } as const;
const legacy = {
  ...original,
  endWhen: "allConsumed" as const,
  source: { ...harrowing.source, help: [
    "For true neutral, replace DRAW in Duration with LG, LE, CG or CE.",
    "Crown affects attacks, the three saves, skills and initiative on the sheet.",
    "Apply other d20 checks manually. Remove after fulfillment or one day per caster level.",
  ].join(" ") },
  layout: { childPrefix: "pTsHslot", tagPrefix: "TsHrow", labelPrefix: "H" },
};
beforeAll(async () => {
  // Run the real default build with only the source rules linked into its working directory.
  await symlink(resolve("rules"), file("rules"), "junction");
  await $`bun ${resolve("src/cli.ts")} build`.cwd(dir);
  await $`bun ${resolve("src/cli.ts")} ${resolve("diagnostics/probe.ts")}`.cwd(dir);
  await Bun.write(file("Type20-legacy.user"), compile(legacy));
});

test("the CLI builds both pooled documents and the legacy row layout with a precomputed pool", async () => {
  const rowSha256 = "249320ae1c4454c0550aebfc1cd4e55f01c8ad9294505f7a6e7eba22f4ec10d6";
  const bytes = await Bun.file(harrowingPath + ".user").bytes();
  expect(new TextDecoder().decode(bytes)).toBe(compile(harrowing));
  expect(await Bun.file(harrowingPath + ".aug").text()).toBe(compile(companion(harrowing)!));
  expect(Bun.SHA256.hash(compile(legacy), "hex")).toBe(rowSha256);
});

test("the saved P1 reading and editor retain their layout and bindings", () => {
  const digest = (xml: string) => Bun.SHA256.hash(xml.split("\n").map(line => line.trim()).filter(Boolean).join("\n"),"hex");
  const manual = { ...original,endWhen: "manual" as const,source: { ...harrowing.source,
    help: harrowing.source.help!.replace("Penalties stack until the last bonus is spent. Then they stop while Harrowing stays on.",
      "Penalties stack until you switch Harrowing off. Spending the last bonus leaves them in place.") } };
  expect(digest(compile(manual))).toBe("d4302f3592a5110ac7bac10f25b795a16adfdf124e7a1af083a19fe6d5959627");
  expect(compile(harrowing)).toContain('text = "P1'+"0".repeat(18)+"R".repeat(12)+"0".repeat(12)+'"');
  expect(digest(compile(companion(original)!))).toBe("595b0384b838bb0465d9180bac3a4b74eabcb1685554a3a8deb7b496005bc923");
});

test("Harrowing has one picker entry, one parameterized ability and no storage picks", () => {
  const xml = compile(harrowing);
  expect(xml.match(/<thing [^>]*compset="InPlay"/g)).toHaveLength(1);
  expect(xml.match(/<thing [^>]*compset="Ability"/g)).toHaveLength(1);
  expect(xml.match(/<bootstrap thing="T20HaUse"/g)).toHaveLength(12);
  expect(xml.match(/<assignval field="abValue2"/g)).toHaveLength(12);
  expect(xml).not.toMatch(/T20HaEdit|T20HaC\d\d|gizmo\.child/);
  expect(xml).toContain('<child entity="T20HaEnt"/>');
});

test("the default build replaces the old Beast Shape sample in place", async () => {
  expect(await Bun.file(output("Type20-Beast-Shape.user")).text()).toBe(compile(beasts));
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
  const drill = { ...training, layout: { kind: "pools", prefix: "Drill" } } as const;
  const repeat = spellAdjustment({
    id: "pRepeat",source: { name: "Repeated choices" },endWhen: "manual",
    layout: { kind: "pools",prefix: "Rpt",view: "effects" },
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
test("native draws skip undersized catalogs and sample without replacement", () => checkNativeDraw(file("Type20-wild.user")));
