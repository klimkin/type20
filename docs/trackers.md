# Spell tracker reference

`spellAdjustment` gives a hero a fixed list of effects or a draw from a
pool. Each effect has a target, a modifier and a lifetime. See the
[worked example](dsl.md#stateful-rules) for how a draw becomes a set
of saved uses.

## Layouts

| `layout` | What the player sees |
| --- | --- |
| Omitted | One row per result, including separate rows for duplicates. |
| `effectPools("Rly")` | Shows granted pools, including exhausted ones. **Edit effects** opens separate grids for consumable and persistent effects. |
| `effectPools("Rly", { reroll: true })` | Adds a confirmed redraw. Requires a sampled rule. |
| `effectPools("Rly", { editor: "counters" })` | Use arrows to change both counts. **Drawn** (or **Max** for fixed grants) counts awards. Only consumable effects have **Used** arrows. Requires a cost of one charge per use. |

For the counters editor, optional `targetOrder` lists each target once,
for example `[checks.will, checks.attack]`. One-use effects fill the grid
across each row. Ongoing effects fill the left column first. Saved counts
and In-Play slots keep their original order.

The compiler passes each row's slot to shared procedures. In a pooled
tracker the same check validates a saved reading and a proposed edit.
It also calculates the granted and remaining uses and whether the reading
has ended. The editor keeps separate references to the native controls
because Drawn and Used belong to different Hero Lab component sets.

Consumable rows use **READY**, **ACTIVE** and **USED**. Check a ready row
before the roll and uncheck it to spend the use. **ONGOING** rows stay
active while the parent is enabled. The parent counter selects live rows
at 0 or includes history at 1. In [Training drill](../examples/training.ts)
the two penalties are separate uses.

Pools combine identical target and modifier keys into one counter. A pair
can have only one lifetime. Persistent effects follow the parent. Additive
modifiers stack and maximum modifiers compete. The default policy allows
one active consumable at a time, spends one use on deactivation and pauses
when the parent is disabled. [Tracker policies](dsl.md#choose-a-policy-and-an-editor)
can change these defaults. Activation and spending hooks require a consumable effect. `onReset` requires `reroll: true`. When two pools would both read **Will +1**,
the editor and In-Play include the modifier name, such as **Will +1 luck**
and **Will +1 morale**.

`endWhen: "manual"` keeps persistent effects until the parent is switched
off or removed. With `"allConsumed"`, spending the last available use
ends them once the active roll finishes. If a draw grants no uses, its
persistent effects stay active in both layouts. A rule that can only grant
persistent effects must use `"manual"`.

A malformed version, length, count, status or spent character locks
the standard editor and prevents rerolls. The counter buttons also check
the complete saved record before writing. A valid but incomplete allocation
remains editable so you can finish assigning it.

Row trackers store their results in Duration. Pooled trackers use a
separate saved field and leave personal Duration text alone.

## Draws and selectors

- `draw(items, count, { replacement: false })` samples without replacement. For more than 79
  candidates the compiler uses ordinal sampling. `draw(items, count,
  { replacement: true })` allows repeat outcomes.
- [`drawRaces`](../examples/wild-watch.ts) samples installed races.
  `drawNative` samples installed definitions or character picks at runtime.
  `program.samplePick` selects one matching pick on the current hero.
- `byAlignment` gives True Neutral no opposite by default. A single
  `neutralOpposition` entry fixes the opposite. With several entries, the
  pool editor offers buttons. Rows use Duration.
- All selectors in a rule share the same ordered conditions and prompt.
  Exactly one condition must match at initialization.

## How pools count a draw

The compiler counts fixed outcomes ahead of time. For a sample, it maps
each possible result to a counter. Hero Lab increments that counter for
each pick and saves the counts once the entire draw succeeds. A failed
reroll leaves the old reading and the editor state intact. Row trackers
retain individual results in draw order.

See the [tracker checks](simulator.md#tracker-checks) for the observed
effects of rerolling, activating and spending uses.

## Storage limits

| Layout | Default storage |
| --- | --- |
| Rows | `pDuration` holds up to 30 characters for ten rows. Flags come first, then each row's target and modifier keys. |
| Pools | Notes holds 64 characters. The two-character version leaves 62. Each distinct pool takes one character for the grant count. A consumable takes two more for status and spending. |
| `P1` pools | Decimal counters for up to nine grants. |
| `P2` pools | Base-36 counters for 10–35 grants. |

The batch size determines the default counter encoding and version.
[Watch reserve](../examples/advanced/reserve.ts) uses base-36 counters for twelve
uses and overrides the version label with `W1`.

A pool prefix must be unique and contain one to five Hero Lab ID characters,
starting with a letter. Keep IDs, keys and pool order stable for
[saved characters](commands.md#saved-character-compatibility). Row script
literals require printable ASCII and exclude double quotes, backslashes
and `]]>`. Imported documents preserve script text in CDATA.

## Activation costs in Classic

A pool pays for its own activation. On December 28, Classic displayed
**2/2 – Ended** for one Will charge and one Fortitude charge at cost 2
with automatic expiry. With manual expiry neither could activate.
Type20 requires at least one possible draw with enough copies of the
same consumable effect. Separate selector branches and persistent rows
cannot contribute to that payment. Random draws can still fall short.

In the payable control, two Will charges appeared as **2/2**. Activating
the effect spent both, raised Will from +0 to +1 and showed **0/2**.
Switching it off restored Will and removed the activation.

## Spell information

Use the same lowercase school names as wondrous items. For example,
`reference: { name: "Fireball", level: 3, school: "evocation" }` links
the help button to the installed spell if the lookup finds one match.

On December 28 a direct lowercase tag failed to find Fireball. Classic
reported these school IDs for Shield, Mage Armor, Detect Magic, Sleep,
Fireball, Invisibility, Fear, Haste and Wish, in order. They were
`Abjur`, `Conjur`, `Divination`, `Enchant`, `Evocation`, `Illusion`,
`Necromancy`, `Transmutat` and `Universal`. With the mapping in place,
the single-row help displayed Fireball and the pooled help displayed
Haste. The spell text came from Classic.
