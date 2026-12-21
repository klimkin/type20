import { $ } from "bun";
import { expect, test } from "bun:test";
import { compile, dataFile, structureFile } from "type20/herolab";
import form from "../examples/form";
import grid from "../examples/grid";
import structure from "../examples/form-structure";
import training from "../examples/training";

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
  await Bun.write("dist/fixture.user", xml);
  await Bun.write("dist/reading.user", compile(grid));
  await Bun.write("dist/reading.aug", compile(structure));
  await $`python3 tools/verify_herolab.py dist/fixture.user dist/reading.user dist/reading.aug`;
}, 30000);

test("custom form variants link the parent, entity and panel across documents", () => {
  const aug = compile(structure);
  expect(aug).toContain('signature="Hero Lab Structure"');
  expect(aug).toContain('<entity id="gT20Read" form="pT20Read"/>');
  for (const variant of [form, grid]) {
    const user = compile(variant);
    expect(user).toContain('signature="Hero Lab Data"');
    expect(user).toContain('<child entity="gT20Read"');
    expect(user).toContain('<panel id="pT20Read" name="Type20 reading" entity="gT20Read">');
  }
});

test("document IDs are case insensitive within a kind and shared with generated rules", () => {
  const extra = dataFile("Other", [["thing", { id: "PDRILL", name: "Other", compset: "Ability" }]]);
  expect(() => compile([extra, training])).toThrow("Duplicate thing");
  expect(() => compile([training, extra])).toThrow("Duplicate thing");
  expect(() => compile(structureFile("Empty", []))).toThrow("Empty Hero Lab document");
  expect(compile([training, form])).toContain('<menu_literal field="pMode"');
});
