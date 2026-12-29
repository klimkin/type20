import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import communal from "../examples/communal-spell";
import { parseXml } from "../tools/xml";
import { granted } from "./simulation/adjustments";
import { script, valid } from "./simulation/script";

// The prepared entry must explain the house rule without hiding the base spell.
test("Communal Protection from Good keeps its exact title and explains how to share time", () => {
  const doc = parseXml(compile(communal));
  const power = doc.one("thing", { compset: "Metamagic" });
  const carrier = { livename: "Communal protection from good", CustDesc: "Original protection effects." };
  const siblings = [{ fields: { name: "Protection from Good" }, tags: ["component.BaseSpell"] }];
  for (const evaluation of power.all("eval")) script(evaluation.text)({}, { carrier, siblings });
  expect(carrier.livename).toBe("Communal Protection from Good");
  expect(carrier.CustDesc).toContain("willing recipients");
  expect(carrier.CustDesc).not.toContain("Example");
  expect(carrier.CustDesc).toEndWith("Original protection effects.");
  // The modifier summary appeared as a second explanation on Protection
  // from Spores. Keep the summary on the feat alone (docs/metamagic.md).
  expect(power.attributes.summary).toBeUndefined();
  expect(doc.one("thing", { compset: "Feat" }).attr("summary")).toContain("duration");
});

// Reproduce the cleric and multiclass preparation trials in docs/metamagic.md.
test("Communal Spell is free to clerics and costs one higher cleric slot", () => {
  const doc = parseXml(compile(communal));
  const power = doc.one("thing", { compset: "Metamagic" });
  const required = power.one("tag", { group: "MMPrereq" }).attr("tag");
  const grant = doc.one("thing", { compset: "Mechanics" }).one("bootstrap", { thing: required });
  const eligible = (classes: string[], caster: string, duration: string) =>
    granted(grant.one("containerreq").text, classes) &&
    power.all("exprreq").every(rule => valid("validif (" + rule.text + ")", {}, {
      carrierTags: ["SpellType." + caster], tags: ["sDuration." + duration, "sRange.Touch"],
    }));

  expect(eligible(["Classes.Druid"], "cHelpDrd", "Minute")).toBe(false);
  const both = ["Classes.Cleric", "Classes.Druid"];
  expect(eligible(both, "cHelpDrd", "Minute")).toBe(false);
  expect(eligible(both, "cHelpClr", "Minute")).toBe(true);
  expect(eligible(both, "cHelpClr", "Instant")).toBe(false);
  expect(power.one("fieldval", { field: "mmLevel" }).attr("value")).toBe("1");
  expect(power.one("fieldval", { field: "mmAbbr" }).attr("value")).toBe("Communal");
});
