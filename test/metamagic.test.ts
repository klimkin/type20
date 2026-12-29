import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { catalog, classes, classFeat, metamagicFeat, prose, skills } from "type20/pf1";
import { parseXml } from "../tools/xml";
import { granted } from "./simulation/adjustments";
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

// docs/metamagic.md, Range and duration warnings. The cleric switched
// from Divine Favor to Bestow Curse with both powers selected.
test("switching spells clears the personal warning and triggers the permanent one", () => {
  const powers = [
    metamagicFeat({ ...feat, modifier: { ...modifier, excludePersonal: true } }),
    metamagicFeat({ id: "fBrief", name: "Brief Spell", modifier: {
      id: "mmBrief", label: "Brief", slotIncrease: 0, excludeDurations: ["permanent"],
    } }),
  ];
  const entries = parseXml(compile(catalog({ name: "Cleric", records: powers })))
    .all("thing").filter(entry => entry.attr("compset") === "Metamagic");
  function warnings(...tags: string[]) {
    return entries.filter(entry => entry.all("exprreq").some(rule =>
      !valid("validif (" + rule.text + ")", {}, { tags }))).map(entry => entry.attr("name"));
  }
  expect(warnings("sRange.Personal", "sDuration.Minute")).toEqual(["Echo Spell"]);
  expect(warnings("sRange.Touch", "sDuration.Permanent")).toEqual(["Brief Spell"]);
});

// docs/metamagic.md, duration exclusions are independent. A single
// exclusion must leave every other kind of spell available.
test("each duration exclusion rejects only its own spells", () => {
  const cases = [
    ["instantaneous", "Instant"], ["permanent", "Permanent"],
    ["rounds", "Round"], ["concentration", "Concent"],
  ] as const;
  for (const [exclude, blocked] of cases) {
    const power = metamagicFeat({ ...feat, modifier: { ...modifier, excludeDurations: [exclude] } });
    const entry = parseXml(compile(catalog({ name: "Echo", records: [power] }))).one("thing", { id: modifier.id });
    const allowed = (...tags: string[]) => entry.all("exprreq").every(rule =>
      valid("validif (" + rule.text + ")", {}, { tags: tags.map(tag => "sDuration." + tag) }));
    for (const [, duration] of cases) expect(allowed(duration)).toBe(duration !== blocked);
    expect(allowed("Minute", "PerLevel")).toBe(true);
    expect(allowed("PerLevel", blocked)).toBe(false);
  }
});

// docs/metamagic.md, Grant a feat automatically. In this rule clerics
// and rogues learn Echo once, but only druid preparations can use it.
test("a shared metamagic grant and the preparing class are independent", () => {
  const power = metamagicFeat({ ...feat, modifier: { ...modifier, castingClass: classes.druid },
    sources: [{ source: "EchoBook" }] });
  const records = classFeat({ id: "mEcho", classes: [classes.rogue, classes.cleric], feat: power });
  const doc = parseXml(compile(catalog({ name: "Echo", records })));
  const entry = doc.one("thing", { compset: "Metamagic" });
  const required = entry.one("tag", { group: "MMPrereq" }).attr("tag");
  for (const thing of doc.all("thing")) expect(thing.one("usesource").attr("source")).toBe("EchoBook");
  const grants = doc.all("thing").flatMap(t => t.all("bootstrap")).filter(g => g.attr("thing") === required);
  function copies(...tags: string[]) {
    return grants.filter(g => granted(g.one("containerreq").text, tags)).length;
  }
  expect(copies("Classes.Druid")).toBe(0);
  expect(copies("Classes.Rogue", "Classes.Druid")).toBe(1);
  expect(copies("Classes.Cleric", "Classes.Druid")).toBe(1);
  expect(copies("Classes.Cleric", "Classes.Druid", "Classes.Rogue", "Classes.Rogue")).toBe(1);
  // The multiclass hero prepares the same spell from either class list.
  function preparedBy(caster: string) {
    return entry.all("exprreq").every(rule => valid("validif (" + rule.text + ")", {}, {
      tags: ["sClass.cHelpClr", "sClass.cHelpDrd"], carrierTags: ["SpellType." + caster],
    }));
  }
  expect(preparedBy("cHelpClr")).toBe(false);
  expect(preparedBy("cHelpDrd")).toBe(true);
});

// docs/metamagic.md, casting notes become script text on the prepared spell.
test("casting notes allow plain apostrophes and prose paragraphs but reject unsafe text", () => {
  function build(castingNote: string) {
    const power = metamagicFeat({ ...feat, modifier: { ...modifier, castingNote } });
    return compile(catalog({ name: "Echo", records: [power] }));
  }
  for (const note of ['Say "echo".', "Say “echo”.", "Caster’s turn", "Café", "a\\b", "a]]>b", "a\tb", "a\nb"])
    expect(() => build(note)).toThrow(/literal/i);
  const entry = parseXml(build(prose`Caster's turn.

    Repeat once.`)).one("thing", { id: modifier.id });
  const carrier = { livename: "Echoing light", CustDesc: "Original spell." };
  for (const evaluation of entry.all("eval")) script(evaluation.text)({}, { carrier, siblings: [] });
  expect(carrier.CustDesc).toBe("Caster's turn.{br}{br}Repeat once.{br}{br}Original spell.");
});

test("direct builds refuse invalid metamagic options", () => {
  expect(() => metamagicFeat({ ...feat, modifier: { ...modifier, slotIncrease: 9 } })).not.toThrow();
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
