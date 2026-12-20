import assert from "node:assert/strict";
import { test } from "bun:test";
import { alignments, byAlignment, morale, penalty } from "../src/pf1";

const outcomes = {
  identical: morale(3).persistent(),
  opposite: penalty(2).consumable(),
  otherwise: morale(1).persistent(),
};

test("the default selector has no special opposition or input for neutral", () => {
  const effectFor = byAlignment(outcomes);
  for (const alignment of alignments) {
    const { branches } = effectFor(alignment);
    assert.equal(branches.length, 9);
    assert.ok(branches.every((b) => b.input === undefined));
    const neutral = branches.find(
      (b) => b.tags.includes("Alignment.NeutralLC") && b.tags.includes("Alignment.NeutralGE"),
    );
    assert.equal(neutral?.effect, alignment === "N" ? outcomes.identical : outcomes.otherwise);
  }
});

test("a rule can set a single opposition for neutral or offer a custom choice", () => {
  const fixed = byAlignment({ ...outcomes, neutralOpposition: ["NG"] })("NG");
  assert.equal(fixed.branches.filter((b) => b.effect === outcomes.opposite).length, 2);
  assert.ok(fixed.branches.every((b) => b.input === undefined));

  const choice = byAlignment({ ...outcomes, neutralOpposition: ["LN", "CN"] })("LN");
  const options = choice.branches.filter((b) => b.input !== undefined);
  assert.deepEqual(
    options.map((b) => [b.input, b.effect]),
    [
      ["LN", outcomes.opposite],
      ["CN", outcomes.otherwise],
    ],
  );
  assert.match(choice.prompt, /LN\/CN/);
});
