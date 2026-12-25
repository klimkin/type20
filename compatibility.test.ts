import { expect, test } from "bun:test";
import { compile, companion } from "type20/herolab";
import { original, legacy } from "./test/fixtures/legacy";
import harrowing from "./rules/harrowing";
import examples from "./examples/adjustments";
import flanking from "./examples/flanking";

import bellwater from "./examples/bellwater";

import gear from "./examples/gear";
import shared from "./examples/shared-abilities";

test("legacy rows retain their original bytes", () => {
  const rowSha256 = "249320ae1c4454c0550aebfc1cd4e55f01c8ad9294505f7a6e7eba22f4ec10d6";
  expect(Bun.SHA256.hash(compile(legacy), "hex")).toBe(rowSha256);
});

test("P1 data and editor match the historical output ignoring indentation", () => {
  const digest = (xml: string) => Bun.SHA256.hash(xml.split("\n").map(line => line.trim()).filter(Boolean).join("\n"),"hex");
  const manual = { ...original,endWhen: "manual" as const,source: { ...harrowing.source,
    help: harrowing.source.help!.replace("Penalties stack until the last bonus is spent. Then they stop while Harrowing stays on.",
      "Penalties stack until you switch Harrowing off. Spending the last bonus leaves them in place.") } };
  expect(digest(compile(manual))).toBe("d4302f3592a5110ac7bac10f25b795a16adfdf124e7a1af083a19fe6d5959627");
  expect(digest(compile(companion(original)!))).toBe("595b0384b838bb0465d9180bac3a4b74eabcb1685554a3a8deb7b496005bc923");
});
