# Adjustment storage trials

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

The parent uses pAdjust for the editor, abUserVal for the next selection
and pMode for a reroll request. Notes belongs to the rule. Duration and
Source remain user-editable. Changing the pool order requires a migration.

## 6. Harrowing in Classic

The Harrowing build has one InPlay thing, one Ability thing and twelve
conditional bootstraps. The 18 editor counters are controls. The full
Miscellaneous section had no counters or Edit effects entry after reload.
Other Adjustments decreased from 406 to 387 on the test installation.
Existing individual spell adjustments for the six suits are independent.

The Test portfolio had eight of nine uses left with Will +1 spent.
Fortitude +1 raised the save from +4 to +5. Selecting +2 at the same time
did not change the save. Unchecking +1 restored +4 and left one of two
uses. Saving and reloading showed seven of nine uses without further
orphan warnings. See [the upgrade steps](harrowing.md#upgrading).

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
