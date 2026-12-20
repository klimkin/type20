# Type20

Type20 is a TypeScript DSL for tabletop rules. It compiles Pathfinder 1e adjustments into Hero Lab Classic `.user` files.

[Harrowing](rules/harrowing.ts) · [Fixed rows](examples/training.ts)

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

The build type-checks the project, lints the rules and examples, and compiles each `rules/*.ts` file except declarations. It derives the filename from `source.name` and writes `output/<name>-DSL.user`. Removing a rule leaves its previous output file in place.

The package exports point to TypeScript source. You can compile a single rule directly without a prior build.

```sh
bun src/cli.ts examples/training.ts dist/training.user
```

## Install into Hero Lab Classic

### Check the installation without changing stats

Run this from the project root to install only [Type20 Check](examples/check.ts) into `C:\ProgramData\Hero Lab\data\pathfinder`. It leaves Harrowing and other installed files alone.

```sh
bun run install --rule examples/check.ts
```

1. Reload Pathfinder data and open a temporary character.
2. Under **Adjust → Spell Adjustments**, add **Type20 Check**.
3. Check and uncheck the row. Its name should change from **Type20 Check - OFF** to **Type20 Check - ON** and back. The only script updates the row's display name.

Remove the adjustment or close the temporary character without saving. To remove the example from the list, delete `Type20-Check-DSL.user` from the data directory and reload Pathfinder.

### Install all rules

To check, build and install every rule in `rules/`, including Harrowing, run the following command.

```sh
bun run install
```

To use a different existing Pathfinder data directory, pass its path as an argument, for example `bun run install "D:\Hero Lab\data\pathfinder"`. The command updates matching files from this build and leaves other files alone. Plain `bun install` only installs project dependencies.

## Try Harrowing

After installing, remove any earlier Harrowing adjustment with the same IDs, including `Harrowing-Rows.user`. Reload Pathfinder data and add **Harrowing** under **Adjust → Spell Adjustments**. The original spell stays unchanged.

The rule draws nine cards without replacement. For true neutral, replace `DRAW` in the parent Duration field with `LG`, `LE`, `CG` or `CE`. After initialization, that field stores the row states. Leave it unchanged.

A Crown card affects attacks, all three saves, skills and initiative. Apply it manually for other d20 checks. Spend a positive card after one roll. Penalties stack and expire when all consumables are spent. Remove the parent manually when the spell ends early or its duration expires.

## Project layout

| Import | Purpose |
| --- | --- |
| `type20/core` | Symbolic selectors, modifiers, lifetimes and row definitions |
| `type20/pf1` | Pathfinder checks, alignments and modifier types |
| `type20/herolab` | Compile a definition into Hero Lab Classic XML |

## Rule authoring constraints

- `drawOnce` prepares the candidate pool at build time. Hero Lab draws without replacement when the adjustment initializes. A pool supports up to 79 candidates.
- `byAlignment` gives true neutral no opposite by default. One entry in `neutralOpposition` sets a fixed opposite. Multiple entries prompt the user to choose one in Duration.
- All selectors in a rule must share the same ordered conditions and prompt. Exactly one condition must match at initialization.
- The 30-character `pDuration` field budget allows ten rows. It stores all row flags followed by each row's target and modifier keys. Keep these keys and the Hero Lab IDs stable after release so saved characters remain compatible.
- Script literals must use printable ASCII and cannot contain double quotes, backslashes or `]]>`.

## Verification

`bun run test` type-checks the project and tests, lints rules and examples, then runs `bun test`. You can run `bun test` directly to skip the static checks.

The Bun tests check compiler validation, alignment choices and byte-for-byte compatibility with the original Harrowing output. They also run [the Python harness](test/probe.py), which checks the XML and simulates 648 combinations of alignment, opposition and first card, plus reloading, history and the training example.

Hero Lab Classic still needs in-app verification of compilation, row visibility, Pathfinder fields, the optional `SpInfo` link and whether **ACTIVE** and **USED** states survive reopening a portfolio.
