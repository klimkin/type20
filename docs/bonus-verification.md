# Checking bonuses and menus in Hero Lab

Run `bun run verify:sim` to replay the recorded numerical results offline.
Checking which choices survive a portfolio reload still requires Hero Lab.

## Skill and save reads

For a live comparison, build the [four adjustments](../diagnostics/bonus-totals.ts)
with `bun src/cli.ts diagnostics/bonus-totals.ts`. Load
`output/Type20-Bonus-Totals.user` temporarily in Hero Lab Pathfinder.

Use a disposable hero with Stealth and Will at +0. Enable **Type20 totals**,
**Type20 group bonuses**, **Type20 competence** and **Type20 morale** in
order. Leave the morale counter at −2. At each step compare the first
adjustment's title (field/total) with the sheet and the row below. Close
without saving, remove the temporary data file and reload Pathfinder.

| Enabled through | Stealth field | Stealth total | Will field | Will total |
| --- | ---: | ---: | ---: | ---: |
| Add 3 to each and cap each at 2 | +2 | +2 | +2 | +2 |
| Add 7 to all skills and 9 to all saves | +9 | +9 | +11 | +11 |
| Add competence 5 to Stealth and 4 to Will | +9 | +14 | +11 | +15 |
| Add a morale counter at −2 to Will | +9 | +14 | +11 | +13 |

These are the observed results in Hero Lab Classic. Group additions
reached individual fields after the early limits. Typed contributions
changed the totals without changing those fields. The final readout
matched the sheet. This establishes availability at render time only.

## Selection compatibility

Save Unarmed strike followed by Acrobatics on a two-menu adjustment.
Rebuild with the same ID and reversed inputs, reload the data and reopen
the portfolio. The first menu still displayed Unarmed strike but offered
skills. Hero Lab retained the old positions without a warning.

With the original order, selecting a skill definition caused a missing
pick context error. Selecting the hero's own skill instead let one
adjustment raise Unarmed strike from +0 to +2 and Appraise from +7 to +10.
Discard the trial portfolio and remove its temporary data file.

## Stacking and menus

Build [the two adjustments](../diagnostics/stacking.ts) with
`bun src/cli.ts diagnostics/stacking.ts dist/Stacking.user`. Load
`dist/Type20-Stacking.user` temporarily. On a new hero with no levels
and all scores at 10, add **Type20 Stacking** under Other Adjustments.
It supplies two weapons and raises Charisma to 16. Move the counter
through the rows below. [Calibration tests](../verify/calibration.test.ts)
replay these Hero Lab Classic 8.9h results with Pathfinder 14.19.

Modes 1–10 give +2 to all saves and skills, +1 to Reflex, the Charisma
modifier to Will and Stealth, and both +2 and the modifier to initiative.
Modes 1–9 use alchemical, competence, enhancement, insight, luck, morale,
profane, sacred and trait bonuses in that order.

| Mode | Fortitude | Reflex | Will | Stealth | Initiative |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0, baseline | 0 | 0 | 0 | 0 | 0 |
| 1–9, highest of each type | +2 | +2 | +3 | +3 | +3 |
| 10, circumstance | +2 | +3 | +5 | +5 | +5 |
| 11, resistance | +2 | +2 | +3 | 0 | 0 |
| 17, overlapping morale and luck penalties | −2 | −2 | −1 | −3 | −2 |
| 18, +5 Dexterity | 0 | +2 | 0 | +2 | +2 |
| 19, −3 Dexterity | 0 | −2 | 0 | −2 | −2 |
| 23, penalties from Strength 6 | −2 | −2 | −4 | 0 | 0 |

| Mode | AC | Touch | Flat-footed | Speed (ft.) |
| --- | ---: | ---: | ---: | ---: |
| 0, baseline | 10 | 10 | 10 | 30 |
| 11, two deflection bonuses | 13 | 13 | 13 | 30 |
| 12, dodge, natural armor and enhanced speed | 19 | 15 | 14 | 40 |
| 13, circumstance to AC and speed | 15 | 15 | 15 | 45 |
| 18, circumstance to Dexterity and natural armor | 17 | 12 | 15 | 30 |
| 19, low Dexterity, dodge and enhanced natural armor | 13 | 10 | 11 | 30 |
| 24, enhanced natural armor, enhanced AC and slower movement | 17 | 12 | 17 | 25 |

Both blades started at −4 to hit and no damage modifier. Each got +2
in modes 14–16 and 20–22. The table shows the additional general bonuses
and the final displayed modifiers for each blade.

| Mode | General attack / damage | Final attack / damage |
| --- | --- | --- |
| 14, circumstance | +3 / +1 | +1 / +3 |
| 15–16, morale or enhancement | +3 / +1 | −1 / +2 |
| 20, circumstance | +1 / +3 | −1 / +5 |
| 21–22, morale or enhancement | +1 / +3 | −2 / +3 |
| 23, Strength 6 with luck and morale penalties | −2 / −2 | −8 / −4 |

At mode 24, add **Type20 Select**. With no choice or only Longsword,
both blades and Stealth stay at baseline. Choosing Stealth as well
gives +5 Stealth, +1 to hit and 1d8+5 with the longsword, and −2 to
hit and 1d6+2 with the rapier. Switch to Rapier to move the extra +3
to that weapon. Choose Perception to see +3 Perception and +2 Stealth.
Disabling **Type20 Select** restores the baseline skills and attacks.
Close without saving, remove the trial file and reload Pathfinder.
