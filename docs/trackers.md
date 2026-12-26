# Spell tracker reference

`spellAdjustment` gives a hero a fixed list of effects or a draw from a
pool. Each effect has a target, a modifier and a lifetime. See the
[worked example](dsl.md#stateful-rules) for how a draw becomes a set
of saved uses.

## Layouts

| `layout` | What the player sees |
| --- | --- |
| Omitted | One row per result, including separate rows for duplicates. |
| `{ kind: "pools", prefix: "Rly" }` | A wrench editor showing every grant counter. This is the default `"grants"` view for pools. |
| `effectPools("Rly")` | The `"effects"` view shows granted pools, including exhausted ones. **Edit effects** opens separate grids for consumable and persistent effects. |
| `effectPools("Rly", { reroll: true })` | Adds a confirmed redraw. Requires a sampled rule and the effects view. |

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
can change these defaults. When two pools would both read **Will +1**,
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

Pooled trackers never import a reading from personal Duration text.
The pre-release row-to-pool conversion has been retired. Existing P1 and
P2 data still load from their saved fields. Row trackers continue to use
Duration for their own records.

## Draws and selectors

- `draw(items, count, { replacement: false })` samples without replacement. For more than 79
  candidates the compiler uses ordinal sampling. `draw(items, count,
  { replacement: true })` allows repeat outcomes.
- [`drawRaces`](../examples/wild-watch.ts) samples installed races.
  `drawNative` samples installed definitions or character picks at runtime.
  `program.samplePick` selects one matching pick on the current hero.
- `byAlignment` gives True Neutral no opposite by default. A single
  `neutralOpposition` entry fixes the opposite. With several entries, the
  effects view offers buttons. Rows and the grants view use Duration.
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
