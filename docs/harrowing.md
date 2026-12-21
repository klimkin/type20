# Harrowing from a paper reading

**Recommendation** — use one **Spell Adjustment** with a wrench that opens the nine-card grid. Use one **In-Play → Activated Abilities** entry to spend a bonus. Both views should read the same card states. This combines designs 4 and 1 below. The two parts ran separately on a test character. Their integration is still a proposal.

The prototypes all use **Type20 Check** and preview results without modifying character stats. The [existing Harrowing rule](../rules/harrowing.ts) still draws cards and uses multiple rows.

## What the player should see

1. Add Harrowing once. Choose manual entry for an existing reading. Enter all nine results in paper order, including duplicates. Reopen the same editor with the wrench to make corrections.
2. On Adjust, show the master checkbox and a short summary such as `ON Reflex +1 / 1 used`. In the editor, show the target and signed amount on every card. Keep ongoing penalties visible alongside the selected bonus.
3. On In-Play, choose a ready card, activate it for the roll, then uncheck it to mark it used. Include the card number in the label so two identical results remain distinguishable. A selection alone never applies a bonus.
4. Turning the parent off should suspend every modifier and retain the reading and use history. Resuming should restore the previous state. A new reading should require a separate, deliberate reset.

The **applied** column describes the intended production behavior for four example cards. The live prototypes only display the labels.

| Parent | Card label | Applied while ON | When switched OFF |
| --- | --- | --- | --- |
| ON | #1 USED Attack +2 | None, already spent | USED Attack +2 |
| ON | #2 ACTIVE Reflex +1 | +1 luck to Reflex for this roll | OFF Reflex +1 |
| ON | #3 ONGOING Fortitude -1 | −1 to Fortitude | OFF Fortitude -1 |
| ON | #4 READY Skills +1 | None until activated | OFF Skills +1 |

## Five live prototypes

| Design | What worked on Test | Trade-off |
| --- | --- | --- |
| **1. [Inline editor and In-Play picker](../examples/probe.ts)** | Swapping slots restored Key +2 and Hammer +1 independently. On a fresh run, Card 1 changed from READY Attack +1 to ACTIVE, then USED. Only Card 2 remained available, showing READY Reflex +2 and one use. The parent displayed OFF when disabled. | Compact and needs only a `.user`. Editing nine slots one at a time would be slow. This two-card demo resets uses on OFF for repeatable testing. |
| **2. [Single-line paper entry](../examples/paper.ts)** | Pasting nine codes into Duration showed seven ready and two penalties. A bad sixth code, `Z1`, reported `Check card 6`. Correcting it to `C-` showed six ready and three penalties. | Fast for a prepared reading. The field clips the text and provides no per-card history. |
| **3. [Named dropdowns](../examples/form.ts)** | A form opened on add and reopened from the wrench. Each of two slots displayed readable choices such as Hammer +1 and Key +2. | No code legend needed. I could verify the menus rendered, but could not confirm changed choices persisted through the modal dialog. |
| **4. [Nine-card grid](../examples/grid.ts)** | Nine independent cells appeared behind one adjustment. Card 1 changed from READY Attack +2 to ACTIVE to USED. Card 2 became ACTIVE Reflex +1. The parent went from `ON Reflex +1 / 1 used` to `OFF / 1 used` and back. The grid retained the spent card and showed ongoing Fortitude and Skills penalties while enabled. | Best view of the complete reading. Counters 0, 1 and 2 represent state and can look like bonus amounts. Replace them with named states for production. I verified counter edits live and code changes in simulation only. |
| **5. [Counts by suit](../examples/totals.ts)** | Six rows of +1, +2 and −1 counts detected a tenth card as `10/9 cards`. Removing a Book penalty restored a valid reading with eight ready and one penalty. | Useful for a tally sheet. Counts preserve two +1 uses separately from a +2, but lose card order and individual history. |

For designs 2 and 4, the example reading is `H2 K1 S- B1 T2 C1 H1 K2 B-`. The letters stand for Hammer (attack), Key (Reflex), Shield (Fortitude), Book (skills), Star (Will) and Crown (any d20). The second character means +1, +2 or an ongoing −1. These are resolved results from paper. A manual entry should never trigger a new draw.

## Hero Lab constraints

- Keep the spell on the recipient under Spell Adjustments. The [Pathfinder forum discussion](https://forums.wolflair.com/threads/spell-and-conferred-ability-adjustments-id-appreciate-help-from-the-community.11561/) distinguishes spells from conferred abilities. The local [Mutagen tutorial](file:///C:/ProgramData/Hero%20Lab/data/pathfinder/authoring/pathfinderedittut7.htm#specials_2) illustrates separating preparation from later use.
- After spending a card, the closed picker still showed its name. The open list correctly excluded it. The [developer discussion of clearing a chosen value](https://forums.wolflair.com/threads/clear-usrchosen1-chosen.62090/) explains the constraint. Derive the label and eligibility from stored state. Treat the menu as a request.
- A dedicated form can keep child records off the visible adjustment list. The [layout reference](https://hlkitwiki.wolflair.com/index.php?title=Layout_Element_%28Data%29) describes repeated template references and the [edit control reference](https://hlkitwiki.wolflair.com/index.php?title=Edit_Element_%28Data%29) describes field binding. The [shared form builder](../examples/reading.ts) gives each cell its own child pick and reference.

## Reproduce the experiments

Build one variant at a time. All five share `pT20Check` and the same output name. The three wrench forms (3–5) also need the same companion structure. For example, build the grid pair with these commands.

```sh
bun src/cli.ts examples/form-structure.ts
bun src/cli.ts examples/grid.ts
```

On a disposable test portfolio, remove the previous Type20 Check before switching variants. Keep its saved state out of the next variant. Install the pair with `bun run install --rule examples/form-structure.ts` and `bun run install --rule examples/grid.ts` before reloading. Add Type20 Check under Adjust → Spell Adjustments. To return to the standalone demo, remove the test adjustment, install only `examples/probe.ts`, remove only the companion `Type20-Check-DSL.aug` from the test data directory and reload. Ctrl+R can discard unsaved portfolio changes.

The [standalone probe instructions](../README.md#run-the-probe) cover debug tracing. Only that variant publishes the three-phase trace. The latest live run ended at `T20:d5f34246:00:00:00:OFF`.

## Verification boundary

`bun run test` covers simulated edits, invalid input, multiple active cards, spending, pause and restoration, plus the existing Harrowing output. The grid flags multiple active cards with `Choose one`. Production should block a second activation. Before shipping, verify the combined editor and picker, save and reopen a disposable portfolio, and check actual sheet deltas, stacking and expiry. No portfolio was saved during these experiments.

The [document verifier](../tools/verify_herolab.py) rebuilt all three local references through typed modules in a temporary directory. The comparison included the document roots.

| Reference | Elements matched | Coverage |
| --- | ---: | --- |

This establishes XML equivalence for the installed examples. Loading rebuilt copies beside the originals would duplicate IDs, so the live tests used separate Type20 IDs.
