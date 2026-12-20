import { $ } from "bun";
import { beforeAll, expect, test } from "bun:test";
import { compile } from "type20/herolab";
import harrowing from "../rules/harrowing";

beforeAll(async () => {
  await $`bun src/cli.ts build`;
});

test("the CLI builds Harrowing byte for byte from TypeScript", async () => {
  const originalSha256 = "d84109826d49d4099e69b222e1010c1e1ee1a8b3625460f0751091736b1e8184";
  const bytes = await Bun.file("output/Harrowing-DSL.user").bytes();
  expect(new TextDecoder().decode(bytes)).toBe(compile(harrowing));
  expect(Bun.SHA256.hash(bytes, "hex")).toBe(originalSha256);
});

test("Harrowing, training and the display-only check pass the Hero Lab simulation", async () => {
  await $`bun src/cli.ts examples/training.ts dist/training.user`;
  await $`bun src/cli.ts examples/check.ts dist/check.user`;
  await $`python3 test/probe.py`;
});
