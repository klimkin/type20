import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { keenWeapon, slashing, study, volley } from "../examples/adjustments";
import gear from "../examples/gear";
import patrol from "../examples/river-patrol";
import { pathfinder, type Character } from "../test/simulation/pathfinder";

const base: Character = {
  scores: { aSTR: 14, aDEX: 12, aCON: 16, aINT: 18, aWIS: 8, aCHA: 6 },
  saves: { svFort: 3, svRef: 2, svWill: 4 },
  skills: {
    skStealth: { base: 1, ability: "aDEX" }, skClimb: { base: 2, ability: "aSTR" },
    skKnowArc: { base: 3, ability: "aINT", knowledge: true },
    skKnowNat: { base: 4, ability: "aINT", knowledge: true },
  },
  weapons: {
    sword: { attack: 5, damage: 1, attackAbility: "aSTR", damageAbility: "aSTR", tags: ["wType.P", "wType.B"] },
    bow: { attack: 4, damage: 2, attackAbility: "aDEX", damageAbility: null, tags: ["wType.P"] },
  },
};

function sheet(result: ReturnType<ReturnType<typeof pathfinder>>) {
  const { totals, scores, weapons, notes, hero } = result;
  return { totals, scores, weapons, notes, tags: hero.tags,
    weaponFields: hero.weapons.map(weapon => weapon.fields),
    weaponTags: hero.weapons.map(weapon => weapon.tags) };
}

// docs/property-testing.md, Live calibration, modes 1 and 3.
for (const [rule, tags] of [[keenWeapon, ["wType.P", "wType.B", "Helper.Keen"]], [slashing, ["wType.S"]]] as const) {
  test(`${rule.source.name} changes only the selected weapon's tags`, () => {
    const run = pathfinder(compile(rule));
    const off = sheet(run(base, { id: rule.id, fields: { pIsOn: 0 }, menus: ["sword"] }));
    expect(sheet(run(base, { id: rule.id, fields: { pIsOn: 1 }, menus: ["sword"] })))
      .toEqual({ ...off, weaponTags: [[...tags], off.weaponTags[1]!] });
  });
}

test("Knowledge Skill Bonus changes every Knowledge skill and nothing else, only above zero", () => {
  // examples/adjustments.ts, Knowledge Skill Bonus's positive-counter condition.
  const run = pathfinder(compile(study));
  const off = sheet(run(base, { id: study.id, fields: { pIsOn: 0, pAdjust: 2 } }));
  for (const pAdjust of [-1, 0, 2]) {
    const delta = Math.max(0, pAdjust);
    expect(sheet(run(base, { id: study.id, fields: { pIsOn: 1, pAdjust } }))).toEqual({ ...off,
      totals: { ...off.totals, skKnowArc: off.totals.skKnowArc! + delta, skKnowNat: off.totals.skKnowNat! + delta },
    });
  }
});

test("Rapid Shot Preview without Rapid Shot leaves the entire sheet unchanged", () => {
  // examples/adjustments.ts requires the feat before reading its switch.
  const run = pathfinder(compile(volley));
  const off = sheet(run(base, { id: volley.id, fields: { pIsOn: 0 }, menus: ["bow"] }));
  expect(sheet(run(base, { id: volley.id, fields: { pIsOn: 1 }, menus: ["bow"] }))).toEqual(off);
});

for (const [id, amount, source] of [["pPatFlow", 2, "Fair Tide"], ["pPatEbb", -2, "Foul Tide"]] as const) {
  test(`${source} changes only its declared checks, weapons and ability notes`, () => {
    // examples/river-patrol.ts, the two tides applies +/-2 luck to these checks.
    const run = pathfinder(compile(patrol));
    const off = sheet(run(base, { id, fields: { pIsOn: 0, pAdjust: amount } }));
    const totals = { ...off.totals };
    for (const key of ["Attack", "Initiative", "concentration", "svFort", "svRef", "svWill", ...Object.keys(base.skills!)]) totals[key]! += amount;
    const weapons = Object.fromEntries(Object.entries(off.weapons).map(([key, value]) => [key, { ...value, attack: value.attack + amount }]));
    const text = amount > 0 ? "+2 luck to ability checks" : "-2 luck penalty to ability checks";
    expect(sheet(run(base, { id, fields: { pIsOn: 1, pAdjust: amount } }))).toEqual({ ...off, totals, weapons,
      tags: Array.from({ length: 2 }, () => amount > 0 ? "Custom.t20BonLuck" : "Custom.t20PenLuck"),
      notes: ["aSTR", "aDEX", "aCON", "aINT", "aWIS", "aCHA"].map(target => ({ target, text, source })),
    });
  });
}

for (const [id, skill, amount] of [["ioPatRope", "skClimb", 10], ["ioPatReed", "skStealth", 5]] as const) {
  test(`${id} changes only its skill while worn`, () => {
    // examples/river-patrol.ts, Lockkeeper gloves and Reed slippers descriptions.
    const run = pathfinder(compile(patrol));
    const off = sheet(run(base, { id, fields: { gIsEquip: 0 } }));
    for (const gIsEquip of [1, 0]) expect(sheet(run(base, { id, fields: { gIsEquip } }))).toEqual({ ...off,
      totals: { ...off.totals, [skill]: off.totals[skill]! + amount * gIsEquip },
    });
  });
}

test("the worn strength belt changes only Strength and its derived melee and Climb modifiers", () => {
  // docs/simulator.md, Weapon calibration; examples/gear.ts gives +2 enhancement to Strength.
  const run = pathfinder(compile(gear));
  const off = sheet(run(base, { id: "ioT20Belt", fields: { gIsEquip: 0 } }));
  for (const gIsEquip of [1, 0]) expect(sheet(run(base, { id: "ioT20Belt", fields: { gIsEquip } }))).toEqual({ ...off,
    scores: { ...off.scores, aSTR: off.scores.aSTR! + 2 * gIsEquip },
    totals: { ...off.totals, skClimb: off.totals.skClimb! + gIsEquip },
    weapons: { ...off.weapons, sword: { attack: off.weapons.sword!.attack + gIsEquip, damage: off.weapons.sword!.damage + gIsEquip } },
  });
});

test("the worn cold weather outfit adds only a situational Fortitude note", () => {
  // examples/gear.ts, Cold weather outfit description.
  const run = pathfinder(compile(gear));
  const off = sheet(run(base, { id: "gT20Cold", fields: { gIsEquip: 0 } }));
  for (const gIsEquip of [1, 0]) expect(sheet(run(base, { id: "gT20Cold", fields: { gIsEquip } }))).toEqual({ ...off,
    notes: gIsEquip ? [{ target: "svFort", text: "+5 circumstance bonus vs. cold weather", source: "Cold weather outfit" }] : [],
  });
});
