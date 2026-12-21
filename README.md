# Type20

Type20 compiles TypeScript rules and Hero Lab Classic documents into `.user` data files and `.aug` structure files.

[Harrowing](rules/harrowing.ts) · [Five Harrowing editor designs and live results](docs/harrowing.md) · [Fixed rows](examples/training.ts)

## Write an adjustment

Save a rule in `rules/` with one default export. This example gives a persistent morale bonus to initiative and two independently spendable attack penalties.

```ts
import { checks, morale, penalty, spellAdjustment } from "type20/pf1";

const setback = { target: checks.attack, effect: penalty(2).consumable() };

export default spellAdjustment({
  id: "pDrill",
  source: { name: "Training drill" },
  onAdd: [{ target: checks.initiative, effect: morale(3).persistent() }, setback, setback],
  endWhen: "manual",
});
```

Check a **READY** row to activate it for one roll. Uncheck it after the roll to mark it **USED**. Only one consumable can be **ACTIVE** at a time. Unchecking the parent pauses all effects without spending the active row. Set the parent counter to 0 for live rows or 1 to include history.

Persistent rows stay enabled while the parent is active. Use `endWhen: "allConsumed"` to end all effects when the last consumable is spent. Use `"manual"` if persistent effects should continue or the rule has no consumables.

## Build from source

