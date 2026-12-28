import { catalog, checks, conferredChecks, luck, prose } from "type20/pf1";

export const outputName = "Foretell";

// Initiative is a Dexterity check. Apply the aura to each recipient,
// leaving the daily round budget on the wizard who made the prediction.
const aura = {
  duration: "In aura",
  targets: [
    checks.abilities, checks.initiative, checks.attack, checks.saves, checks.skills,
    checks.overcomeSpellResistance,
  ],
} as const;

function description(effect: string) {
  return prose`
    **Foretell (Su)** At 8th level, a wizard can predict the immediate future,
    choosing to aid allies or hinder enemies in a 30-foot aura. The wizard
    can use this ability for a number of rounds per day equal to their wizard
    level. The rounds need not be consecutive.

    ${effect} This applies to ability checks, attack rolls, caster level checks,
    saving throws and skill checks. Turn off this adjustment when the recipient
    leaves the aura or the prediction ends.

    Hero Lab includes initiative and checks to overcome spell resistance.
    Apply the modifier manually to other ability checks and caster level checks,
    including dispel checks.
  `;
}

export default catalog({
  name: "Foretell",
  records: [
    conferredChecks({
      ...aura, id: "pT20FtlA", name: "Foretell: Ally", bonus: luck(2),
      summary: "+2 luck bonus for the wizard and allies within 30 feet.",
      description: description("The wizard and allies in the aura gain a +2 luck bonus."),
    }),
    conferredChecks({
      ...aura, id: "pT20FtlF", name: "Foretell: Foe", bonus: -2,
      summary: "-2 penalty for enemies within 30 feet.",
      description: description("Enemies in the aura take a -2 penalty."),
    }),
  ],
});
