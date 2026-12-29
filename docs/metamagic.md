# Metamagic feats

Use `metamagicFeat` from `type20/pf1` in a catalog. It accepts the options
of `feat` plus a required `modifier`. Give the feat and its modifier distinct,
stable IDs. The modifier's `label` prefixes the prepared spell name and
`slotIncrease` is a whole number from 0 to 9. Hero Lab calculates the slot
cost in **Custom / Metamagic Spell**.

The optional `castingClass` restricts the class preparing the spell.
Use `excludePersonal` for personal range and `excludeDurations` for any
of `instantaneous`, `permanent`, `concentration` and `rounds`. These are
native validation warnings. The Everything filter can show invalid options.
The player checks restrictions expressed only in the spell text.

## Live observations

In Hero Lab's Pathfinder editor, Bouncing Spell pairs a feat with a
Metamagic record. The latter names the feat in `MMPrereq`, sets the slot
increase in `mmLevel` and supplies the prefix in `mmAbbr`.

On an unsaved cleric 3 with Wisdom 12, adding a +1 Communal power to
Shield of Faith showed total spell level 2. The cleric panel showed
**Communal shield of faith** and used the ordinary second-level slot,
leaving the first-level slots untouched.

A second trial used Resistance on a cleric 1 / druid 1. Checking
`SpellType` directly on the chooser incorrectly flagged both classes.
Reading `parent.tagis[SpellType.cHelpClr]` allowed cleric preparation at
level 1 and warned on druid preparation. The base spell's class list
cannot distinguish those cases. Changing the cleric base spell to Bleed
turned the power red. Switching back to Resistance cleared the warning.
The duration check reads the chooser's own `sDuration` tags.
