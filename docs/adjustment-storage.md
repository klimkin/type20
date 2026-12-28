# Adjustment storage trials

## Labeled counters

On December 27, 2026, a disposable Hero Lab Classic hero received
two counters, Food and Water, with saved text `C1x3`. Both labels
showed `?`, including Water whose own digit was valid. An unreadable
record invalidates every counter until the saved text is repaired.

## Native Max and Used controls

In Classic 8.9h with Pathfinder 14.19, a temporary spell adjustment
showed Max 3 from an integer edit bound to `abUserVal`. Two right-arrow
clicks on the `pAdjust` incrementer showed Used 2 with Max still 3.
The arrow alone allowed Used 1 with Max 0. The tracker must check both.
An earlier button layout with 104 controls failed the 100-portal limit
per template.

In the full grid the Other Adjustments picker still showed 387 entries.
Two clicks on Any d20 +2 with Max 1 took the total from 8/8 to 7/8.
The left arrow restored the use. Reducing Attack +1 from 2 to 1 showed
8/9 assigned. Trying to go above nine kept the previous allocation.
Classic can leave the rejected digit visible in the edit control. A
follow-up trial showed the warning to lower another Max first. Reroll
refreshed the fields and cleared spending.

With eight bonuses and one Reflex penalty, spending the last two Any
d20 rolls showed Ended and changed Reflex from −1 to 0. Restoring a
roll brought back −1. The first grid left the expired penalty label
dark even though the sheet no longer applied it.

In player trials the right arrow stayed enabled at the limit whether
the editor set `pMaximum` in Render or PreLevel. Separate action buttons
using the incrementer images looked gray when enabled and black when
disabled. Pathfinder's `incrDie` blocked typing but drew jagged arrows.
The editor uses the original `incrSimple` for both counts. Its number
may also accept direct numeric entry. Both fields still use the same
validation before changes reach the saved reading.

In a new reading with Fortitude +1 drawn twice and Fortitude +2 drawn
once, both Used counters were stuck at zero. Changing one Drawn count
unlocked the other rows. Fortitude +2 then stopped correctly at one.
Pathfinder's `timing.xml` places **Bound pAdjust** at Pre-levels 10000.
The First script saw empty rows and the update at 10002 arrived too late.
Publish the counts after activation and spending, before that bound.
The simulator samples each limit at the native event, including on the
first draw, reroll and load.

After moving the update to Pre-levels 9999, the player confirmed that
a new reading allowed spending immediately. Fortitude +1 with two cards
had an enabled right arrow. Fortitude +2 with none had both arrows gray.

Pathfinder 14.19 formats zero in `pAdjust` with `clrwarning`. This is why
a fresh **Used** count is red. **Drawn** uses the same control but reads
`abUserVal`, which has no such formatting. The `Helper.AdjNoPlus` tag only
affects the sign of positive adjustments. Zero uses spent is valid.

Classic stopped compilation when the Used portal bound `trkUser` on
an `InPlay` template. It reported “Reference to portal 'used' using a
field for a different component set”. The Community Pack's generic
tracker (`trkS2Trck1`) gives these fields their own `Tracker` record.
The revised grid follows that pattern. Pathfinder's `timing.xml` bounds
`trkUser` at Render 1000, so the grid publishes `trkMax` and `trkUser`
at Render 999. The player confirmed that the revised Used counter works
in Hero Lab after reloading Harrowing.

## 1. Persistence

On Classic 8.9h with Pathfinder 14.19, **Show Debug Fields** on Harrowing
showed 100 fields. The list ended in prerequisite fields. There were no
`usrChosen*`, `usrIndex` or `usrArray` fields like those on other component
sets. The label **User Value** mapped to `abUserVal`.

Run `bun run install --rule diagnostics/storage.ts`. In a disposable portfolio
add **Other Adjustments → Type20 Storage**. Enable it, then disable it
before saving a copy and pressing Ctrl+R. Classic enabled the new pick on
add even with a zero default. The probe does not write while off or loading.
The title reports string lengths followed by numeric values.

| Field | Enabled | Disabled | Disabled after reload |
| --- | ---: | ---: | ---: |
| Notes | 64 | 64 | 64 |
| CustDesc | 48 | 0 | 0 |
| abText2 | 24 | 0 | 0 |
| abUserVal | 7 | 7 | 7 |
| pAdjust | 5 | 5 | 5 |
| pMode | 3 | 3 | 3 |

These are observed values, not upper bounds. Reserve storage only on a
pick owned by the rule. Keep Source and Duration available to the user.
Do not overwrite unrelated Notes. Keep calculated labels in transient fields.

## 2. Parent-bound controls

Run `bun run install --rule examples/advanced/owner-form.ts`. Add **Type20 Owner**
under Other Adjustments. On Test the form opened at +2, the right arrow
changed the parent title to **Owner 3**, and Reset restored **Owner 2**.
The compiler emits a dynamic InPlay template, one adjustment and an empty
entity. The counter and trigger both address the parent directly. No child
pick or second copy of the value is needed.

## 3. Repeated activations

Run `bun run install --rule diagnostics/instances.ts` and add **Type20 Instances**.
The same non-unique ability has three conditional bootstraps. Each sets
`actName` and `abValue2` using `assignval`. On Test the labels were +1, +2
and +4. Starting at zero, checking +2, checking +4, unchecking +2 and checking
+1 gave initiative 2, 6, 4 and 5 respectively. Each checkbox remained
independent. Use the parameter as the instance key, never the table order.
Harrowing uses the tracker's default policy to allow only one active roll
across its instances.

## 4. Saved counters

