# Checking skill and save reads in Hero Lab

Run `bun test ./verify/sheet.test.ts` to replay these observations offline.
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
