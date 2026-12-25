# Type20

Type20 compiles TypeScript rules and Hero Lab Classic documents into `.user` data files and `.aug` structure files.

[How the DSL works](docs/dsl.md) · [Harrowing rule](rules/harrowing.ts) · [Using the pool tracker](docs/harrowing.md) · [Fixed rows](examples/training.ts)

[Effect semantics](docs/semantics.md) · [Product principles](docs/PRODUCT.md) · [Design principles](docs/DESIGN.md)

[Hero Lab files](docs/hero-lab-files.md) · [Pathfinder Editor inventory](docs/editor-inventory.md) · [Native PolyForm](docs/poly-form.md) · [Shared abilities and resources](examples/shared-abilities.ts)

## Write an adjustment

For equipment, skill bonuses, conferred abilities and transformations, see
[Authoring adjustments](docs/adjustments.md). [Beast Shape I–IV](docs/beast-shape.md) and Harrowing build by default. The [adjustment examples](examples/adjustments.ts) build separately.

Upgrading from the Beast Shape profile menus? [Record your old choices before
installing](docs/beast-shape.md#moving-an-existing-portfolio-to-native-forms).
Reselect them in the native wrench and save a copy.

Save a rule in `rules/` with one default export. This example gives a persistent morale bonus to initiative and two independently spendable attack penalties.

```ts
import { checks, morale, penalty, spellAdjustment } from "type20/pf1";

const setback = { target: checks.attack, effect: penalty(2).consumable() };

export default spellAdjustment({
  id: "pT20Drill",
  source: { name: "Training drill" },
  onAdd: [{ target: checks.initiative, effect: morale(3).persistent() }, setback, setback],
  endWhen: "manual",
});
```

Check a **READY** row to activate it for one roll. Uncheck it after the roll to mark it **USED**. Only one consumable can be **ACTIVE** at a time. Unchecking the parent pauses all effects without spending the active row. Set the parent counter to 0 for live rows or 1 to include history.

Persistent rows stay enabled while the parent is active. Use `endWhen: "allConsumed"` to end all effects when the last consumable is spent. Use `"manual"` if persistent effects should continue or the rule has no consumables.

## Build from source

Use Bun 1.5.0 or later. Use trusted inputs only. Bun executes TypeScript rules directly. The tests interpret the generated Hero Lab script subset in TypeScript.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run build
bun test
bun run verify
```

The build runs `bun run check`, which uses Bun’s built-in type checker for the project and linter for rules, examples and diagnostics. It then compiles each `rules/*.ts` file except declarations. The default filename is `output/Type20-<name>-DSL.user` or `output/Type20-<name>-DSL.aug`, derived from `source.name`. A module may export `outputName` for a stable filename across releases. Pooled rules generate both files together. The CLI adds `Type20-` once to the filename, including for custom output paths. Removing a rule leaves its previous output in place.

The package exports point to TypeScript source. You can compile a single rule directly without a prior build.

```sh
bun src/cli.ts examples/training.ts dist/Type20-training.user
```

Run `bun src/cli.ts explain examples/gear.ts` (or `type20 explain examples/gear.ts`)
to inspect dependencies and scheduled effects without writing files.
The report describes the compiled rule. Hero Lab determines character
values at runtime. Explicit scripts are marked as opaque.

## Install into Hero Lab Classic

### Run the probe

Run `bun run probe` to build and simulate [Type20 Check](diagnostics/probe.ts) alone. Install it with `bun run install --rule diagnostics/probe.ts`. This replaces `Type20-Check-DSL.user` and preserves the adjustment ID. Remove any old Type20 Fixed, Conferred or Draw test adjustments from saved test portfolios before updating.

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

If you used the old Harrowing ID, [record the counts and spent uses](docs/harrowing.md#upgrading) before upgrading.

Install both files with `bun run install`, reload Pathfinder and choose the hero's alignment. Add **Harrowing** under **Adjust → Spell Adjustments**. Check the draw or enter a paper reading in the wrench. Adjust shows remaining uses across the reading, and each In-Play row shows its own remaining and total uses. On **In-Play → Activated Abilities**, check one bonus before a roll and uncheck it afterward to spend a use. See the [full instructions](docs/harrowing.md). The original spell stays unchanged.

Harrowing stays under Spell Adjustments because [Lone Wolf describes conferred abilities as non-spell effects](https://forums.wolflair.com/threads/spell-and-conferred-ability-adjustments-id-appreciate-help-from-the-community.11561/). The conferred row test in the automated suite checks an alternative placement for a recipient. It uses [`Helper.AdjConfer` on the parent](https://forums.wolflair.com/threads/druid-wildshape-templates.10750/page-2), [an automatic tag on each bootstrapped row](https://hlkitwiki.wolflair.com/index.php?title=Bootstrap_Element_%28Data%29) and the same tag for hiding spent rows. This changes the table on the current hero. It does not send effects to another hero.

Hero Lab draws nine distinct cards once. For True Neutral, choose the opposite alignment in the wrench. **Edit effects** reveals separate counters for one-use bonuses and permanent penalties. Confirm **Reroll** to replace the reading and reset spending. Duration is free for notes.

A Crown card affects attacks, all three saves, skills and initiative. Apply it manually for other d20 checks. Spend a positive card after one roll. Penalties stack and remain after the last use. Uncheck Harrowing to pause them or remove it when the spell ends.

## Project layout

| Import | Purpose |
| --- | --- |
| `type20/core` | Low-level programs, symbolic selectors, modifiers and tracker editors |
| `type20/pf1` | Pathfinder checks, alignments and modifier types |
| `type20/bonus-items` | Custom magic item preset and square pricing formula |
| `type20/herolab` | Compile rules, author native data and structure documents, or combine rules with data |

## Reuse the pooled layout

Set `layout: { kind: "pools", prefix: "Rly" }` on a `spellAdjustment`. The compiler groups matching target and modifier keys, creates a counter for each grant and exposes available consumables on In-Play. Persistent effects follow the parent automatically. The modifier controls how repeated grants combine. Additive effects stack and maximum effects compete. Use `endWhen` to choose expiry independently.

Add `view: "effects"` to that layout to show only granted pools in the wrench, including spent ones. **Edit effects** switches to separate grids for consumable and persistent effects. For sampled rules, add `reroll: true` with this view to offer a confirmed redraw. The editor stores spend history privately and wraps choice buttons to fit the available width. The [tracker DSL](docs/dsl.md#reuse-the-parts-of-a-tracker) also exposes actions on activation, spending and reroll. The default pooled view is `"grants"`, which shows every counter.

The same layout works for `drawOnce` and fixed arrays, including the [training drill](examples/training.ts) with two consumable penalties and a persistent morale bonus. Omitting the layout keeps the row editor. Choose a stable, unique ID prefix of one to five characters. The P1 editor stores up to nine grants. Each distinct pool costs one character plus two more for consumables, with 62 characters available after the version. Each target and modifier pair must have a single lifetime.

The CLI writes the linked structure alongside the data. When using the compiler directly, call `compile(rule)` for the data and compile the result of `companion(rule)` when defined.

## Author Hero Lab documents

Use the DSL for game rules. Extend it when a rule needs new behavior. The compiler and importer use [typed document entries](src/compiler/document.ts) for Hero Lab structures such as procedures, items and custom editors. A tuple contains a tag, its attributes and its children or script in source order. For example, this module defines a display-only spell adjustment.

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

Export an array of data files and rules for a single combined `.user`. The compiler checks duplicate top-level IDs per element kind. A `dataFile` callback can receive the bundle revision for debug messages, as in [the probe](diagnostics/probe.ts). Use `structureFile` for standalone entities or pass them as the third argument to `dataFile` for an automatic companion. The [Pathfinder tracker](src/pf1/tracker.ts) binds the wrench template to the parent adjustment.

### Check the XML importer

Run this PowerShell command from the repository root. The verifier converts each file to typed TypeScript in a temporary directory under `dist`, type-checks it, compiles it with the CLI and compares the parsed XML. It checks attributes, scripts, repeated elements and child order. Formatting whitespace, comments, encoding declarations and CDATA boundaries may differ. The originals stay in place.

## Rule authoring constraints

- `drawOnce` prepares the candidate pool at build time. Hero Lab draws without replacement when the adjustment initializes. For pools larger than 79 candidates it samples by ordinal. Use [drawRaces](examples/wild-watch.ts) for installed races and `drawNative` for other installed definitions or character picks at runtime. Use `draw(items, count, { replacement: true })` for repeatable outcomes or `program.samplePick` for a matching pick on the current hero.
- `byAlignment` gives true neutral no opposite by default. One entry in `neutralOpposition` sets a fixed opposite. Multiple entries give the effects view a choice of buttons. The row and default grants layouts use Duration for that input.
- All selectors in a rule must share the same ordered conditions and prompt. Exactly one condition must match at initialization.
- For the row layout, the 30-character `pDuration` field budget allows ten rows. It stores all row flags followed by each row's target and modifier keys. Keep these keys and the Hero Lab IDs stable after release so saved characters remain compatible.
- Row rule script literals must use printable ASCII and cannot contain double quotes, backslashes or `]]>`. Native documents use UTF-8 and preserve script text in CDATA.

## Verification

| Command | Coverage |
| --- | --- |
| `bun test` or `bun run test` | Fast unit tests in `test/`, including compiler output and simulator primitives |
| `bun run verify:sim` | Focused [character simulation](docs/simulator.md), live reference cases and 12,000 generated cases by default |
| `bun run verify` | Includes the simulation suite, offline builds, saved layouts, XML round trips and [20,000 generated cases in total](docs/property-testing.md) |
| `bun run test:all` | Type checking, linting, unit tests and offline verification |

Use `bun test` while editing, then `bun run verify:sim` when changing
effects or scheduling. Run `bun run test:all` before publishing. It runs
each offline tier once. Simulation runs in memory. Verification builds use
temporary directories and leave `output/` untouched.

### Saved character compatibility

`bun run verify` compares every rule and example with the [saved layouts](verify/fixtures/save-layouts.json)
from `0f0a05d` plus the feat menu examples from `f449563`.
Run `bun tools/save-compatibility.ts` for this check alone.
It checks record IDs, adjustment and feat menu order and criteria, purchase controls, counter
ranges, activation slots and packed tracker layouts. A renamed source or changed
filter also requires review. New records may be added freely.

Keep the baseline until a release is ready. After reviewing changes and planning
any needed migration, run `bun tools/save-compatibility.ts --write` and review
the resulting diff before committing it. This check compares definitions. It
cannot migrate portfolios or infer changes in the meaning of arbitrary scripts.
See the [live menu and bonus checks](docs/bonus-verification.md).

The Bun tests cover compiler validation, linked structures, combined documents and byte compatibility of the original row layout. The [TypeScript simulator](test/simulation/reading.ts) simulates both layouts across 648 combinations of alignment, opposition and first card. It also checks pool spending, expiry, pause, legacy state conversion and an independent fixed rule. A manual Hero Lab save and reload on a separate Test portfolio preserved all seven spent uses and both permanent penalties. The automated suite runs without Hero Lab.
