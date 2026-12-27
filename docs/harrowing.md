# Harrowing

Run `bun run install --rule rules/harrowing.ts` from the repository root.
Keep `Type20-Harrowing-DSL.user` and `Type20-Harrowing-DSL.aug` together.
If the installer reports a conflicting file, review it and move the duplicate
outside the data directory before installing.

## Start a reading

1. Choose the recipient’s alignment on **Background**, then add **Harrowing** under **Adjust → Spell Adjustments**. Hero Lab draws nine distinct cards from a 54-card deck. For True Neutral, open the wrench and select **LG**, **LE**, **CG** or **CE** in the header as the opposite to start the draw.
2. Use the checkbox on **Adjust** to switch the spell on or off. **Harrowing (6/8)** means six of eight one-use bonuses remain. When those run out, the title shows **Harrowing (0/8) - Ended** and the penalties stop. **Duration** is free for your notes.
3. Open the **wrench** to see or correct the reading. Use **?** for the spell memo. The bonus rows run from **Fortitude** through **Reflex**, **Will**, **Attack**, **Skills** and **Any d20**. Each row has +1 on the left and +2 on the right.

Under **Ongoing penalties**, the left column lists Fortitude, Reflex and
Will. The right column lists Attack, Skills and Any d20.

## Enter or correct a reading

You can enter a paper reading even without an alignment. The controls are always available in the wrench.

- Use the **Drawn** arrows to count cards from **0** to **9**. For example, two **Reflex +1** cards give two rolls at +1. Two **Reflex −1** cards give an ongoing −2 penalty.
- Use the **Used** arrows to spend or restore rolls. Used must stay between zero and Drawn. Finish an active roll before correcting that bonus, even if the spell is paused.
- Aim for **9 / 9 assigned** across bonuses and penalties. Lower one count before raising another. Spending pauses while the reading is incomplete. Enabled penalties still apply.

Check the totals at the bottom after a correction.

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

Matching alignment gives +2 luck, the opposite gives an ongoing −1, and other cards give +1 luck. Only the highest applicable luck bonus applies. Penalties stack, including any overlapping Crown penalty.

## Pause, end or replace the reading

- **Pause** by unchecking Harrowing on Adjust. This suspends every effect. Rechecking restores the reading, including any active roll, without spending or refilling a use.
- **Spending the last bonus ends the penalties.** Harrowing stays switched on and the wrench shows them in gray. If you reduce **Used** to restore a roll, the penalties apply again. Remove the adjustment when you no longer need the reading.
- **A reading with only penalties never ends by itself.** It has no bonus to spend. A nine-card draw has at most six penalties, so this can only come from counts you enter. Switch Harrowing off to stop them.
- **Reroll** in the wrench starts another reading. Confirm to replace all nine results, including manual edits, and reset active and spent uses. Cancelling preserves everything. The spell switch and Duration note stay as they were. If the button is missing, set an alignment on Background and choose an opposite for True Neutral. Once a reading exists, changing the selection only affects the next draw.
