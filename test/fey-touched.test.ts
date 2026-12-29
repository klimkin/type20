import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import patrol from "../examples/river-patrol";
import bellwater from "../examples/bellwater";
import study from "../examples/advanced/field-study";
import { parseXml } from "../tools/xml";
import { hero } from "./simulation/expressions";
import { script, valid } from "./simulation/script";

const template = parseXml(compile(patrol)).one("thing", { id: "tmPatFey" });

test("Fey-Touched grants low-light vision once (docs/fey-touched-verification.md)", () => {
  expect(template.all("bootstrap").filter(grant => grant.attr("thing") === "raLowLight")).toHaveLength(1);
});

test("Fey-Touched permits only one user-added template on a creature", () => {
  // docs/fey-touched-verification.md: the template's picker entry disappears after one addition.
  expect(template.attr("uniqueness")).toBe("useronce");
});

test("Fey-Touched gives the published damage reduction tiers and +2 Will", () => {
  // Fey-Touched Creature, Rebuild Rules: https://www.aonprd.com/MonsterTemplates.aspx?ItemName=Fey-Touched%20Creature
  const defenses = script(template.one("eval", { phase: "PostLevel" }).text, "PostLevel");
  for (const [hitDice, reduction] of [[1, 0], [4, 0], [5, 5], [10, 5], [11, 10], [20, 10]] as const) {
    const creature = hero();
    creature.sheet = { tHitDice: hitDice, svWill: 0, svRef: 3, svFort: -1 };
    defenses({}, { hero: creature });
    expect(creature.reductions).toEqual({ xDamRdIron: reduction });
    expect(creature.sheet).toEqual({ tHitDice: hitDice, svWill: 2, svRef: 3, svFort: -1 });
  }
});

test("Fey-Touched raises challenge rating only from five Hit Dice", () => {
  // Fey-Touched Creature: CR +1 only if the base creature has five or more HD.
  const changes = template.all("arrayval").filter(value => value.attr("field") === "tmCRArray");
  for (const [dice, increase] of [[4, 0], [5, 1]] as const) {
    const applicable = changes.filter(value => Number(value.attr("index")) <= dice);
    expect(applicable.map(value => Number(value.attr("value"))).reduce((sum, value) => sum + value, 0)).toBe(increase);
  }
});

function familiarFailures(casterLevel: number, improved: boolean, firstWorldCaller: boolean) {
  const knownTags = ["CompIs.cArcFamil", "CompPower.arWizFirstWorldCa"];
  const creature = hero();
  creature.tags = ["CompIs.cArcFamil"];
  if (firstWorldCaller) creature.tags.push("CompPower.arWizFirstWorldCa");
  return template.all("prereq").filter(prereq => !valid(prereq.one("validate").text, {}, {
    hero: creature, anchor: { CompLevBas: casterLevel },
    master: { fields: {}, tags: improved ? ["HasFeat.fImpFamil"] : [] }, knownTags,
  })).map(prereq => prereq.attr("message"));
}

test("ordinary Fey-Touched familiars require both third caster level and Improved Familiar", () => {
  // Fey-Touched's 'at 3rd level'; Improved Familiar prerequisites.
  for (const casterLevel of [2, 3]) for (const improved of [false, true]) {
    expect(familiarFailures(casterLevel, improved, false)).toEqual([
      ...(casterLevel < 3 ? ["Master's caster level 3 required."] : []),
      ...(improved ? [] : ["Improved Familiar feat required."]),
    ]);
  }
});

test("First World Caller grants Fey-Touched through arcane bond at first level", () => {
  // Heroes from the Fringe p. 17, Fey Familiar. See docs/fey-touched-verification.md.
  expect(familiarFailures(1, false, true)).toEqual([]);
  expect(familiarFailures(2, true, true)).toEqual([]);
  expect(familiarFailures(3, false, true)).toEqual([]);
});

test("Fey-Touched's familiar prerequisites do not apply to other companions", () => {
  // examples/river-patrol.ts limits both prerequisites to a familiar.
  for (const prereq of template.all("prereq")) expect(valid(prereq.one("validate").text, {}, {
    hero: hero(), knownTags: ["CompIs.cArcFamil", "CompPower.arWizFirstWorldCa"],
  })).toBe(true);
});

