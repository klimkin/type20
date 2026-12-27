import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { referenceCases, references } from "./fixtures/references";

const predicates = {
  hasFeat: ["feats"], hasRace: ["races"], hasType: ["creatureType"],
  hasAbility: ["abilities", "classAbility", "racialAbilities", "scent", "otherAbility"],
} as const satisfies Record<string, readonly (keyof typeof references)[]>;

for (const name of [...Object.keys(predicates) as (keyof typeof predicates)[], "hasRecord"] as const) {
  test(name + " preserves IDs and rejects unrelated reference kinds in every representation", () => {
    const supported = name === "hasRecord" ? undefined : new Set<string>(predicates[name]);
    const condition = pf[name] as (ref: unknown) => pf.Predicate;
    for (const { ref, id, label, key } of referenceCases) {
      const build = () => compile(pf.adjustment({ id: "pTest", name: "Test",
        effects: [pf.when(condition(ref), pf.add(pf.checks.will, 2))] }));
      if (supported ? key === "external" || supported.has(key) : key !== "external") {
        expect(build(), label).toContain("[" + id + "]");
      } else expect(build, label).toThrow(/reference|record for hasRecord/);
    }
  });
}
