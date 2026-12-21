# Harrowing

Run `bun run install` to build and install both `Harrowing-DSL.user` and `Harrowing-DSL.aug`. Keep the files together. The numbered trials have been retired. If upgrading another installation, remove the old `Harrowing-Designs-DSL.user` and `Harrowing-Designs-DSL.aug` together after removing those previews from saved portfolios.

## Start a reading

1. Choose the recipient’s alignment on **Background**, then add **Harrowing** under **Adjust → Spell Adjustments**. Hero Lab draws nine distinct cards from a 54-card deck. For True Neutral, open the wrench and select **LG**, **LE**, **CG** or **CE** as the opposite to start the draw.
2. Use the single **Adjust** row to check the spell and switch it on or off. The row shows uses left, the active bonus during a roll, or the number of penalties still applied after the last use. **Duration** is available for your own notes.
3. Open the **wrench** to see the full reading. **One-use bonuses** lists the grants and their use history. **Reflex +1 x2** gives two separate rolls at +1. **Reflex +2** gives one roll at +2. **Permanent effects** shows the penalties currently in the reading.

## Enter a paper reading

Open the wrench and check **Edit effects**. The top section has twelve bonus counters. The bottom section has six permanent penalty counters. Each counter counts cards. For example, set **Reflex −1** to **2** for a total penalty of −2.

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

Only one bonus can be active at a time. **READY** means the use is available. **ACTIVE** means it applies to the roll. **SPENT** means all uses of that bonus are gone. Matching alignment gives +2 luck, the opposite gives a permanent −1, and other cards give +1 luck. Only the highest applicable luck bonus applies. Penalties stack, including any overlapping Crown penalty.

## Pause, end or replace the reading

- **Pause** by unchecking Harrowing on Adjust. This suspends every effect. Rechecking restores the reading, including any active roll, without spending or refilling a use.
- **Spending the last bonus leaves permanent penalties in place.** For example, Reflex −1 and Crown −1 still give −2 to Reflex. Switch Harrowing off to stop them. Remove the adjustment when the spell ends.
- **Reroll** in the wrench starts another reading. Confirm to replace all nine results, including manual edits, and reset active and spent uses. Cancelling preserves everything. The spell switch and Duration note stay as they were. If the button is missing, set an alignment on Background and choose an opposite for True Neutral. Once a reading exists, changing the selection only affects the next draw.

## Upgrading

[The rule](../rules/harrowing.ts) keeps the earlier adjustment ID. Older pooled versions displayed letters such as `RRRR` in Duration. Each `R` marked a possible bonus pool as ready. The editor now keeps this history privately. A recognized old reading moves automatically when opened. Back up older portfolios before upgrading, especially those using the original nine-row layout, whose conversion has only been tested in simulation.
