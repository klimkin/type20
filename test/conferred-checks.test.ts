import { expect, test } from "bun:test";
import { pathfinder } from "./simulation/pathfinder";
import { compile } from "type20/herolab";
import { add, catalog, checks, conferredChecks, luck, morale, sacred, type ConferredTarget } from "type20/pf1";

function generate(...targets: ConferredTarget[]) {
  return compile(catalog({ name: "Checks", records: [
    conferredChecks({ id: "pFocus", name: "Focus", duration: "1 min.", bonus: luck(2), targets }),
  ] }));
}

// docs/catalogs.md, Confer a bonus or penalty on checks. Plain
// modifiers add, even when several effects apply to the same roll.
test("independent plain modifiers add to concentration", () => {
  const focus = (id: string, bonus: number) => conferredChecks({
    id, name: id, duration: "1 min.", bonus, targets: [checks.concentration],
  });
  const run = pathfinder(compile(catalog({ name: "Focus", records: [focus("pRest", 1), focus("pCalm", 3)] })));
  expect(run({}, { id: "pRest", fields: { pAdjust: 1 } }, { id: "pCalm", fields: { pAdjust: 3 } })
    .totals.concentration).toBe(4);
  for (const n of [0, 1.5, NaN, Infinity]) expect(() => focus("pBad", n)).toThrow(/modifier/);
});

test("individual ability checks add notes only to the requested attributes", () => {
  for (const score of ["STR","DEX","CON","INT","WIS","CHA"] as const) {
    const xml = generate(checks.ability(score));
    expect(xml).toContain(`#situational[hero.childfound[a${score}], sText, field[thingname].text]`);
    expect(xml.match(/#situational/g)).toHaveLength(1);
    expect(xml).not.toMatch(/BaseAttr|#applybonus|tConcCheck|cOverSplRs|\.field\[aModBonus\]/);
  }
});

test("overlapping targets apply once regardless of order", () => {
  const dex = checks.ability("DEX");
  expect(generate(dex, checks.abilities, checks.abilities)).toBe(generate(checks.abilities));
  expect(generate(checks.abilities, dex)).toBe(generate(checks.abilities));
  expect(generate(dex, checks.ability("DEX"))).toBe(generate(dex));
  expect(generate(checks.reflex, checks.saves, checks.will)).toBe(generate(checks.saves));
  expect(generate(checks.attack, checks.attack)).toBe(generate(checks.attack));
  expect(generate(checks.reflex)).toContain("#applybonus[BonLuck, hero.child[svRef], bonus]");
});

test("Fortitude receives one luck bonus when also included in all saves", () => {
  // Pathfinder Core Rulebook, Stacking. Overlapping targets of the same effect apply once.
  const { saves, fortitude } = checks;
  for (const xml of [generate(fortitude, saves), generate(saves, fortitude)]) {
    expect(xml).toBe(generate(saves));
    const run = pathfinder(xml);
    const result = run({ saves: { svFort: 0 } }, { id: "pFocus", fields: { pIsOn: 1, pAdjust: 2 } });
    expect(result.totals.svFort).toBe(2);
  }
});

test("concentration and overcoming spell resistance work independently", () => {
  const focus = generate(checks.concentration);
  expect(focus).toContain("herofield[tConcCheck].value += 1");
  expect(focus).not.toContain("cOverSplRs");
  const penetration = generate(checks.overcomeSpellResistance);
  expect(penetration).toContain("eachpick.field[cOverSplRs].value += 1");
  expect(penetration).not.toMatch(/tConcCheck|phase="PreLevel"/);
});

test("invalid conferred targets and modifiers fail before emitting a rule", () => {
  expect(() => generate()).toThrow("target");
  // @ts-expect-error Only Pathfinder ability scores are valid.
  expect(() => checks.ability("AC")).toThrow("ability score");
  expect(() => luck(0)).toThrow();
  expect(() => morale(1.5)).toThrow();
  expect(() => luck(-2).persistent()).toThrow("positive magnitude");
});

test("transpile-only builds reject unsupported bonuses and targets", () => {
  expect(() => conferredChecks({
    id: "pSacred", name: "Sacred", targets: [checks.will], duration: "1 min.",
    // @ts-expect-error Dynamic calls must still reject unsupported bonuses.
    bonus: sacred(1),
  })).toThrow(/luck and morale.*sacred/);
  // @ts-expect-error Unknown stacking type.
  expect(() => add(checks.will, { type: "custom", amount: 1 })).toThrow("Unknown bonus type");
  // @ts-expect-error Concentration has no adjustment target.
  expect(() => add(checks.concentration, 1)).toThrow("unavailable in adjustments");
});
