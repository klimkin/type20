import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  abilityModifier, abilityScore, activation, add, adjustment, armorClassBonus, baseAttack, characterLevel, checks,
  choose, circumstance, counter, damageBonus, deflection, dodgeBonus, enhancement, floorDivide, forEach, hero, insight, luck,
  morale, naturalArmorBonus, pickOf, skills, signed, skillBonus, skillRanks, speedBonus, title, totalOf, weaponBonus, type Action,
} from "type20/pf1";
import trials from "../diagnostics/bonus-totals";
import gear from "../examples/gear";
import feats from "../examples/feat-menus";
import { pathfinder, type Character } from "../test/simulation/pathfinder";

const rule = (...effects: Action[]) => adjustment({ id: "pTest", name: "Test", effects });
const pick = { id: "pTest" };
const heroBase = { skills: { skStealth: { base: 0 } } };

test("rendered fields and totals match all four Hero Lab observations in bonus-verification.md", () => {
  const simulate = pathfinder(compile(trials));
  const observed = [
    [2, 2, 2, 2], [9, 9, 11, 11], [9, 14, 11, 15], [9, 14, 11, 13],
  ] as const;
  for (const [i, expected] of observed.entries()) {
    const { hero, totals, entries } = simulate(heroBase, ...trials.slice(0, i + 1).map(({ id }) => ({ id })));
    expect([hero.sheet.skStealth, totals.skStealth, hero.sheet.svWill, totals.svWill]).toEqual([...expected]);
    const [a, b, c, d] = expected;
    expect(entries.pT20Totals!.livename).toBe(`Stealth +${a}/+${b} Will +${c}/+${d}`);
  }
});

test("all saves and Knowledge groups distribute once, keeping base values out of the bonus field", () => {
  const run = pathfinder(compile(rule(add(checks.saves, 2), add(checks.will, morale(4)),
    add(checks.knowledge, 2), add(checks.skills, 1))));
  const result = run({ saves: { svWill: 3 }, skills: {
    skStealth: { base: 0 }, skKnowArc: { knowledge: true, base: 1, ranks: 3, ability: "aINT" },
  }, scores: { aINT: 14 } }, pick);
  expect(result.hero.sheet.svWill).toBe(2);
  expect(result.totals).toMatchObject({ svWill: 9, svRef: 2, svFort: 2, skStealth: 1, skKnowArc: 9 });
});

test("circumstance bonuses stack on one pick and across groups while morale keeps its maximum", () => {
  const stealth = skillBonus(pickOf(skills.stealth));
  const amount = counter({ min: -2, max: 3, initial: 2 });
  const run = pathfinder(compile([
    rule(add(checks.will, circumstance(3)), add(stealth, circumstance(3)),
      add(checks.initiative, morale(3)), title(signed(totalOf(checks.will)))),
    adjustment({ id: "pSecond", name: "Second", inputs: [amount], effects: [
      add(checks.will, circumstance(2)), add(checks.skills, circumstance(amount)), add(checks.initiative, morale(2)),
    ] }),
    adjustment({ id: "pGroup", name: "Group", effects: [add(checks.saves, circumstance(1))] }),
  ]));
  const second = { id: "pSecond" }, group = { id: "pGroup" };
  for (const entries of [[pick, second], [second, pick]]) {
    const result = run(heroBase, ...entries);
    expect(result.totals).toMatchObject({ svWill: 5, skStealth: 5, Initiative: 3 });
    expect(result.hero.sheet).toMatchObject({ svWill: 0, skStealth: 0 });
    expect(result.entries.pTest!.livename).toBe("+5");
  }
  expect(run(heroBase, pick, second, group).totals).toMatchObject({ svWill: 6, svFort: 1, svRef: 1 });
  expect(run(heroBase, pick, { ...second, fields: { pAdjust: -1 } }).totals.skStealth).toBe(3);
});

test("Charisma grants insight to Will and a signed morale modifier to attack", () => {
  const cha = abilityModifier("CHA");
  const run = pathfinder(compile(rule(add(checks.will, insight(cha)), add(checks.attack, morale(cha)))));
  for (const [aCHA, svWill, Attack] of [[16, 3, 3], [10, 0, 0], [6, 0, -2]] as const)
    expect(run({ scores: { aCHA } }, pick).totals).toMatchObject({ svWill, Attack });
});

