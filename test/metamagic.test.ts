import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { catalog, classes, metamagicFeat, skills } from "type20/pf1";
import { parseXml } from "../tools/xml";
import { script, valid } from "./simulation/script";

const feat = { id: "fEcho", name: "Echo Spell" };
const modifier = { id: "mmEcho", label: "Echoing", slotIncrease: 2 };

// The game supplies a lowercased name but retains the original spell in
// the same custom spell as the power (docs/metamagic.md).
test("a modifier preserves the spell's spelling, other powers and unrelated names", () => {
  const power = metamagicFeat({ ...feat, modifier, summary: "Repeat the spell." });
  const doc = parseXml(compile(catalog({ name: "Echo", records: [power] })));
  const entry = doc.one("thing", { compset: "Metamagic" });
  expect(entry.attr("summary")).toBe("Repeat the spell.");
  const siblings = [{ fields: { name: "Bear's Endurance" }, tags: ["component.BaseSpell"] }];
  for (const [before, after] of [
    ["Echoing bear's endurance", "Echoing Bear's Endurance"],
    ["Silent echoing bear's endurance", "Silent echoing Bear's Endurance"],
    ["My preparation", "My preparation"],
  ] as const) {
    const carrier: { livename: string; CustDesc: string } = { livename: before, CustDesc: "Original spell." };
    for (const evaluation of entry.all("eval")) script(evaluation.text)({}, { carrier, siblings });
    expect(carrier).toEqual({ livename: after, CustDesc: "Original spell." });
  }
});

// Native pairing and slot contract observed in the Pathfinder editor (docs/metamagic.md).
test("each power requires its own feat and carries its own slot cost and prefix", () => {
  const records = [metamagicFeat({ ...feat, modifier }),
    metamagicFeat({ id: "fQuiet", name: "Quiet Spell", modifier: { id: "mmQuiet", label: "Quiet", slotIncrease: 0 } })];
  const doc = parseXml(compile(catalog({ name: "Powers", records })));
  expect(doc.all("thing")).toHaveLength(4);
  for (const [power, required, label, cost] of [["mmEcho", "fEcho", "Echoing", "2"], ["mmQuiet", "fQuiet", "Quiet", "0"]] as const) {
    const entry = doc.one("thing", { id: power, compset: "Metamagic" });
    const owner = entry.one("tag", { group: "MMPrereq" }).attr("tag");
    expect(owner).toBe(required);
    expect(doc.one("thing", { id: owner, compset: "Feat" }).one("tag", { group: "fCategory" }).attr("tag")).toBe("Metamagic");
    expect(entry.one("fieldval", { field: "mmLevel" }).attr("value")).toBe(cost);
    expect(entry.one("fieldval", { field: "mmAbbr" }).attr("value")).toBe(label);
    expect(entry.all("exprreq")).toHaveLength(0);
  }
});

// Resistance is on both lists. Only the parent knows how it was prepared (docs/metamagic.md).
test("a power checks the casting class separately from base spell characteristics", () => {
  const power = metamagicFeat({ ...feat, modifier: { ...modifier, castingClass: classes.cleric,
    excludePersonal: true, excludeDurations: ["instantaneous", "permanent", "concentration", "rounds"] } });
  const checks = parseXml(compile(catalog({ name: "Restricted", records: [power] })))
    .one("thing", { compset: "Metamagic" }).all("exprreq");
  function allowed(caster: string, duration: string, range = "Touch") {
    const tags = ["sClass.cHelpClr", "sClass.cHelpDrd", "sDuration." + duration, "sRange." + range];
    return checks.every(rule => valid("validif (" + rule.text + ")", {}, { carrierTags: ["SpellType." + caster], tags }));
  }
  expect(allowed("cHelpClr", "Minute")).toBe(true);
  expect(allowed("cHelpDrd", "Minute")).toBe(false);
  expect(allowed("cHelpClr", "Hour")).toBe(true);
  expect(allowed("cHelpClr", "Hour", "Personal")).toBe(false);
  for (const duration of ["Instant", "Permanent", "Concent", "Round"])
    expect(allowed("cHelpClr", duration)).toBe(false);
});

test("direct builds refuse invalid metamagic options", () => {
  for (const slotIncrease of [-1, 1.5, 10, NaN])
    expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, slotIncrease } })).toThrow(/slot increase/);
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, id: "FEcho" } })).toThrow(/separate IDs/);
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, label: " " } })).toThrow(/label/);
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, castingNote: " " } })).toThrow(/casting note/);
  // @ts-expect-error A skill cannot supply a spell slot.
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, castingClass: skills.fly } })).toThrow(/class reference/);
  // @ts-expect-error Duration names are checked in direct builds too.
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, excludeDurations: ["round"] } })).toThrow(/spell duration/);
  // @ts-expect-error A typo must not silently remove a restriction.
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, excludesPersonal: true } })).toThrow(/excludesPersonal/);
  // @ts-expect-error A metamagic feat must have a power.
  expect(() => metamagicFeat(feat)).toThrow(/modifier/);
});
