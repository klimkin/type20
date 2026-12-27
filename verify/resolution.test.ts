import * as fc from "fast-check";
import assert from "node:assert/strict";
import { compile } from "type20/herolab";
import { bonusOf, add, adjustment, appendDescription, below, capAt, checks, floorAt, sequenceOf, signed, when } from "type20/pf1";
import { adjustments } from "../test/simulation/adjustments";
import { hero } from "../test/simulation/expressions";
import { property } from "./property";

const target = checks.will;
const declarations = [
  capAt(target, 6), add(target, 3), floorAt(target, -2), add(target, 1),
  appendDescription(signed(bonusOf(target))), capAt(target, bonusOf(checks.reflex)), floorAt(target, bonusOf(checks.fortitude)),
];
const n = fc.integer({min:-12, max:12});
const permutation = fc.shuffledSubarray(declarations, {minLength: declarations.length});

property("moving a cap never changes a note's test inside a sequence",
  fc.tuple(n, n, n, n), ([base, delta, limit, threshold]) => {
    const cap = capAt(target, limit);
    const chain = sequenceOf(add(target, delta), when(below(bonusOf(target), threshold), appendDescription("Below")));
    for (const effects of [[cap, chain], [chain, cap]]) {
      const h = hero(), fields = { pIsOn: 1, DescAppend: "" };
      h.sheet.svWill = base;
      const xml = compile(adjustment({ id: "pLimit", name: "Limit", effects }));
      adjustments(xml)("pLimit", fields, { hero: h });
      assert.equal(fields.DescAppend, base + delta < threshold ? "{br}Below" : "");
      assert.equal(h.sheet.svWill, Math.min(limit, base + delta));
    }
  });

const positions = [0, 1, 2] as const;
property("changing the order of an ambiguous pair never hides the conflict",
  fc.record({ target: fc.constantFrom("attack", "fortitude", "initiative"),
    amount: fc.integer({ min: 1, max: 10 }), threshold: n, guarded: fc.boolean() }),
  ({ target, amount, threshold, guarded }) => {
    const bonus = bonusOf(checks[target]);
    const write = add(checks[target], amount);
    const read = guarded ? when(below(bonus, threshold), add(checks.will, 1)) : add(checks.will, bonus);
    for (const pair of [[read, write], [write, read]]) for (const index of positions) {
      const effects = pair.slice();
      effects.splice(index, 0, add(checks.reflex, 1));
      assert.throws(() => compile(adjustment({ id: "pAmbig", name: "Ambiguous", effects })),
        /Ambiguous .*conflicting effects/);
    }
  });

property("additions, calculated bounds and final notes are independent of placement",
  fc.tuple(n, n, n, permutation), ([base, floor, cap, effects]) => {
    const h = hero();
    h.sheet = { svWill:base, svRef:cap, svFort:floor };
    const xml = compile(adjustment({ id:"pBounds", name:"Bounds", effects }));
    const fields = { pIsOn:1, DescAppend:"" };
    adjustments(xml)("pBounds",fields,{hero:h});
    const expected = Math.min(6,cap,Math.max(-2,floor,base+4));
    assert.equal(h.sheet.svWill, expected);
    assert.equal(fields.DescAppend, "{br}" + (expected >= 0 ? "+" : "") + expected);
  });
