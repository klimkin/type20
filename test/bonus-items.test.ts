import { expect, test } from "bun:test";
import { bonusItems } from "type20/bonus-items";
import { compile } from "type20/herolab";
import { program as p } from "type20/core";

const item = {
  id: "ioCrown", name: "Crown", target: "ability", initial: 2, choices: [2, 4],
  form: { id: "Crown", title: "Crown", panel: "Fit", template: "Crown", defaultSlot: "head", excludedSlots: [] },
  required: "Pick an ability", pricing: { base: 100, extra: 1, offSlot: 0.5 }, caster: { multiplier: 1, extra: 1 },
  checkSlot: "fitsCrown", affinity: { preferred: { Mental: ["head"] } },
  naming: { adjectives: { INT: "Keen" }, groups: { Mental: { pair: "Focus", trio: "Mastery" } } },
} as const;
const crown = {
  name: "Treasures", author: "Test", slots: [{ slot: "head", noun: "Crown" }],
  procedures: { name: "crownName", weight: "crownMass", warning: "crownWarn" }, items: [item],
} as const;

test("an unknown bonus cannot become a nonexistent Hero Lab macro", () => {
  // @ts-expect-error The preset and the underlying program must reject a misspelling.
  expect(() => compile(bonusItems({ ...crown, items: [{ ...item, bonus: "enhancemnt" }] }))).toThrow(/Unknown bonus.*enhancemnt/);
  expect(compile(bonusItems({ ...crown, items: [{ ...item, bonus: "enhancement" }] }))).toContain("#enhancementbonus[");
});

const skill = { id: "ioSkill", name: "Skill item", target: "skill", min: 1, max: 5,
  form: item.form, required: "Pick a skill", pricing: item.pricing, caster: item.caster,
  checkSlot: item.checkSlot, affinity: { preferred: { skFly: ["head"] } },
} as const;

test("omitting the item bonus uses the standard type for its target", () => {
  // Pathfinder Core Rulebook, Magic Item Creation, Estimating Magic Item Gold Piece Values.
  for (const [entry, bonus] of [[item, "enhancement"], [skill, "competence"]] as const) {
    const standard = compile(bonusItems({ ...crown, items: [{ ...entry, bonus }] }));
    expect(compile(bonusItems({ ...crown, items: [entry] }))).toBe(standard);
  }
});

test("ability and skill items reject bonus types restricted to saves or Armor Class", () => {
  // Native resistance is a save's svResist, while dodge is ArmorClass.tACDodge; neither belongs to a chosen ability or skill.
  for (const entry of [item, skill]) for (const bonus of ["resistance", "dodge"] as const) {
    // @ts-expect-error Restricted bonuses need an explicit target-specific application.
    expect(() => bonusItems({ ...crown, items: [{ ...entry, bonus }] }))
      .toThrow(bonus === "resistance" ? /resistance.*saving throw/ : /dodge.*Armor Class/);
  }
  for (const bonus of ["morale", "insight", "luck"] as const)
    expect(compile(bonusItems({ ...crown, items: [{ ...item, bonus }] }))).toContain("#applybonus[Bon");
  // Supplying a callback cannot bypass the same field ownership check.
  expect(() => bonusItems({ ...crown, items: [{ ...item, apply: (target, amount) =>
    [p.bonus("resistance", target, amount)] }] })).toThrow(/saving throw/);
  const resistance = { ...item, bonus: "resistance", apply: (_target: p.Target, amount: p.Numeric) =>
    [p.bonus("resistance", p.child("svWill"), amount)] } as const;
  expect(compile(bonusItems({ ...crown, items: [resistance] }))).toContain("#applybonus[svResist, hero.child[svWill]");
});

test("a direct bonus item build requires the text used in generated names", () => {
  expect(compile(bonusItems(crown))).toContain("Crown of ");
  // @ts-expect-error An omitted noun used to print "undefined of ".
  expect(() => bonusItems({ ...crown, slots: [{ slot: "head" }] })).toThrow("noun");
  const naming = { ...item.naming, groups: { Mental: { trio: "Mastery" } } };
  // @ts-expect-error A pair of mental abilities needs its own name.
  expect(() => bonusItems({ ...crown, items: [{ ...item, naming }] })).toThrow("pair");
  const adjectives = { INT: false };
  // @ts-expect-error An adjective cannot be a boolean.
  expect(() => bonusItems({ ...crown, items: [{ ...item, naming: { ...item.naming, adjectives } }] })).toThrow("INT");
  // @ts-expect-error A boolean would silently disable grouped names.
  expect(() => bonusItems({ ...crown, items: [{ ...item, naming: { ...item.naming, groups: false } }] })).toThrow("groups");
});

test("a direct build distinguishes optional item choices from required skill rank counts", () => {
  const ranks = { attribute: "INT", every: 2, amount: 4 } as const;
  // @ts-expect-error The ordinary selection default does not apply to a rank policy.
  expect(() => bonusItems({ ...crown, items: [{ ...item, ranks }] })).toThrow("count");
  const withRanks = { ...item, ranks: { ...ranks, count: 1 } };
  expect(compile(bonusItems({ ...crown, items: [withRanks] }))).toContain("gInnaSkl1");
  const { name, slots, procedures, items } = crown;
  // @ts-expect-error The author is required by the bonus item preset.
  expect(() => bonusItems({ name, slots, procedures, items })).toThrow("author");
});

test("invalid optional overrides cannot silently select the default editor or appearance", () => {
  // @ts-expect-error A layout callback is optional, a flag is invalid.
  expect(() => bonusItems({ ...crown, items: [{ ...item, layout: false }] })).toThrow("layout");
  // @ts-expect-error No appearance is requested by omitting the field.
  expect(() => bonusItems({ ...crown, items: [{ ...item, appearance: false }] })).toThrow("appearance");
});
