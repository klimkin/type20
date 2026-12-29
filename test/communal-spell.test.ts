import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import communal from "../examples/communal-spell";
import { parseXml } from "../tools/xml";
import { granted } from "./simulation/adjustments";
import { script, valid } from "./simulation/script";

const catalog = parseXml(compile(communal));
const modifier = catalog.one("thing", { compset: "Metamagic" });

// The prepared entry must explain the house rule without hiding the base spell.
test("Communal Protection from Good keeps its exact title and explains how to share time", () => {
  const carrier = { livename: "Communal protection from good", CustDesc: "Original protection effects." };
  const siblings = [{ fields: { name: "Protection from Good" }, tags: ["component.BaseSpell"] }];
  for (const evaluation of modifier.all("eval")) script(evaluation.text)({}, { carrier, siblings });
  expect(carrier.livename).toBe("Communal Protection from Good");
  expect(carrier.CustDesc).toContain("willing recipients");
  expect(carrier.CustDesc).not.toContain("Example");
  expect(carrier.CustDesc).toEndWith("Original protection effects.");
  // The modifier summary appeared as a second explanation on Protection
  // from Spores. Keep the summary on the feat alone (docs/metamagic.md).
  expect(modifier.attributes.summary).toBeUndefined();
  expect(catalog.one("thing", { compset: "Feat" }).attr("summary")).toContain("duration");
});

function eligible(classes: string[], caster: string, range: string, ...durations: string[]) {
  const required = modifier.one("tag", { group: "MMPrereq" }).attr("tag");
  const grant = catalog.one("thing", { compset: "Mechanics" }).one("bootstrap", { thing: required });
  return granted(grant.one("containerreq").text, classes) &&
    modifier.all("exprreq").every(rule => valid("validif (" + rule.text + ")", {}, {
      carrierTags: ["SpellType." + caster], tags: ["sRange." + range, ...durations.map(d => "sDuration." + d)],
    }));
}

// Reproduce the cleric and multiclass preparation trials in docs/metamagic.md.
test("Communal Spell is free to clerics and costs one higher cleric slot", () => {
  expect(eligible(["Classes.Druid"], "cHelpDrd", "Touch", "Minute")).toBe(false);
  const both = ["Classes.Cleric", "Classes.Druid"];
  expect(eligible(both, "cHelpDrd", "Touch", "Minute")).toBe(false);
  expect(eligible(both, "cHelpClr", "Touch", "Minute")).toBe(true);
  expect(modifier.one("fieldval", { field: "mmLevel" }).attr("value")).toBe("1");
  expect(modifier.one("fieldval", { field: "mmAbbr" }).attr("value")).toBe("Communal");
});

// Communal Spell house rule in docs/metamagic.md.
test("fixed rounds and rounds per level qualify unless the spell requires concentration", () => {
  const cleric = (...durations: string[]) => eligible(["Classes.Cleric"], "cHelpClr", "Touch", ...durations);
  expect(cleric("Round")).toBe(true);
  expect(cleric("Round", "PerLevel")).toBe(true);
  expect(eligible(["Classes.Cleric"], "cHelpClr", "Personal", "Round", "PerLevel")).toBe(false);
  expect(cleric("Concent")).toBe(false);
  expect(cleric("Concent", "Round", "PerLevel")).toBe(false);
  expect(cleric("Concent", "Minute")).toBe(false);
  expect(cleric("Instant")).toBe(false);
  expect(cleric("Permanent")).toBe(false);
});
