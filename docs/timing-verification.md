# When Pathfinder reads a change

These results come from disposable characters in Hero Lab Classic 8.9h,
Pathfinder 14.19, on December 27, 2026. Each probe used Type20. The
[tests](../test/timing.test.ts) preserve the schedules that worked here.
The trials establish a working time for each effect. Other priorities
may also work. Unrelated character creation warnings were left in place.

| Moment | Live observation |
| --- | --- |
| activation, First 300 | An Unchained barbarian 6 turned on a trial stance and Accurate Stance. Hero Lab counted two stances and warned about the pair. The ordinary rage power added no stance. See [catalogs](catalogs.md). |
| companion, First 501 | A wizard's improved familiar flag read 0 before adding the Fey-Touched cat and 1 afterward, both at First 900 and at display. |
| advancement, First 502 | A druid's trial animal companion had low-light vision at level 1, added Scent at 2 and lost Scent on returning to 1. Check the companion sheet, since the race picker lists Scent even at 1. |
| beforeForm, First 900 | A Medium hero recorded size 0 before taking a Large profile. The final title showed size 1. |
| enhancement, First 10000 | In rage with Accurate Stance, the +1 morningstar showed +11/+6 and 1d8+3. The unenhanced quarterstaff showed +10/+5 and 1d6+2 before equipping it. |
| prepare, PreLevel (default) | A numeric sum stored as text survived into the displayed title as Fmt 4. |
| equippedSkills, PreLevel 5000 | On a fresh PC with scores of 10, wearing trial gloves moved Climb from 0 to +10 and removing them restored 0. Their separate Fortitude effect at PreLevel 10000 moved 0 to +4 and back. |
| conditionBonus, PreLevel 10000 | Adding 3 to Flanking changed its caption to +5 melee. Turning it on moved the morningstar from +11/+6 to +16/+11. |
| occupancy, PreLevel 10010 | The off-hand indicator was zero with the morningstar in inventory and rose to one with the quarterstaff equipped as a double weapon. |
| checkModifiers, PreLevel 10100 | Two conferred luck effects using Foretell's +2 and a second +3 changed a level 1 druid's saves from +2/0/+2 to +5/+3/+5. Concentration moved from +1 to +4. |
| gear, PreLevel 11000 | The [seven program bonuses](native-name-verification.md#macro-parsing-trial) changed Will from 0 to +22 and AC from 10 to 16. Turning off the adjustment restored both. |
| extendType, PreLevel 25050 | Replacing the morningstar's types with slashing and then adding piercing showed P/S on both the weapon and the thrown copy. |
| combat, PostLevel 10001 | With rage and Accurate Stance active, changing the Telekinesis caster level from 0 to 9 moved all four trial maneuvers from +4 to +13. Raising Charisma from 10 to 18 moved them to +17 and the thrown attack from +8 to +12. |
| attributes, PostAttr 10000 | The trial rage power used Guarded Stance's Constitution formula. At Constitution 16 it showed 3 rounds. |
| finish, Final 10000 | The [Fey-Touched cat](fey-touched-verification.md) showed SR 8 at wizard level 3 and SR 7 at level 2. |
| resistanceChecks, Final 10100 | The same druid's check against spell resistance moved from +1 to +4 with both luck effects. |
| damageNote, Final 20500 | Weapons showed the extra +1d6 test note beside the enhanced morningstar's 1d8+3. |
| damageSummary, Final 500010 | With the morningstar selected and caster level 9, the thrown attack showed 1d8+3 plus the extra 1d6 note and a multiplier of 9. |
| reach, Render 1000 | Both Basics and the profile title showed 15 feet of reach after the form change. |
| summary, Render 10000 | The level 6 barbarian's trial stance showed +2 with a base of 1 and one increment every four levels. |
| display, Render 150000 | The probe title combined the original size 0, final size 1 and reach 15. Disabling it restored Medium size and 5 feet of reach. |
