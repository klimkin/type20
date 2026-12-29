# Metamagic feats

Use `metamagicFeat` from `type20/pf1` in a catalog. It accepts the options
of `feat` plus a required `modifier`. Give the feat and its modifier distinct,
stable IDs. The modifier's `label` prefixes the prepared spell name and
`slotIncrease` is a whole number from 0 to 9. Hero Lab calculates the slot
cost in **Custom / Metamagic Spell**.

The modifier preserves the base spell's capitalization, including words
such as “from” in **Communal Protection from Good**. Put instructions
needed at the table in `modifier.castingNote`. Type20 adds that note
above the original spell text. The summary stays on the feat. Type20
also supplies it to the power when there is no casting note. Use `prose`
for emphasis and paragraphs.

Keep `castingNote` in printable ASCII. Type20 embeds it in a Hero Lab
script, so the build rejects straight double quotes, curly quotes,
accented letters, tabs, raw line breaks and `]]>`. Straight apostrophes
are fine. Use `prose` with a blank line between paragraphs, or write
`\\n` in a TypeScript string for a line break. Other backslashes in
the resulting note are invalid.

The optional `castingClass` restricts the class preparing the spell.
Use `excludePersonal` for personal range and `excludeDurations` for any
of `instantaneous`, `permanent`, `concentration` and `rounds`. These are
native validation warnings. The Everything filter can show invalid options.
Check the spell text even when no warning appears. For example, the
cleric's Detect Magic required concentration but drew no warning in the
[live trial](#range-and-duration-warnings).

## Grant a feat automatically

Use `classFeat({ id, class: classes.cleric, feat: myFeat })` as the
catalog's `records`, or spread its result among other records. Pass the
authored feat once. The result already includes the feat, any associated
power and a rule that grants the feat at the first class level. The
additional ID belongs to the grant. The feat is hidden from manual
selection and the grant waives feat prerequisites. Spell restrictions
still apply when the player prepares a spell.

The helper needs a feat definition so it can hide that definition from
the chooser, as observed on the druid below. A reference to an installed
feat such as `feats.rapidShot` supplies no definition to edit. This is a
Type20 input error before any file can be loaded in Hero Lab.

This works for ordinary and metamagic feats. The supported class
references are `classes.cleric`, `classes.druid` and `classes.rogue`.
The granting class determines who receives the feat. A modifier's
`castingClass` separately determines which slots it can use.

To grant the same feat to any of several classes, use a single
`classFeat({ id: "mTraining", classes: [classes.cleric, classes.druid], feat: training })`.
Supply either `class` or a nonempty `classes` list. One condition checks
all eligible classes, so a multiclass hero qualifies for one grant.
Separate calls would define the same feat ID twice.

## Try Communal Spell

The [example](../examples/communal-spell.ts) is a Pathfinder 1e house
rule. Build it with `bun src/cli.ts examples/communal-spell.ts`.
After installation, open the **Cleric** tab, add a **Custom / Metamagic
Spell**, pick the base spell and add **Communal Spell**. Hero Lab names
the prepared spell and charges a slot one level higher.

Check that the spell benefits one creature and can target someone other
than the caster. Both fixed rounds and rounds per level qualify.
Concentration spells are ineligible even if they have a time limit or
continue for a few rounds afterward. Instantaneous and permanent spells
are also ineligible. Follow the note on the prepared spell to divide
the duration among willing recipients.
Hero Lab keeps the base duration. It doesn't track the recipients or
divide their time automatically.

## Regression coverage

The [modifier tests](../test/metamagic.test.ts) exercise duration
exclusions one at a time. They also grant the same feat through two
classes and reserve it for spells prepared by a third class. This
separates learning the feat from using a spell slot.

The [class feat tests](../test/class-feat.test.ts) check the number of
grants and the resulting save bonus. The [Communal Spell tests](../test/communal-spell.test.ts)
check the example's eligibility, slot cost, title and casting note.
The simulator evaluates compiled conditions. Confirm the actual feat
picker, slot consumption and multiclass grant count in Hero Lab.

## Live observations

An unsaved cleric 1 gained one green bonus feat and retained the
ordinary feat choice (0/1 spent). At cleric 3 there was still one
copy. A druid 1 had no copy and could not select it in the normal
feat list with Everything enabled. Adding cleric levels granted one
copy. The conditional grant worked at First/500. Hero Lab rejected
First/9999 as too late for the feat.

Hero Lab's Pathfinder compiler accepted a single grant with
`hero#Classes.Cleric | hero#Classes.Druid` at First/500. It also
accepted two separate grants pointing to one definition. The
multiclass grant count has been checked in the simulator only.

In Hero Lab's Pathfinder editor, Bouncing Spell pairs a feat with a
Metamagic record. The latter names the feat in `MMPrereq`, sets the slot
increase in `mmLevel` and supplies the prefix in `mmAbbr`.

On an unsaved cleric 3 with Wisdom 12, adding a +1 Communal power to
Shield of Faith showed total spell level 2. The cleric panel showed
**Communal shield of faith** and used the ordinary second-level slot,
leaving the first-level slots untouched.

Hero Lab generated **Communal protection from good** in the prepared
spell's live name. Its child list still showed **Protection from Good**.
The custom spell's `CustDesc` field contained the base spell text and its
`DescAppend` field was empty.

On **Communal Protection from Spores**, the prepared spell showed the
correct capitalization and the casting note above the base spell text.
With a summary on the metamagic power, Hero Lab also displayed
“Communal Spell” and the summary below the spell text.

A second trial used Resistance on a cleric 1 / druid 1. Checking
`SpellType` directly on the chooser incorrectly flagged both classes.
Reading `parent.tagis[SpellType.cHelpClr]` allowed cleric preparation at
level 1 and warned on druid preparation. The base spell's class list
cannot distinguish those cases. Changing the cleric base spell to Bleed
turned the power red. Switching back to Resistance cleared the warning.
The duration check reads the chooser's own `sDuration` tags.

### Range and duration warnings

In Hero Lab 8.9h with Pathfinder 14.19, an unsaved cleric used four
zero-cost powers, each with just one exclusion. In **Custom / Metamagic
Spell**, the following choices turned the corresponding power red.

| Exclusion | Warning | No warning for this exclusion |
| --- | --- | --- |
| Personal range | Divine Favor | Bestow Curse |
| Permanent duration | Bestow Curse | Divine Favor |
| Concentration | Detect Evil | Detect Magic |
| Rounds | Command | Divine Favor |

The spell picker described both Detect Evil and Detect Magic as requiring
concentration. A separate check of the installed base spells found two
records named Detect Magic. One had `sDuration.Concent` and one did not.
Type20 checks the tags available on the chosen spell. Looking up another
spell by name would give ambiguous results.
