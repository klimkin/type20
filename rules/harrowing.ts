import { alignments, byAlignment, checks, draw, effectPools, luck, penalty, spellAdjustment } from "type20/pf1";

const suits = {
  Hammer: checks.attack,
  Key: checks.reflex,
  Shield: checks.fortitude,
  Book: checks.skills,
  Star: checks.will,
  Crown: { ...checks.anyD20, key: "C", label: "Crown (any d20)" },
};

const deck = Object.values(suits).flatMap((target) =>
  alignments.map((alignment) => ({ target, alignment })),
);

const effectFor = byAlignment({
  neutralOpposition: ["LG", "LE", "CG", "CE"],
  opposite: penalty(1).persistent(),
  identical: luck(2).consumable(),
  otherwise: luck(1).consumable(),
});

export default spellAdjustment({
  id: "pT20Harrow",
  layout: effectPools("T20Ha", {
    title: "Harrowing reading", reroll: true,
    instructions: "Open the wrench to review the reading or edit effects.",
    activation: "Activate for one roll. Uncheck to spend one use.",
  }),
  source: {
    name: "Harrowing",
    reference: { level: 3, school: "Divination" },
    help: [
      "Set alignment on Background for a nine-card draw, or enter all nine results in the wrench.",
      "For true neutral, choose an opposite before drawing. Reroll replaces the reading.",
      "Only one bonus applies per roll. Gray entries have no uses left or the spell is paused.",
      "Penalties stack until the last bonus is spent. Then they stop while Harrowing stays on.",
      "Crown affects attacks, the three saves, skills and initiative on the sheet.",
      "Apply other d20 checks manually. Remove after fulfillment or one day per caster level.",
    ].join(" "),
  },
  onAdd: draw(deck, 9, { replacement: false }).map(({ target, alignment }) => ({
    target,
    effect: effectFor(alignment),
  })),
  endWhen: "allConsumed",
});