Use Bun 1.4.4 or later. Tests also require Python 3 on your path as `python3`. Use trusted inputs only. Bun executes TypeScript rules directly and the test harness runs generated scripts translated into Python.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run build
bun run test
```

The build type-checks the project, lints the rules and examples, and compiles each `rules/*.ts` file except declarations. It derives the filename from `source.name` and writes `output/<name>-DSL.user` or `output/<name>-DSL.aug`. Removing a rule leaves its previous output file in place.

The package exports point to TypeScript source. You can compile a single rule directly without a prior build.

```sh
bun src/cli.ts examples/training.ts dist/training.user
```

## Install into Hero Lab Classic

### Run the probe

Run `bun run probe` to build and simulate [Type20 Check](examples/probe.ts) alone. Install it with `bun run install --rule examples/probe.ts`. This replaces `Type20-Check-DSL.user` and preserves the adjustment ID. Remove any old Type20 Fixed, Conferred or Draw test adjustments from saved test portfolios before updating.

1. Add **Type20 Check** under **Adjust → Spell Adjustments** on a disposable hero. The probe has two mock cards and never applies modifiers.
2. Select **Card 1** in the large menu, pick **Key** in the small suit menu and set the counter to **+1**. Set **Card 2** to **Hammer +2**. Switch back and forth to check that each card retains both values. Leave the Source and Duration fields alone. They contain the trace and the probe's saved state.
3. Enable the adjustment. Under **In-Play → Activated Abilities**, select a card and check its label. Check **Activate** and uncheck it to spend that card. Reopen the menu to see the remaining card. The closed menu can still display the previous selection.
4. Spend the other card and look for **2 USED**. Uncheck Type20 Check on Adjust to reset both uses while keeping the card settings.

### Verify a live reload

1. Enable **Develop → Enable Data File Debugging**. Save the test portfolio with Type20 Check off and **Adjust** visible. Ctrl+R can discard unsaved changes.
2. Press **Ctrl+R**. In **Develop → Floating Info Windows → Show Debug Output**, find the build marker printed by Bun. Changing the generated probe changes the marker.
3. Check Type20 Check, then uncheck it. The expected snapshots are `10:10:10:OFF`, `01:01:01:ON`, then `00:00:00:OFF`. Each pair holds the load flag and checkbox state for First, Pre-levels and Render in order.

Codex can verify the sequence directly with one Hero Lab window open. In the computer-use Node REPL, initialize the [reader](tools/herolab-log.mjs) once per run. Call `verify()` after reload and after each click. Wait for each reading before advancing. The last call must return `PASS`.

```js
const { startProbeTest } = await import("./tools/herolab-log.mjs");
const verify = await startProbeTest(sky);
nodeRepl.write(await verify());
```

The reader checks the current build's **Source** text and appends changed snapshots to `output/herolab.log`. It never reads old log entries to pass a test. A hidden row or rapid toggles can cause missed readings. A custom Source value prevents reporting unless it starts with `T20:`. Source can be saved with a portfolio.

See the [developer forum's debug example](https://forums.wolflair.com/threads/generating-random-attributes-and-making-them-stick.67718/), [Quick Reload guide](https://hlkitwiki.wolflair.com/index.php?title=Data_File_Development_Process) and [state reference](https://hlkitwiki.wolflair.com/index.php?title=State_Context).

### Install all rules

To check, build and install every rule in `rules/`, including Harrowing, run the following command.

```sh
bun run install
```

To use a different existing Pathfinder data directory, pass its path as an argument, for example `bun run install "D:\Hero Lab\data\pathfinder"`. The command updates matching files from this build and leaves other files alone. Plain `bun install` only installs project dependencies.

## Try Harrowing

After installing, remove any earlier Harrowing adjustment with the same IDs, including `Harrowing-Rows.user`. Reload Pathfinder data and add **Harrowing** under **Adjust → Spell Adjustments**. The original spell stays unchanged.

Harrowing stays under Spell Adjustments because [Lone Wolf describes conferred abilities as non-spell effects](https://forums.wolflair.com/threads/spell-and-conferred-ability-adjustments-id-appreciate-help-from-the-community.11561/). The conferred row test in the automated suite checks an alternative placement for a recipient. It uses [`Helper.AdjConfer` on the parent](https://forums.wolflair.com/threads/druid-wildshape-templates.10750/page-2), [an automatic tag on each bootstrapped row](https://hlkitwiki.wolflair.com/index.php?title=Bootstrap_Element_%28Data%29) and the same tag for hiding spent rows. This changes the table on the current hero. It does not send effects to another hero.

The rule draws nine cards without replacement. For true neutral, replace `DRAW` in the parent Duration field with `LG`, `LE`, `CG` or `CE`. After initialization, that field stores the row states. Leave it unchanged.

A Crown card affects attacks, all three saves, skills and initiative. Apply it manually for other d20 checks. Spend a positive card after one roll. Penalties stack and expire when all consumables are spent. Remove the parent manually when the spell ends early or its duration expires.

## Project layout

| Import | Purpose |
| --- | --- |
| `type20/core` | Symbolic selectors, modifiers, lifetimes and row definitions |
| `type20/pf1` | Pathfinder checks, alignments and modifier types |
| `type20/herolab` | Compile rules, author native data and structure documents, or combine rules with data |

## Author Hero Lab documents

Use `spellAdjustment` for row-based rules. For Hero Lab features such as procedures, items and custom editors, use [typed document entries](src/compiler/document.ts). A tuple contains a tag, its attributes and its children or script in source order. For example, this module defines a display-only spell adjustment.

```ts
import { dataFile } from "type20/herolab";

export default dataFile("Reminder", [
  ["thing", { id: "pT20Note", name: "Reminder", compset: "InPlay" },
    ["fieldval", { field: "pSource", value: "Notes" }],
    ["tag", { group: "Helper", tag: "AdjSpell" }],
    ["tag", { group: "Helper", tag: "NoIncr" }],
    ["tag", { group: "OthAdjCat", tag: "Spell" }],
  ],
]);
```

Export an array of data files and rules for a single combined `.user`. The compiler checks duplicate top-level IDs per element kind. A `dataFile` callback can receive the bundle revision for debug messages, as in [the probe](examples/probe.ts). Use a separate [structureFile](examples/form-structure.ts) for entities. The [reading form](examples/reading.ts) connects a parent adjustment to a panel and reuses a template for each child.

### Rebuild local reference files

Run this PowerShell command from the repository root. The verifier converts each file to typed TypeScript in a temporary directory under `dist`, type-checks it, compiles it with the CLI and compares the parsed XML. It checks attributes, scripts, repeated elements and child order. Formatting whitespace, comments, encoding declarations and CDATA boundaries may differ. The originals stay in place.

## Rule authoring constraints

- `drawOnce` prepares the candidate pool at build time. Hero Lab draws without replacement when the adjustment initializes. A pool supports up to 79 candidates.
- `byAlignment` gives true neutral no opposite by default. One entry in `neutralOpposition` sets a fixed opposite. Multiple entries prompt the user to choose one in Duration.
- All selectors in a rule must share the same ordered conditions and prompt. Exactly one condition must match at initialization.
- The 30-character `pDuration` field budget allows ten rows. It stores all row flags followed by each row's target and modifier keys. Keep these keys and the Hero Lab IDs stable after release so saved characters remain compatible.
- Row rule script literals must use printable ASCII and cannot contain double quotes, backslashes or `]]>`. Native documents use UTF-8 and preserve script text in CDATA.

## Verification

`bun run test` type-checks the project and tests, lints rules and examples, then runs `bun test`. You can run `bun test` directly to skip the static checks.

The Bun tests check compiler validation, alignment choices and byte-for-byte compatibility with the original Harrowing output. They also run [the Python harness](test/probe.py), which checks the XML and simulates 648 combinations of alignment, opposition and first card, plus reloading, history and the training example.

Hero Lab Classic still needs in-app verification of compilation, row visibility, Pathfinder fields, the optional `SpInfo` link and whether **ACTIVE** and **USED** states survive reopening a portfolio.