test("the score and modifier seen by another rule reflect the worn belt, without accumulating on rerun", () => {
  const run = pathfinder(compile(gear), compile(rule(
    add(checks.attack, abilityModifier("STR")), add(damageBonus, abilityScore("STR")),
    add(abilityScore("STR"), enhancement(1)))));
  for (const gIsEquip of [0, 1, 0]) {
    const result = run({ scores: { aSTR: 16 } }, pick, { id: "ioT20Belt", fields: { gIsEquip } });
    expect(result.scores.aSTR).toBe(17 + gIsEquip);
    expect(result.totals.Attack).toBe(3 + gIsEquip);
    expect(result.totals.Damage).toBe(17 + gIsEquip);
  }
});

test("a Strength belt changes melee attacks and damage alongside level bonuses", () => {
  const run = pathfinder(compile(gear), compile(rule(
    forEach(hero.weapons, w => [add(weaponBonus(w), floorDivide(characterLevel, 4))]),
  )));
  const fighter: Character = { level: 8, weapons: {
    sword: { attack: 8, damage: 0, attackAbility: "aSTR", damageAbility: "aSTR" },
    bow: { attack: 8, damage: 0, attackAbility: "aDEX", damageAbility: null },
  } };
  // Observed first attacks and damage modifiers in Hero Lab, see docs/simulator.md.
  for (const [gIsEquip, pIsOn, aDEX, swordAttack, swordDamage, bowAttack, bowDamage] of [
    [0, 0, 10,  8, 0,  8, 0],
    [0, 1, 10, 10, 2, 10, 2],
    [1, 1, 10, 11, 3, 10, 2],
    [1, 0, 14,  9, 1, 10, 0],
    [1, 0, 10,  9, 1,  8, 0],
    [0, 0, 10,  8, 0,  8, 0],
  ] as const) {
    const belt = { id: "ioT20Belt", fields: { gIsEquip } };
    const result = run({ ...fighter, scores: { aDEX } }, belt, { ...pick, fields: { pIsOn } });
    expect(result.weapons).toEqual({
      sword: { attack: swordAttack, damage: swordDamage },
      bow: { attack: bowAttack, damage: bowDamage },
    });
  }
});

test("worn gear finds the replaced outfit and combines notes without altering Fortitude", () => {
  const run = pathfinder(compile(gear));
  const furs = { id: "gT20Furs", fields: { gIsEquip: 1 } };
  for (const gIsEquip of [1, 0]) {
    const result = run({}, furs, { id: "gT20Cold", fields: { gIsEquip } });
    expect(result.notes.map(note => note.text)).toEqual([`+${gIsEquip ? 7 : 2} circumstance bonus vs. cold weather`]);
    expect(result.totals.svFort).toBe(0);
  }
});

test("natural armor misses touch, dodge misses flat-footed, and deflection affects all three", () => {
  const run = pathfinder(compile(rule(add(naturalArmorBonus, abilityModifier("CON")),
    add(dodgeBonus, 2), add(armorClassBonus, deflection(1)), add(speedBonus, 10))));
  expect(run({ scores: { aCON: 18, aDEX: 14 } }, pick).totals)
    .toMatchObject({ ac: 19, touch: 15, flatFooted: 15, speed: 40 });
  expect(run({ scores: { aCON: 14, aDEX: 8 } }, pick).totals)
    .toMatchObject({ ac: 14, touch: 12, flatFooted: 12 });
});

test("weapon inheritance combines global and per-weapon changes once", () => {
  const run = pathfinder(compile(rule(
    add(checks.attack, abilityModifier("CHA")), add(damageBonus, 1),
    forEach(hero.weapons, w => [add(weaponBonus(w), floorDivide(characterLevel, 4))]),
  )), compile(feats));
  const base: Character = { level: 8, scores: { aCHA: 16 }, weapons: {
    bow: { attack: 4, damage: 1, attackAbility: "aDEX", damageAbility: null },
    sword: { attack: 5, damage: 2, attackAbility: "aSTR", damageAbility: "aSTR" },
  } };
  const training = { id: "fT20WTrain", menus: ["bow"] };
  expect(run(base, pick, training).weapons).toEqual({
    bow: { attack: 10, damage: 5 }, sword: { attack: 10, damage: 5 },
  });
  for (const entry of [{ ...training, tags: ["Helper.FtDisable"] }, { id: training.id }])
    expect(run(base, pick, entry).weapons.bow).toEqual({ attack: 9, damage: 4 });
});

