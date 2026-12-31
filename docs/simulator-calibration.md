# Companion simulator calibration

## Foresight resource eligibility

On December 30, 2026, a new unsaved Pathfinder hero in Hero Lab Classic
had Intelligence 16, the Foresight school and five Wizard levels. The
In-Play tab listed Prescience with six uses per day and no Foretell.
After spending one use and adding three Wizard levels, Prescience still
showed 1/6. Foretell appeared with eight rounds per day. Spending one
round changed it to 1/8. XP, race and other choices were incomplete.
The test hero was closed without saving and Test.por reopened.

This checks which pools exist at each level. The offline preview
diagnostic is a simulator contract. A missing package rule can make
the old maximum unknown while the saved expenditure remains known.
When a revised build excludes the pool, that expenditure needs review.

## Enhancement on a magic weapon

On December 29, 2026, Hero Lab Classic 8.9h with Pathfinder 14.19
loaded the [Type20 weapon probe](../diagnostics/companion-weapon.ts).
The new unsaved PC had seven fighter levels, Strength 18, other scores
10, no race, no feats and no chosen weapon training group. Classic
flagged missing choices and insufficient XP. The equipped weapon was
Flame Tongue, a +1 flaming burst longsword, wielded in one hand.

| AAA Weapon Enhancement | Attacks | Weapon damage | Separate fire damage |
| --- | --- | --- | --- |
| Off | +12/+7 | 1d8+5 | 1d6 |
| On (+2) | +13/+8 | 1d8+6 | 1d6 |
| Off again | +12/+7 | 1d8+5 | 1d6 |

