import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { grantCases, references } from "./fixtures/references";

test("rated grants cannot lose their rating in a lookup or replacement", () => {
  for (const gift of [pf.senses.darkvision(60), pf.energyResistance("fire", 10)]) {
    // @ts-expect-error An ability check cannot test a grant's rating.
    expect(() => pf.hasAbility(gift)).toThrow(/reference/);
    // @ts-expect-error A bootstrap lookup accepts a reference.
    expect(() => pf.hasBootstrap(pf.abilities.scent, gift)).toThrow(/reference/);
    // @ts-expect-error A grant is not an identity.
    expect(() => pf.racialAbility({ id: "raTrial", name: "Trial", replaces: gift })).toThrow(/replacement/);
  }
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
        effects: [pf.when(condition(ref), pf.add(pf.checks.will, 2))] }));
      const grant = typeof ref === "object" && "kind" in ref && ref.kind === "grant";
      if (!grant && (supported ? key === "external" || supported.has(key) : key !== "external")) {
        expect(build(), label).toContain("[" + id + "]");
      } else expect(build, label).toThrow(/reference|record for hasRecord/);
    }
  });
}