test("Fey-Touched marks both sides of a familiar bond only", () => {
  // docs/fey-touched-verification.md and the template's familiar-only flag.
  const apply = script(template.one("eval", { phase: "First" }).text, "First");
  for (const kind of ["standalone", "companion", "familiar"]) {
    const creature = hero();
    const master = { fields: {}, tags: [] as string[] };
    const familiar = kind === "familiar";
    if (familiar) creature.tags.push("CompIs.cArcFamil");
    apply({}, { hero: creature, knownTags: ["CompIs.cArcFamil"], ...(kind === "standalone" ? {} : { master }) });
    expect(creature.tags.includes("Hero.ImpFamil")).toBe(familiar);
    expect(master.tags).toEqual(familiar ? ["Hero.ImpFamil"] : []);
  }
});

test("Fey-Touched delegates familiar resistance to the native procedure", () => {
  // docs/fey-touched-verification.md, a cat familiar at wizard levels 3 and 2.
  // Supply only the native side of the call. The template supplies srBonus.
  const familiarSR = "var srBonus as number\nsrBonus += anchor.field[CompLevBas].value\n#applysr[srBonus]";
  const resistance = script(template.one("eval", { phase: "Final" }).text, "Final",
    new Map([["MinionSR", familiarSR]]));
  for (const [level, expected] of [[3, 8], [2, 7]] as const) {
    const cat = hero();
    cat.tags = ["CompIs.cArcFamil"];
    resistance({}, { hero: cat, anchor: { CompLevBas: level }, master: { fields: {}, tags: [] } });
    expect(cat.sheet.spellResistance).toBe(expected);
  }
});

test("Bellskates scale armor, caster levels and spell resistance by their Hit Dice", () => {
  // examples/bellwater/bellskates.ts: armor and spellcasting per HD, resistanceBase 6.
  const subtype = parseXml(compile(bellwater)).one("thing", { id: "stT20Skate" });
  const initialize = script(subtype.one("eval", { phase: "First" }).text, "First");
  const resistance = script(subtype.one("eval", { phase: "PostLevel" }).text, "PostLevel");
  for (const [dice, sr] of [[3, 9], [5, 11], [9, 15]] as const) {
    const creature = hero();
    creature.races = [{ fields: { id: "race", rHitDice: dice, rAC: 0, rSpCastLev: 0 }, tags: [] }];
    creature.spells = [
      { fields: { sCL: 0 }, tags: ["Subtype.stT20Skate"] }, { fields: { sCL: 7 }, tags: [] },
    ];
    creature.abilities.xRegen = { abValue: 0 };
    creature.sheet = { skSwim: 0, skPercep: 0 };
    initialize({}, { hero: creature, knownTags: ["Subtype.stT20Skate"] });
    resistance({}, { hero: creature, level: dice });
    expect(creature.races[0]!.fields).toEqual({ id: "race", rHitDice: dice, rAC: dice, rSpCastLev: dice });
    expect(creature.spells.map(spell => spell.fields.sCL)).toEqual([dice, 7]);
    expect(creature.sheet).toEqual({ skSwim: dice, skPercep: dice, spellResistance: sr });
    expect(creature.abilities.xRegen).toEqual({ abValue: dice });
  }
});

test("Field study copies and displays every creature type from its race definition", () => {
  // examples/advanced/field-study.ts promises the type inherited from the installed record.
  const apply = script(parseXml(compile(study)).one("thing").all("eval").map(step => step.text).join("\n"));
  for (const pIsOn of [0, 1]) {
    const tags: string[] = [];
    const fields = { pIsOn, livename: "" };
    apply(fields, { tags, definitions: { rmLeopard: {
      fields: { name: "Leopard" }, tags: ["HasType.tpAnimal", "HasType.tpMagBeast", "Helper.Obsolete"],
    } }, tagNames: { "HasType.tpAnimal": "Animal", "HasType.tpMagBeast": "Magical Beast" } });
    expect(tags).toEqual(["HasType.tpAnimal", "HasType.tpMagBeast"]);
    expect(fields.livename).toBe("Study Animal/Magical Beast" + (pIsOn ? " - Leopard" : ""));
  }
});
