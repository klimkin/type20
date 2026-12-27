import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, barbarianStance, catalog, classAbilities, classes, dodgeBonus, ragePower, scaling } from "type20/pf1";

import { parseXml, type Element } from "../tools/xml";
import { hero, type Fields } from "./simulation/expressions";
import { valid } from "./simulation/script";
import { schedule } from "./simulation/schedule";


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
