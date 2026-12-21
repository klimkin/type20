import { $ } from "bun";
import { beforeAll, expect, test } from "bun:test";
import { compile, companion } from "type20/herolab";
import { checks, luck, penalty, spellAdjustment } from "type20/pf1";
import training from "../examples/training";
import harrowing from "../rules/harrowing";

const legacy = {
  ...harrowing,
  endWhen: "allConsumed" as const,
  source: { ...harrowing.source, help: [
    "For true neutral, replace DRAW in Duration with LG, LE, CG or CE.",
    "Crown affects attacks, the three saves, skills and initiative on the sheet.",
    "Apply other d20 checks manually. Remove after fulfillment or one day per caster level.",
  ].join(" ") },
  layout: { childPrefix: "pTsHslot", tagPrefix: "TsHrow", labelPrefix: "H" },
};
beforeAll(async () => {
  await Bun.write("dist/legacy.user", compile(legacy));
  await $`bun src/cli.ts build`;
});

test("the CLI builds both pooled documents and the original row layout remains byte compatible", async () => {
  const originalSha256 = "d84109826d49d4099e69b222e1010c1e1ee1a8b3625460f0751091736b1e8184";
  const bytes = await Bun.file("output/Harrowing-DSL.user").bytes();
  expect(new TextDecoder().decode(bytes)).toBe(compile(harrowing));
  expect(await Bun.file("output/Harrowing-DSL.aug").text()).toBe(compile(companion(harrowing)!));
  expect(Bun.SHA256.hash(compile(legacy), "hex")).toBe(originalSha256);
});

test("the probe, row fixtures and pooled adjustment pass the Hero Lab simulation", async () => {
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
  await Bun.write("dist/drill.user", compile(drill));
  await Bun.write("dist/drill.aug", compile(companion(drill)!));
  await Bun.write("dist/rows.user", compile([training, { ...gift, placement: "conferred" }]));
  await $`bun src/cli.ts examples/probe.ts`;
  await $`python3 test/probe.py`;
  console.log("Verified output/Type20-Check-DSL.user");
});