Use `const { editor, count } = savedCounters("Camp", "Rations", "Water")`.
Pass `editor` to the adjustment and use `count("Water")` as an amount.
Each counter takes one digit from 0 through 9. The two-character version
and the ordered labels define the save format. Preserve their order when
updating a published rule. The compiler reserves at most 64 characters,
guards the version, length and digits, and binds each button to one offset.
Only a blank Notes field can be initialized.

## 5. Pooled effects

A pooled rule owns one dynamic form and one non-unique ability definition.
The P1 record holds the ordered grant digits, a flag per consumable
and a spent digit per consumable. Only the compiler knows these offsets.
The parent publishes validated grants to the instances each evaluation.
Each instance gets a stable slot and label through bootstrap assignments.
When the adjustment is disabled the bootstraps stop, and when an instance
has no uses the script removes its activation tags. These are separate gates.

The parent uses pAdjust for the standard editor toggle, abUserVal for
the next selection and pMode for a reroll request. Notes belongs to the
rule. Duration and Source remain user-editable. Changing the saved pool
order requires a migration.

The counters editor uses a private InPlay child for each Drawn count
and a private Tracker child for each Used count. Harrowing has 18 Drawn
and 12 Used controls, with one shared template per column type.
On load and reroll, the parent fills these controls from Notes. On other
evaluations it validates edits before writing back to Notes. Changing
`targetOrder` moves labels and controls together without changing the save.

### Iterating over counter children

In Classic on December 27, 2026, a gizmo loop rejected `InPlay` as a
query component. `BaseInPlay` and `Tracker` worked. Each private child
carries its one-based position in the Drawn or Used segment in a
`Value` tag. The compiler calculates the absolute offset in a local
because Classic rejected the nested subtraction inside `right()`.

On an unaligned hero, adding Any d20 +2 and Fortitude +1 gave each
its own 0/1 counter. Spending Any d20 left one of two uses. Adding
Skills −1 brought the total to three assigned and lowered skills by
one on the sheet. The two uses stayed separate.

### Fixed counter tables

Classic rejected a top-level portal after a template, even in a file
with just one rule. Putting portals first let six invisible
[fixed tables](https://hlkitwiki.wolflair.com/index.php?title=TableFixed_Element_%28Data%29)
display all 30 native counters without scrollbars. The tables sort by
name. Only private child names carry a row number, so changing the
display order leaves captions, IDs and saved slots alone.

On December 27, 2026, a fresh lawful good hero spent one of three
Attack +1 uses. Reroll cleared Used and left eight uses and Will −1.
Spending Attack +2 disabled its right arrow at 1/1. Attack +1 stayed
available in In-Play. Moving the penalty from Will to Skills restored
Will and lowered skills by one. Activating Fortitude +2 raised the
save from +0 to +2. Turning it off restored +0. Reopening the editor
showed Attack +2 and Fortitude +2 at 1/1 with six of eight uses left.

With explicit column tab order, the unaligned hero trial above gave
the same counts and skill penalty.

On December 28, 2026, a physical keyboard test in Hero Lab verified
both directions. Tab moved focus down the +1 Drawn column, then
down +1 Used. It followed the same order on the right, +2 Drawn then
+2 Used, before reaching Ongoing penalties. Shift+Tab retraced the
same path in reverse.

Automated Tab and Shift+Tab targeted the disabled parent window.
The same focus loss occurred when sending text to the standard feat
search box.

In the December 28 layout trial, Classic measured the static title
before positioning the help icon. The title and icon sat above the
assigned total, with the larger native Reroll button above the remaining
total. Both totals fit after reducing the panel height by 16 pixels.
The True Neutral prompt “Opposite alignment for next draw” crowded
out the selected alignment. With “Opposite for next draw”, LG, the
help icon, all four choices and Reroll fit on one line. Reopening the
editor after switching the hero to Lawful Good preserved the reading
with 9/9 assigned and 7/7 remaining.

## 6. Earlier Harrowing trials with the standard editor

The earlier Harrowing build had one InPlay thing, one Ability thing and twelve
conditional bootstraps. The 18 editor counters were controls. The full
Miscellaneous section had no counters or Edit effects entry after reload.
Other Adjustments decreased from 406 to 387 on the test installation.
Existing individual spell adjustments for the six suits are independent.

The Test portfolio had eight of nine uses left with Will +1 spent.
Fortitude +1 raised the save from +4 to +5. Selecting +2 at the same time
did not change the save. Unchecking +1 restored +4 and left one of two
uses. Saving and reloading showed seven of nine uses without further
orphan warnings.

A fresh hero with no alignment showed the 18 counters and no Reroll
button. Manual Reflex −1 changed the save from zero to −1 and disabling
the adjustment restored zero. On a separate empty reading True Neutral
waited for an opposite. LG gave seven uses and two penalties in that
trial. Confirming Reroll produced a new reading of nine uses.

In a separate save and reload trial, the Test portfolio retained all
seven spent uses and two penalties. The [current rule](harrowing.md#pause-end-or-replace-the-reading)
stops applying penalties when the last bonus is spent.

Harrowing stays under Spell Adjustments because it is a spell. Hero Lab
also supports [conferred adjustments](https://forums.wolflair.com/threads/spell-and-conferred-ability-adjustments-id-appreciate-help-from-the-community.11561/)
for non-spell effects. The conferred row test uses
[`Helper.AdjConfer` on the parent](https://forums.wolflair.com/threads/druid-wildshape-templates.10750/page-2)
and [automatic tags on the bootstrapped rows](https://hlkitwiki.wolflair.com/index.php?title=Bootstrap_Element_%28Data%29)
to change which table shows the entries on the current hero. Effects
stay on that hero.
