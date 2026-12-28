import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, barbarianStance, catalog, classAbilities, classes, dodgeBonus, ragePower, scaling } from "type20/pf1";
import patrol from "../examples/river-patrol";
import { parseXml, type Element } from "../tools/xml";
import { hero, type Fields } from "./simulation/expressions";
import { valid } from "./simulation/script";
import { schedule } from "./simulation/schedule";

const core = parseXml(compile(patrol)).one("thing", { id: "cPatGuard" });
const common = { name: "Brace", toggle: "Active", display: ["Gain ", " dodge"], bonus: add(dodgeBonus, 2) } as const;
const trial = parseXml(compile(catalog({ name: "Test", records: [
  barbarianStance({ ...common, id: "cGuardUn", replaces: classAbilities.unchainedGuardedStance,
    bonus: add(dodgeBonus, scaling({ base: 1, everyLevels: 4 })) }),
  barbarianStance({ ...common, id: "cSecond" }),
  ragePower({ ...common, id: "cOrdinary", class: classes.unchainedBarbarian, duration: 2 }),
  ragePower({ ...common, id: "cOther", class: classes.barbarian, duration: 3 }),
]})));
const [stance, second, ordinary, other] = ["cGuardUn", "cSecond", "cOrdinary", "cOther"]
  .map(id => trial.one("thing", { id })) as [Element, Element, Element, Element];

function play(powers: Element[], active: number[], raging = true, level = 1, con = 10) {
  const h = hero(), notes: { target: string; source: string; text: string }[] = [];
  if (raging) h.tags.push("Hero.Raging");
  h.sheet.tACDodge = 0;
  const entries: Fields[] = powers.map((power, i) => ({
    thingname: power.attr("name"), xTotalLev: level, abilActive: active[i]!, abValue: 0, abDuration: 0, abSumm: "",
  }));
  for (const job of schedule(powers))
    job.evaluate(entries[job.index]!, { hero: h, notes, modifiers: { aCON: Math.floor((con - 10) / 2) } });
  const failures = powers.flatMap((power, i) => power.all("evalrule")
    .filter(rule => !valid(rule.text, entries[i]!, { hero: h })).map(rule => rule.attr("message")));
  return { entries, failures, notes, dodge: h.sheet.tACDodge, tags: h.tags };
}

// Core Guarded Stance, Defensive Rage Powers. River Patrol limits its AC note to melee.
test("Guarded Stance scales its melee note and rounds independently without changing AC", () => {
  for (const [level, bonus] of [[1,1], [5,1], [6,2], [12,3], [18,4]] as const) {
    for (const [con, rounds] of [[8,1], [10,1], [16,3]] as const) {
      const result = play([core], [1], true, level, con);
      expect(result.entries[0]!.abDuration).toBe(rounds);
      expect(result.notes.map(n => [n.target, n.text])).toEqual([["ArmorClass", "+" + bonus + " dodge vs. melee attacks"]]);
      expect(result.dodge).toBe(0);
    }
  }
  expect(play([core], [0]).notes).toEqual([]);
  expect(play([core], [1], false).notes).toEqual([]);
});

// Pathfinder Unchained, Guarded Stance and the native editor record cBbnGuStUn.
test("Unchained Guarded Stance raises general AC while raging and has no round counter", () => {
  expect(stance.attr("replaces")).toBe("cBbnGuStUn");
  const tags = stance.all("tag").map(t => t.attr("group") + "." + t.attr("tag"));
  expect(tags).toContain("SpecSource.cHelpBbnUn");
  expect(tags).toContain("abCategory.BbnRaPoSta");
  expect(tags).toContain("abCategory.BbnRaPowUn");
  expect(tags.some(t => t.startsWith("abDuration."))).toBe(false);
  for (const [level, bonus] of [[1,1],[3,1],[4,2],[8,3],[12,4],[16,5],[20,6]] as const) {
    const result = play([stance], [1], true, level);
    expect(result.dodge).toBe(bonus);
    expect(result.entries[0]!.abSumm).toBe("Gain +" + bonus + " dodge");
    expect(play([stance], [1], false, level).dodge).toBe(0);
  }
  expect(play([stance], [0]).dodge).toBe(0);
});

// Live mixed trial in docs/catalogs.md. Each active stance reports the native warning.
test("ordinary powers of either class never take a stance slot", () => {
  const message = "Only one Stance rage power may be active at a time!";
  for (const active of [[0,0], [1,0], [0,1], [1,1]]) {
    expect(play([stance, second], active).failures).toEqual(active.every(Boolean) ? [message, message] : []);
  }
  const mixed = play([core, second], [1,1]);
  expect(mixed.failures).toEqual([]);
  expect(mixed.dodge).toBe(2);
  expect(mixed.notes).toHaveLength(1);
  const both = play([ordinary, other], [1,1]);
  expect(both.failures).toEqual([]);
  expect(both.dodge).toBe(4);
  expect(both.tags).not.toContain("Hero.RageStance");
});

// The two public authoring contracts in docs/catalogs.md also hold in direct builds.
test("the builder determines the class, duration and exclusion options", () => {
  const spec = { ...common, id: "cTrial" };
  // @ts-expect-error ordinary powers cannot impose a stance limit
  expect(() => ragePower({ ...spec, duration: 1, class: classes.barbarian, conflict: "One" })).toThrow(/Brace.*conflict/);
  // @ts-expect-error stances end with the rage
  expect(() => barbarianStance({ ...spec, duration: 1 })).toThrow(/Brace.*duration/);
  // @ts-expect-error the class is implicit
  expect(() => barbarianStance({ ...spec, class: classes.barbarian })).toThrow(/Brace.*class/);
  // @ts-expect-error a druid is not a barbarian
  expect(() => ragePower({ ...spec, duration: 1, class: classes.druid })).toThrow(/Brace.*class.*Druid/);
});
