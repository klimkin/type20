import { expect, test } from "bun:test";
import { join } from "node:path";
import { verificationWorkspace } from "./workspace";
import { companion, compile, dataFile } from "type20/herolab";
import { catalog, conferredChecks } from "type20/pf1";
import { buildArtifacts } from "../src/cli";
import { verify } from "../tools/verify-herolab";
import { parseXml } from "../tools/xml";
import { checkForms, checkAdjustments, checkStacking } from "../test/simulation/adjustments";
import { duel, focused, tuned } from "../test/fixtures/adjustments";
import shapes from "../test/fixtures/forms";
import { rally, styles } from "../test/fixtures/documents";
import examples from "../examples/adjustments";




const dir = verificationWorkspace();

test("simulate the emitted adjustments with missing choices, disabled effects and iterative attacks", () => {
  checkAdjustments(compile([...examples, duel, focused, tuned]));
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
  const fixture = join(dir, "Type20-fixture.user");
  const reading = join(dir, "Type20-reading.user");
  const companionPath = join(dir, "Type20-reading.aug");
  await Bun.write(fixture, xml);
  await Bun.write(reading, compile(rally));
  await Bun.write(companionPath, compile(structure));
  await verify([fixture, reading, companionPath]);
}, 30000);

test("form grants and armor effects survive simulation and XML import", async () => {
  const path = join(dir, "Type20-forms.user");
  const bundle = compile([shapes, styles]);
  await Bun.write(path, bundle);
  checkForms(bundle);
  await verify([path]);
}, 30000);