The probe emits `#applybonus[BonEnhance,eachpick,2]`. The built-in +1
and the +2 compete on both attack and damage, consistent with the
[Core stacking rule](https://legacy.aonprd.com/coreRulebook/gettingStarted.html).
Before the fix the simulator gave +14 and 1d8+7 on the first attack.
The PC was discarded without saving and the temporary probe removed.

## Weapon timing and procedure spelling

On December 29, 2026, Classic 8.9h with Pathfinder 14.19 ran the
[timing probe](../diagnostics/companion-timing.ts) on a fresh unsaved
fighter with the same scores, levels and equipped Flame Tongue as above.
The weapon effect gives +2 to each weapon. The general effect gives +4
to Attack and Damage. Both are enhancement bonuses. The Armory showed
these values before the separate fire die.

| Counter | Weapon stage | General stage | Attacks | Damage |
| ---: | --- | --- | --- | --- |
| 0 | — | — | +12/+7 | 1d8+5 |
| 1 | PostAttr 12000 | — | +13/+8 | 1d8+6 |
| 2 | PostAttr 18000 | — | +13/+8 | 1d8+5 |
| 3 | Final 10000 | — | +12/+7 | 1d8+5 |
| 4 | — | Final 10000 | +12/+7 | 1d8+5 |
| 5 | PostAttr 12000 | Final 10000 | +13/+8 | 1d8+6 |
| 6 | PostAttr 12000 | PostAttr 18000 | +15/+10 | 1d8+6 |

These results agree with the installed Pathfinder timing table for
AttDamMods. Damage inherits at PostAttr 15000 and attack at 21000.
The Basics panel still showed CMB +15 at counter 4, up from +11
at counter 0. The general attack bonus reached the maneuver even
though it came too late for the sword.

The first version of the probe declared `T20Case` and called `T20CASE`
in evaluation 4. Quick Reload stopped with a missing procedure error.
Changing only the call to `T20Case` allowed the file to load. The first
call passed 5 as `amount`, the same spelling as in the procedure. A
separate evaluation passed 3 as `AMOUNT`. The adjustment displayed
`Timing 5/0` at all seven settings. Classic did not share the differently
spelled variable. The current probe uses matching names in both calls.
The trial hero was discarded and the temporary data file removed.

## A3. Mage Armor, Slow and Foretell

On December 29, 2026, Hero Lab Classic 8.9h (64-bit, build 958) with
Pathfinder 14.19 ran a new, unsaved level 1 druid. All six ability scores
were 10. No race, armor, shield or other adjustments were selected.
Speed started at 30 feet. Use the native Mage Armor (Normal, +4) and Slow
spell adjustments and Type20’s [Foretell Ally](../rules/foretell.ts)
conferred ability (+2). Leave all unrelated choices unset.

Read AC, touch, flat-footed, Reflex, speed and initiative in Basics, the
unarmed attack and both touch attacks in Armory and concentration on the
Druid tab. All three attack modifiers agreed. With Slow the speed display
was 30 / 15. The table gives the effective speed in feet.

| Active adjustments | AC | Touch | Flat | Speed | Attack | Reflex | Initiative | Concentration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| None | 10 | 10 | 10 | 30 | +0 | +0 | +0 | +1 |
| Mage Armor | 14 | 10 | 14 | 30 | +0 | +0 | +0 | +1 |
| Slow | 9 | 9 | 9 | 15 | −1 | −1 | +0 | +1 |
| Both spells | 13 | 9 | 13 | 15 | −1 | −1 | +0 | +1 |
| Foretell | 10 | 10 | 10 | 30 | +2 | +2 | +2 | +1 |
| Mage Armor and Foretell | 14 | 10 | 14 | 30 | +2 | +2 | +2 | +1 |
| Slow and Foretell | 9 | 9 | 9 | 15 | +1 | +1 | +2 | +1 |
| All three | 13 | 9 | 13 | 15 | +1 | +1 | +2 | +1 |

Switching off all three recovered the starting values. The Druid tab
showed +3 against spell resistance with Foretell and +1 without it.
This trial checked the recipient only. The wizard’s daily round budget
is separate. The hero was closed without saving.

## Generated armor, shield, speed and grants

On December 29, 2026, the same versions compiled the generated
[companion probe](../diagnostics/companion-effects.ts) on Quick Reload.
A new unsaved PC with no levels and all scores at 10 started unarmored.
The rows below are cumulative. The first three adjustments use the
generated armor and shield macros and the PreLevel 10000 base speed write.

| Change | AC | Touch | Flat | Speed |
| --- | ---: | ---: | ---: | ---: |
| Start | 10 | 10 | 10 | 30 |
| Enable pT20Mage | 14 | 10 | 14 | 30 |
| Enable pT20Shld | 16 | 10 | 16 | 30 |
| Enable pT20Slow | 15 | 9 | 15 | 15 |
| Disable pT20Slow | 16 | 10 | 16 | 30 |
| Equip leather armor | 16 | 10 | 16 | 30 |
| Disable pT20Mage | 14 | 10 | 14 | 30 |

Slow also reduced unarmed and touch attacks and Reflex from +0 to −1.
The native adjustment displays both speeds. The probe changes base speed.

Selecting fT20Parent granted a green fT20Child and raised Will from +0 to
+2. Selecting fT20Child manually as well displayed two copies and Will +4.
Classic warned about excess feat selections on this level-zero character.
This probe has no uniqueness restriction. The default follows the Core
Rulebook feat stacking rule. Use Hero Lab compatibility to reproduce the
two distinct picks. The PC was discarded, the probe removed and the
original game data reloaded successfully.

### Two independent grants

A third new unsaved blank PC on December 29 used the same versions and
settings. Will started at +0. Selecting AAA Parent and AAA Other showed
two green copies of AAA Child and Will +4. Selecting AAA Child manually
as well showed three copies and Will +6. Classic warned about overspending
feat slots. The temporary PC was discarded without saving.

## Maximum carrying capacity

On December 29, 2026, a fresh unsaved PC in Classic 8.9h with Pathfinder
14.19 had Strength 10, Dexterity 18 and the other scores at 10. With no
race, armor or skill ranks, the Gear tab showed limits of 33/66/100 lb.
One Custom Gear item supplied the entire load. The following readings
were the same before and after selecting two levels of Core rogue.
Classic flagged insufficient XP for level 2. The PC was discarded
without saving and the previous portfolio reopened.

| Pounds | Gear | AC / touch / flat-footed | Stealth | Speed |
| ---: | --- | --- | ---: | --- |
| 100 | Heavy Load | 11 / 11 / 10 | −2 | 30 / 20 |
| 101 | Over Load | 11 / 11 / 10 | −2 | 30 / 0 |

At 100 lb the load affects the checks without exceeding capacity. An
import that omits the penalty therefore has an effect-change diagnostic
for `load`. Only the 101 lb case also needs an overload diagnostic.
Classic has no equivalent of the simulator's import source list.
The simulator flags the invalid loadout above capacity and leaves
dependent values unresolved pending the caller's decision about lifting,
dragging or dropping gear. The [Core carrying rules](https://legacy.aonprd.com/coreRulebook/additionalRules.html)
distinguish these actions. The Classic display above is recorded for
comparison. The compatibility option currently covers feat multiplicity.

## Repeated procedure calls on different items

On December 29, 2026, Classic 8.9h with Pathfinder 14.19 loaded a
temporary Type20 build of the `pGuard` case in
[the title tests](../test/simulator-titles.test.ts). A new unsaved PC
with no levels carried one each of AAA ioOther and AAA ioPair, both
unequipped. With the adjustment enabled, the Gear summary showed
AAA ioOtherFixed at Stealth +0, +4, +6 and +7. AAA ioPair had no suffix
at +0 and +4, then showed AAA ioPair6 and AAA ioPair7. Classic flagged
the excess skill ranks used to vary the check.

Both loops call the same procedure on the focused item. Only the first
uses the Stealth total and runs at +5 or higher. The second passes
`Fixed` independently. Classic displays the item name plus the suffix.
The simulator test starts with an empty display field and checks the
suffix alone. The simulator conservatively withholds both titles if
the rule reads a superseded Stealth total, even though the second suffix
is fixed. The PC was discarded without saving.

## Constitution and trained skills

On December 29, 2026, a fresh unsaved fighter 1 in Classic had all
abilities at 10, a 10-point hit die and the default favored class hit
point. In-Play showed 11/11 HP. Applying 3 lethal damage gave 8/11.
The native Bear’s Endurance adjustment raised Constitution to 14 and
HP to 10/13. Disabling it restored 8/11. The damage stayed at 3.

Skills showed a dash for Use Magic Device at zero ranks. The skill
did not appear in the summary. Adding one rank showed +1 in both
places. The trial hero was removed without saving the portfolio.

## Tower shield and flanking

On December 29, 2026, a new unsaved Fighter 5 / Rogue 3 had Strength
18, Dexterity 14, other scores 10, no race or feats, and no weapon
training choice. With full plate and a tower shield equipped, Abilities
showed +11/+6 melee, CMB +11 and initiative +2. Weapons showed +9/+4
for the longsword and +9 melee touch. Removing the shield restored
+11/+6 and +11. With the sword in one hand, enabling Flanking under
Condition raised those to +13/+8 and +13. The sword still displayed
1d8+4. The trial used the native armor and weapon as separate items.
Classic has no simulator hit-input dialog. Supply precision eligibility
separately when testing the displayed attack numbers. The trial hero
was removed without saving the portfolio.

## Obscuring Mist metadata

On December 29, 2026, an unsaved reference copy of Obscuring Mist in
Classic's Pathfinder editor showed range text **20 ft.** and zero of
34 range tags selected. Its duration tags were `Minute`, `PerLevel`
and `Dismiss`. The editor copy was closed without saving.

The sample spell uses `sRange.Feet` to represent the printed range
for eligibility checks. This is a simulator classification. A duration
qualifier such as `Dismiss` or `PerLevel` alone cannot tell the caller
whether a spell is instantaneous or lasts for rounds.