test("fixed, chosen and feat references share one skill, including its final total", () => {
  const selected = choose(hero.skills);
  const adjust = adjustment({ ...pick, name: "Practice", inputs: [selected], effects: [
    add(skillBonus(selected), 1), title(signed(totalOf(skillBonus(selected)))),
  ] });
  const run = pathfinder(compile(adjust), compile(feats));
  const result = run(heroBase, { ...pick, menus: ["skStealth"] }, { id: "fT20STrain", menus: ["skStealth"] });
  expect(result.totals.skStealth).toBe(3);
  expect(result.entries.pTest!.livename).toBe("+3");
});

test("the activation and its parent share one schedule and respect both switches", () => {
  const adjust = adjustment({ ...pick, name: "Focus", effects: [add(checks.saves, 2)], grants: [
    activation({ id: "aFocus", name: "Resist", effects: [add(checks.will, luck(3))] }),
  ] });
  const run = pathfinder(compile(adjust));
  for (const pIsOn of [0, 1]) for (const abilActive of [0, 1]) {
    const result = run({}, { id: "aFocus", parent: pick.id, fields: { abilActive } }, { ...pick, fields: { pIsOn } });
    expect(result.totals.svWill).toBe(pIsOn * (2 + 3 * abilActive));
  }
});

test("early reads and unknown targets cannot pass as zero", () => {
  const read = compile(rule(title(signed(totalOf(checks.will)))));
  expect(() => pathfinder(read.replace("svTotal", "skTotal"))({}, pick)).toThrow("skTotal");
  const xml = compile(rule(add(checks.will, abilityModifier("CHA"))));
  expect(() => pathfinder(xml.replace('phase="PostAttr"', 'phase="PreAttr"'))({}, pick)).toThrow("#attrmod");
  const levels = pathfinder(compile(rule(add(checks.attack, baseAttack), add(checks.will, skillRanks(skills.stealth)))));
  expect(levels({ ...heroBase, bab: 6 }, pick).totals.Attack).toBe(6);
  expect(() => levels(heroBase, pick)).toThrow("#BAB");
  expect(() => pathfinder(compile(trials))({}, { id: "pT20Train" })).toThrow("skStealth");
  expect(() => pathfinder(xml)({}, { id: "absent" })).toThrow("absent");
});

test("a delayed write cannot retroactively change a collected defense", () => {
  const xml = compile(rule(add(naturalArmorBonus, abilityModifier("CON"))));
  const base = { scores: { aCON: 16 } };
  expect(pathfinder(xml)(base, pick).totals.ac).toBe(13);
  const late = xml.replace('priority="1000"', 'priority="6000"');
  expect(pathfinder(late)(base, pick).totals.ac).toBe(10);
});

test("a child uses both menus of its parent, even when scheduled before the parent", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const run = pathfinder(compile(adjustment({
    ...pick, name: "Training", inputs: [a, b], effects: [add(checks.reflex, 1)],
    grants: [activation({ id: "aTrain", name: "Practice", effects: [
      add(skillBonus(a), 3), add(skillBonus(b), morale(5)), add(checks.will, 2),
    ] })],
  })));
  const base = { skills: { skFly: { base: 0 }, skStealth: { base: 0 } } };
  const child = { id: "aTrain", parent: pick.id, fields: { abilActive: 1 } };
  const parent = { ...pick, menus: ["skFly", "skStealth"] };
  for (const entries of [[parent, child], [child, parent]])
    expect(run(base, ...entries).totals).toMatchObject({ skFly: 3, skStealth: 5, svRef: 1, svWill: 2 });
  expect(run(base, { ...pick, menus: ["skStealth", "skFly"] }, child).totals)
    .toMatchObject({ skFly: 5, skStealth: 3 });
  for (const empty of [{ ...pick, menus: ["skFly"] }, { ...pick, menus: ["", "skFly"] },
    { ...parent, fields: { pIsOn: 0 } }])
    expect(run(base, empty, child).totals).toMatchObject({ skFly: 0, skStealth: 0, svRef: 0, svWill: 0 });
});
