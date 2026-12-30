# Companion simulator calibration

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
