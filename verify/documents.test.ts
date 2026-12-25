import { expect, test } from "bun:test";
import { join } from "node:path";
import { verificationWorkspace } from "./workspace";
import { companion, compile, dataFile } from "type20/herolab";
import { catalog, checks, conferredChecks, luck, morale, type CheckBonus } from "type20/pf1";
import { buildArtifacts } from "../src/cli";
import { verify } from "../tools/verify-herolab";
import { parseXml } from "../tools/xml";
import { adjustments, checkForms, checkAdjustments, checkStacking } from "../test/simulation/adjustments";
import { hero } from "../test/simulation/expressions";
import { duel, focused, tuned } from "../test/fixtures/adjustments";
import shapes from "../test/fixtures/forms";
import { rally, styles } from "../test/fixtures/documents";
import examples from "../examples/adjustments";
import flanking from "../examples/flanking";

import bellwater from "../examples/bellwater";

import gear from "../examples/gear";
import shared from "../examples/shared-abilities";

const dir = verificationWorkspace();

test("simulate the emitted adjustments with missing choices, disabled effects and iterative attacks", () => {
  checkAdjustments(compile([...examples, duel, focused, tuned]));
});

test("Flanking Bonus changes only the native condition and preserves existing modifiers and notes", () => {
  const xml = compile(flanking);
  expect(xml).toContain('<tag group="Helper" tag="AdjConfer"/>');
  const apply = adjustments(xml);
  for (const pIsOn of [0, 1]) {
    for (const pAdjust of [-1, 0, 2]) {
      const h = hero();
      h.sheet.Attack = 7;
      h.abilities.pstFlankin = { abValue2: 3, DescAppend: "Previous" };
      apply("pT20Flank", { pIsOn, pAdjust, pSource: "Ally" }, { hero: h });
      const signed = pAdjust < 0 ? String(pAdjust) : "+" + pAdjust;
      expect(h.abilities.pstFlankin).toEqual({
        abValue2: pIsOn ? 3 + pAdjust : 3,
        DescAppend: pIsOn ? "Previous{br}Flanking bonus " + signed + " Ally" : "Previous",
      });
      expect(h.sheet).toEqual({ Attack: 7 });
    }
  }
});

test("conferred notes follow the selected abilities and activation state", () => {
  const apply = adjustments(compile(catalog({ name: "Practice", records: [
    conferredChecks({ id: "pLift", name: "Lift", duration: "1 min.", bonus: morale(3),
      targets: [checks.ability("STR"), checks.ability("CON")] }),
    conferredChecks({ id: "pDaze", name: "Daze", duration: "1 rd.", bonus: luck(-2),
      targets: [checks.abilities] }),
  ] })));
  const notes: { target: string; text: string; source: string }[] = [];
  const lift = { pIsOn: 1, pAdjust: 3, thingname: "Lift" };
  apply("pLift", { ...lift, pIsOn: 0 }, { notes });
  apply("pLift", lift, { notes, tags: ["Helper.SpcDisable"] });
  expect(notes).toBeEmpty();
  apply("pLift", lift, { notes });
  expect(notes).toEqual(["aSTR","aCON"].map(target => ({ target, text: "+3 morale to ability checks", source: "Lift" })));
  notes.length = 0;
  apply("pDaze", { pIsOn: 1, pAdjust: -2, thingname: "Daze" }, { notes });
  expect(notes).toEqual(["aSTR","aDEX","aCON","aINT","aWIS","aCHA"].map(target =>
    ({ target, text: "-2 luck penalty to ability checks", source: "Daze" })));
});

test("form grants and armor effects survive simulation", () => {
  checkForms(compile([shapes, styles]));
});

test("round-trip data, companion files and forms in one TypeScript project", async () => {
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
  await Bun.write(companionPath, compile(companion(rally)!));
  const forms = join(dir, "Type20-forms.user");
  await Bun.write(forms, compile([shapes, styles]));
  await verify([fixture, reading, companionPath, forms]);
}, 30000);
