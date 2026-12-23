# Harrowing

**Already have a reading saved in an older version?** Follow [Upgrading](#upgrading) first to preserve the draw and spent uses.

Run `bun run install --rule rules/harrowing.ts` to build and install both `Type20-Harrowing-DSL.user` and `Type20-Harrowing-DSL.aug`. Keep the files together. The installer renames matching copies of `Harrowing-DSL.user` and `Harrowing-DSL.aug` so Hero Lab loads each definition once. If an older file differs, review it and move it outside the data directory before upgrading.

The numbered trials have been retired. If upgrading another installation, remove the old `Harrowing-Designs-DSL.user` and `Harrowing-Designs-DSL.aug` together after removing those previews from saved portfolios.

## Start a reading

1. Choose the recipient’s alignment on **Background**, then add **Harrowing** under **Adjust → Spell Adjustments**. Hero Lab draws nine distinct cards from a 54-card deck. For True Neutral, open the wrench and select **LG**, **LE**, **CG** or **CE** as the opposite to start the draw.
2. Use the checkbox on **Adjust** to switch the spell on or off. **Harrowing (6/8)** means six of eight one-use bonuses remain. When those run out, the title shows **Harrowing (0/8) - Ended** and the penalties stop. **Duration** is free for your notes.
3. Open the **wrench** to see the reading. Each bonus shows remaining uses divided by the original count. **Reflex +1** with **2 / 2** gives two separate rolls at +1. **Reflex +2** with **1 / 1** gives one roll at +2. Each permanent effect shows its combined modifier once.

## Enter a paper reading

If alignment is missing, the wrench opens directly on the paper counters. For an existing draw, open the wrench and check **Edit effects**. The top section has twelve bonus counters. The bottom section has six permanent penalty counters. Each counter counts cards. For example, set **Reflex −1** to **2** for a total penalty of −2.

Replace the generated counts with your paper results, including zeros. You can also enter counts without choosing an alignment. Aim for **9 / 9 assigned** across both sections. A message tells you how many to add or remove. Spending pauses during an invalid edit, and enabled penalties continue to apply. Each bonus count must cover all uses already spent. Uncheck **Edit effects** to return to the compact reading.

| Suit | Sheet checks |
| --- | --- |
| Hammer | Attacks |
| Key | Reflex |
| Shield | Fortitude |
| Book | Skills |
| Star | Will |
| Crown | All five above and initiative. Handle other d20 checks manually. |

## Spend a use

On **In-Play → Activated Abilities**, check **Activate** for one pool before the roll. The bonus applies immediately. Uncheck after the roll to spend **one** use. The count falls and the bonus comes off the sheet. Empty pools disappear from In-Play. The wrench still shows their history.

**Example** With two Fortitude +1 uses, a +2 Fortitude save becomes +3 while active. Unchecking returns it to +2 and leaves one use.

Only one bonus can apply at a time. The In-Play checkbox marks the current roll. In the wrench, a dot and a green highlight mark that same bonus. Exhausted bonuses stay visible in gray with zero remaining. Unchecking the spell dims the whole reading.

Matching alignment gives +2 luck, the opposite gives a permanent −1, and other cards give +1 luck. Only the highest applicable luck bonus applies. Penalties stack, including any overlapping Crown penalty.

## Pause, end or replace the reading

- **Pause** by unchecking Harrowing on Adjust. This suspends every effect. Rechecking restores the reading, including any active roll, without spending or refilling a use.
- **Spending the last bonus ends the penalties.** Harrowing stays switched on and the wrench shows them in gray. If you restore a use under **Edit effects**, they apply again. Remove the adjustment when you no longer need the reading.
- **A reading with only penalties never ends by itself.** It has no bonus to spend. A nine-card draw has at most six penalties, so this can only come from counts you enter. Switch Harrowing off to stop them.
- **Reroll** in the wrench starts another reading. Confirm to replace all nine results, including manual edits, and reset active and spent uses. Cancelling preserves everything. The spell switch and Duration note stay as they were. If the button is missing, set an alignment on Background and choose an opposite for True Neutral. Once a reading exists, changing the selection only affects the next draw.

## Upgrading

The new version stores the reading on the adjustment itself. It reserves the adjustment’s **Notes** field. Use **Duration** for your own text. The adjustment ID stays the same, but a regular installation cannot read the retired child records on its own.

For a saved pooled reading, keep the original portfolio intact. If you already opened it with the regular build, close without saving and start from the original.

1. Install the temporary transfer build with `bun run install --rule examples/transfer-harrowing.ts`. It replaces the same file pair and temporarily restores the old counter definitions.
2. Reload Pathfinder and open each original portfolio. Compare the wrench counts and spent uses. Save a **new copy** of each portfolio. If the reading differs, keep the original and stop.
3. Install the regular build with `bun run install --rule rules/harrowing.ts`. Reload Pathfinder and open the copies. Classic may report orphaned picks named `TsHEdit` and `TsHC00` through `TsHC52` on this first load. Check the counts again before saving. Investigate any unrelated warnings separately.
4. Save and reopen each copy. On Test the warning cleared after saving and the spent uses remained correct.

The earlier nine-row encoding in Duration has a separate automatic conversion tested in simulation only. Back up these portfolios too.
