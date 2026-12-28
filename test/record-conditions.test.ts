import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { grantCases, references } from "./fixtures/references";
import { pathfinder } from "./simulation/pathfinder";

test("rated grants cannot lose their rating in a lookup or replacement", () => {
  for (const gift of [pf.senses.darkvision(60), pf.energyResistance("fire", 10)]) {
    // @ts-expect-error A rating cannot select a live pick.
    expect(() => pf.pickOf(gift)).toThrow(/reference/);
    // @ts-expect-error An ability check cannot test a grant's rating.
    expect(() => pf.hasAbility(gift)).toThrow(/reference/);
    // @ts-expect-error A bootstrap lookup accepts a reference.
    expect(() => pf.hasBootstrap(pf.abilities.scent, gift)).toThrow(/reference/);
    // @ts-expect-error A grant is not an identity.
    expect(() => pf.racialAbility({ id: "raTrial", name: "Trial", replaces: gift })).toThrow(/replacement/);
  }
});

test("ability eligibility arrives after bonuses but is available to titles and prerequisites", () => {
  const own = pf.racialAbility({ id: "raGift", name: "Gift" });
  const dark = pf.record(pf.components.racialAbilities, "raDarkVis");
  const eligible = pf.all(pf.hasAbility(dark), pf.hasAbility(own));
  const base = { id: "fTrial", name: "Trial", grants: [pf.senses.darkvision(30), own] };
  const build = (...effects: pf.Action[]) => compile(pf.catalog({ name: "Trial", records: [
    own, pf.feat({ ...base, requirements: [pf.prerequisite("Both required", eligible)], effects }),
  ] }));
  expect(build(pf.when(eligible, pf.title("Both confirmed")),
    pf.when(pf.hasRecord(own), pf.add(pf.checks.will, 2)))).toContain("Both confirmed");
  for (const ref of [own, dark, pf.classAbilities.guardedStance, "raDarkVis"]) {
    const check = pf.any(pf.hasFeat(pf.feats.rapidShot), pf.hasAbility(ref));
    for (const amount of [3, pf.plus(3, pf.skillRanks(pf.skills.fly))])
      expect(() => build(pf.when(check, pf.add(pf.checks.reflex, amount)))).toThrow(/hasAbility.*hasRecord/);
  }
});

// Live fighter probe in docs/property-testing.md, Race and creature type checks.
test("race and type are available for weapon bonuses as early as First/20000", () => {
  const effects = [
    pf.hasRace("rHuman"), pf.hasRace("rElf"), pf.hasType("tpHumanoid"), pf.hasType(pf.creatureTypes.animal),
  ].flatMap((condition, i) => [
    pf.when(condition, pf.forEach(pf.hero.weapons, w => [pf.add(pf.weaponBonus(w), 2 ** i)])),
    pf.when(condition, pf.add(pf.checks.will, 2 ** i)),
  ]);
  const trial = pf.feat({ id: "fLineage", name: "Lineage", effects });
  const run = pathfinder(compile(pf.catalog({ name: "Trial", records: [trial] })));
  const weapons = { wUnarmed: { attack: 1, damage: 0, attackAbility: null, damageAbility: null } };
  for (const [race, type, bonus] of [
    ["", "", 0], ["rHuman", "tpHumanoid", 5], ["rElf", "tpHumanoid", 6],
    ["rDwarf", "tpHumanoid", 4], ["rAasimar", "tpOutsider", 0],
  ] as const) {
    const result = run({ weapons, races: race ? [race] : [], creatureTypes: type ? [type] : [] }, { id: "fLineage" });
    expect(result.weapons.wUnarmed).toEqual({ attack: 1 + bonus, damage: bonus });
    expect(result.totals.svWill).toBe(bonus);
  }
});

test("race and type checks match the live hero before and after skill ranks", () => {
  const human = pf.hasRace(pf.record(pf.components.races, "rHuman", "Human"));
  const humanoid = pf.hasType("tpHumanoid");
  const ranks = pf.skillRanks(pf.skills.fly);
  const trial = pf.feat({ id: "fT20RaceQ", name: "Lineage timing", effects: [
    pf.when(human, pf.add(pf.checks.fortitude, 2)),
    pf.when(humanoid, pf.add(pf.checks.reflex, 3)),
    pf.when(pf.hasRace("rElf"), pf.add(pf.checks.will, 7)),
    pf.when(pf.hasType(pf.creatureTypes.animal), pf.add(pf.checks.will, 9)),
    pf.when(human, pf.add(pf.checks.fortitude, pf.plus(4, ranks))),
    pf.when(humanoid, pf.add(pf.checks.reflex, pf.plus(5, ranks))),
    pf.when(pf.all(human, humanoid), pf.title("Both lineage checks passed")),
  ] });
  const run = pathfinder(compile(pf.catalog({ name: "Trial", records: [trial] })));
  const entry = { id: trial.identity.id };
  const skills = { skFly: { base: 0 } };
  expect(run({ skills, races: [], creatureTypes: [] }, entry).totals).toMatchObject({ svFort: 0, svRef: 0, svWill: 0 });
  const result = run({ skills, races: ["rHuman"], creatureTypes: ["tpHumanoid"] }, entry);
  expect(result.totals).toMatchObject({ svFort: 6, svRef: 8, svWill: 0 });
  expect(result.entries[entry.id]!.livename).toBe("Both lineage checks passed");
  const elf = run({ skills, races: ["rElf"], creatureTypes: ["tpHumanoid"], scores: { aCON: 8, aDEX: 12 } }, entry);
  expect(elf.totals).toMatchObject({ svFort: -1, svRef: 9, svWill: 7 });
  expect(elf.entries[entry.id]!.livename).toBeUndefined();
});

const predicates = {
  hasFeat: [pf.hasFeat, ["feats"]],
  hasRace: [pf.hasRace, ["races"]],
  hasType: [pf.hasType, ["creatureType"]],
  hasAbility: [pf.hasAbility, ["abilities", "classAbility", "racialAbilities", "scent", "otherAbility"]],
  hasRecord: [pf.hasRecord, undefined],
} satisfies Record<string, [(ref: never) => pf.Predicate, (keyof typeof references)[] | undefined]>;

for (const [name, [predicate, kinds]] of Object.entries(predicates)) {
  test(name + " preserves IDs and rejects unrelated reference kinds in every representation", () => {
    const supported = kinds && new Set<string>(kinds);
    const condition = predicate as (ref: unknown) => pf.Predicate;
    for (const { ref, id, label, key } of grantCases) {
      const build = () => compile(pf.adjustment({ id: "pTest", name: "Test",
        effects: [pf.when(condition(ref), pf.title("Present"))] }));
      const grant = typeof ref === "object" && "kind" in ref && ref.kind === "grant";
      if (!grant && (supported ? key === "external" || supported.has(key) : key !== "external")) {
        expect(build(), label).toContain("[" + id + "]");
      } else expect(build, label).toThrow(/reference|record for hasRecord/);
    }
  });
}
