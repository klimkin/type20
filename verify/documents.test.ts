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
import shapes from "../examples/twilight-forms";
import { rally, styles } from "../test/fixtures/documents";
import examples from "../examples/adjustments";
import flanking from "../examples/flanking";
import patrol from "../examples/river-patrol";
import bellwater from "../examples/bellwater";
import items from "../examples/advanced/outfitter";
const dir = verificationWorkspace();

test("Outfitter numbers validations in declaration order for each item and preserves the purchase forms", () => {
  const xml = compile(items);
  const panels = parseXml(xml).all("panel").map(panel => panel.attr("name"));
  expect(panels).toContain("Outfitter ability item");
  expect(panels).toContain("Outfitter skill item");
  const checks = parseXml(xml).all("thing").map(item => item.all("evalrule"));
  expect(checks.map(rules => rules.length)).toEqual([11, 5]);
  for (const rules of checks) {
    expect(rules.map(rule => Number(rule.attributes.index ?? 1))).toEqual(rules.map((_, i) => i + 1));
  }
});

test("CLI keeps original names for install conflicts and emits linked purchase entities", async () => {
  const [a] = await buildArtifacts("examples/river-patrol.ts", join(dir, "River-Patrol.user"));
  const setting = await buildArtifacts("examples/bellwater/index.ts", join(dir, "Bellwater.user"));
  const [b,c] = await buildArtifacts("examples/advanced/outfitter.ts", join(dir, "Outfitter.user"));
  expect(a?.previousName).toBe("River Patrol.user");
  expect(a?.content).toBe(compile(patrol));
  expect(setting).toEqual([{
    path: join(dir, "Type20-Bellwater.user"), previousName: "Bellwater.user", content: compile(bellwater),
  }]);
  expect(b?.previousName).toBe("Outfitter.user");
  expect(c?.previousName).toBe("Outfitter.aug");
  expect(b?.content).toBe(compile(items));
  expect(c?.content).toBe(compile(companion([patrol,bellwater,items])!));
  for (const id of ["ioPatStat","ioPatSkill"]) expect(b?.content).toContain(`<thing id="${id}"`);
  for (const id of ["T20Outfit","T20Trade"]) {
    expect(b!.content).toContain(`<child entity="g${id}"/>`);
    expect(b!.content).toContain(`<templateref template="${id}" dynamic="yes"/>`);
    expect(c!.content).toContain(`<entity id="g${id}" form="p${id}" thingbuytemplate="BuyGeneral">`);
  }
});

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

test("untyped totals take only the highest bonus of each type", () => {
  const check = (id: string, bonus: CheckBonus) => conferredChecks({
    id, name: id, bonus, duration: "1 rd.", targets: [checks.concentration, checks.overcomeSpellResistance] });
  const generate = (...records: Parameters<typeof catalog>[0]["records"]) => compile(catalog({ name:"Fixture", records }));
  const xml = generate(check("pLuckA", luck(2)), check("pLuckB", luck(3)), check("pUnluck", luck(-2)), check("pMorale", morale(2)));
  checkStacking(xml);
  expect(xml).toContain('<tag group="Custom" tag="t20BonMorale"');
  expect(compile(patrol)).toContain("while (bonus > hero.tagcount[Custom.t20BonLuck])");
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
