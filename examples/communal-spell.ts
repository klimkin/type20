import { catalog, classes, classFeat, metamagicFeat, prose } from "type20/pf1";

export const outputName = "Communal-Spell";

// Hero Lab validates the casting class, range and duration tags. The
// player checks the target text and divides the duration at casting.
const communalSpell = metamagicFeat({
  id: "fT20ComSpl",
  name: "Communal Spell",
  modifier: {
    id: "mmT20Comm", label: "Communal", slotIncrease: 1,
    castingClass: classes.cleric, excludePersonal: true,
    excludeDurations: ["instantaneous", "permanent", "concentration", "rounds"],
    castingNote: prose`
      **Communal** Touch willing recipients. Split the listed duration as
      evenly as possible, in whole increments of one caster level or one
      listed time unit for a fixed duration. Each recipient needs at least
      one increment. Pay costly material components for each recipient.

      **Example** At caster level 8, a spell lasting 1 minute per level
      gives three recipients 3, 3 and 2 minutes.
    `,
  },
  summary: "Divide a beneficial cleric spell's duration among willing creatures.",
  description: prose`
    **Prerequisite** Ability to cast cleric spells.

    **Benefit** When preparing a cleric spell that benefits one creature
    and can target someone other than you, you may prepare it as communal.
    The spell must have a finite duration of at least 1 minute and must
    not require concentration. Personal, mass and communal spells are ineligible.

    **Slot** A communal spell uses a cleric slot one level higher than
    normal. Its spell level and caster level stay the same.

    **Casting** Touch willing creatures that qualify for the spell. Supply
    any costly material components once per recipient.

    **Duration** Divide the total duration as evenly as possible. For a
    duration per level, use one level's worth as the increment. For a fixed
    duration, use one unit of the stated time, such as 1 hour for 24 hours.
    Give each recipient at least one whole increment. Distribute leftover
    increments one per recipient or discard them.

    **Example** At caster level 8, prepare *shield of faith* in a 2nd-level
    cleric slot. Split its 8 minutes among three allies for 3, 3 and 2 minutes.
  `,
});

export default catalog({
  name: "Communal Spell",
  records: classFeat({ id: "mT20ComSpl", class: classes.cleric, feat: communalSpell }),
});
