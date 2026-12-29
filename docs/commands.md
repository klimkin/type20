# Commands and outputs

Run commands from the repository root with Bun 1.5.0 or later.
The CLI type-checks all requested source files and their imports before
executing any rule, including during `explain`. A type error leaves previous
output untouched. Builders also validate inputs at runtime for dynamic
values and calls that bypass TypeScript.

The CLI ships its own Bun type declarations. A consuming project can
request a filename such as `ward.user` in its current directory. In a
December 27, 2026 trial, the standalone Ward adjustment built outside the
checkout raised Will from +0 to +1 on a new unsaved Pathfinder hero in
Hero Lab Classic. Turning it off restored +0.

## Build and install

| Command | Result |
| --- | --- |
| `bun install --frozen-lockfile --ignore-scripts` | Install project dependencies using the locked versions. |
| `bun run check` | Type-check the project and lint source, rules, examples, diagnostics, tools and tests. |
| `bun run build` | Run `check` and compile `rules/*.ts`, excluding declaration files. |
| `bun run build:catalogs` | Run `check` and build the [catalog examples](catalogs.md). |
| `bun src/cli.ts --help` | Show command syntax. `build` takes no output argument. |
| `bun src/cli.ts <source.ts> [output]` | Type-check and compile one module. Run `bun run check` for project-wide checks and lint. |
| `bun src/cli.ts explain <source.ts>` | Report effects, conditions, dependencies and timing without writing generated files. Explicit scripts are opaque. |
| `bun run install [--rule <source.ts>] [directory]` | Check, build and [install](install.md) one module or all default rules. |
| `bun run probe` | Build and simulate the [reload diagnostic](probe.md) alone. |

The `type20` binary points to `src/cli.ts`. Where it is on the path,
`type20 explain <source.ts>` works the same way.

## Files

The CLI prints each generated path on its own line, including any companion
file. Each module has one default export. The CLI uses the first source name in
a bundle, replacing runs of characters outside letters, digits, underscores
and hyphens with a hyphen. The default path is `output/Type20-<name>-DSL.user`
or `.aug` for a structure. Export a string named `outputName` to replace
`<name>-DSL` with a stable filename stem.

An explicit output path overrides that default for one module. Give data
files a `.user` extension and standalone structures a `.aug` extension.
The CLI rejects a missing or mismatched extension before writing files.
The CLI puts `Type20-` at the start of the filename exactly once. A companion structure
uses the same stem and the `.aug` extension. Builds leave unrelated files in place.

In a December 28, 2026 trial on a fresh hero, swapping the extensions
on a tracker and its companion made Classic reject the data file under
`.aug` because its document signature did not match. The same files
loaded with the correct extensions.

Both batch commands compile every source, check for filename collisions and
stage all files before replacing existing output. A rule error leaves the
previous build intact. The final renames happen one file at a time. If the
operating system interrupts that step, rerun the build before installing.

## Package exports

| Import | Purpose |
| --- | --- |
| `type20/core` | Low-level programs, symbolic selectors, modifiers and tracker editors |
| `type20/pf1` | Pathfinder record builders, checks, selectors and effects |
| `type20/custom-forms` | [Custom creature profiles](adjustments.md#custom-creature-profiles) and equipment changes |
| `type20/bonus-items` | Custom magic item preset and square pricing formula |
| `type20/herolab` | Compile rules, author native data and structure documents, or combine rules with data |

## Checks

| Command | Coverage |
| --- | --- |
| `bun test` or `bun run test` | Fast unit tests in `test/`, including compiler output and simulator primitives |
| `bun run verify:sim` | Focused [character simulation](simulator.md) and recorded Hero Lab cases |
| `bun run verify:browser` | Pack Type20, bundle the public evaluator and replay the recorded bonuses in a local Chromium page with network requests blocked. Set `TYPE20_BROWSER` to choose an executable. |
| `bun run verify` | Includes the simulation suite, offline builds, saved layouts, XML round trips and [generated checks](property-testing.md) with a fixed seed |
| `bun run verify:extended` | Full verification with a fresh seed printed for replay. Set `FC_RUNS` to increase trials per property. |
| `bun run test:all` | Type checking, linting, unit tests and offline verification |
| `bun run compare:output [directory] [source.ts ...]` | Report byte differences from an earlier build without writing files. |
| `bun run verify:catalogs` | Round-trip every example catalog and companion file offline |

`test:all` runs the behavioral and integration suites and type-checks the
tests, including [invalid rule examples](../test/fixtures/rule-types.ts).
An unused `@ts-expect-error` fails the check if a forbidden call becomes
legal. Saved layout checks always run under `verify`. Verification builds use temporary directories and leave `output/`
untouched. See [property testing](property-testing.md) for seeds and run counts.

Run `bun run compare:output` before rebuilding to compare default rules with
`output/`. For selected files, use a previous build directory and the source
paths, for example `bun run compare:output output examples/wards.ts`.
The report covers current outputs and flags any same-name `.aug` companion
that only exists in the previous build. Differences are informational.
Compilation errors still fail the command.
Review the changed behavior, timing and saved data before accepting a change.

## Saved character compatibility

`bun tools/save-compatibility.ts` checks the [saved layouts](../verify/fixtures/save-layouts.json)
from `0f0a05d` plus feat menus and tracker compatibility metadata. It also runs under
`bun run verify`. The baseline covers record IDs, adjustment and feat menu
order and criteria, adjustment text slots, purchase controls, bonus ranges from `bonusItems`,
counter ranges, activation slots and packed tracker layouts. It scans rules,
examples (including advanced ones) and diagnostics. Renaming a tracked
source file or changing a filter requires review. New records may be added
freely.

For row trackers, every saved target, modifier and lifetime combination
must remain available. Reordering the same rows is safe if the codes stay
the same. The checker records each effects-view button by position. Appending an
option preserves existing choices. Moving or removing a button can change
the next draw. Changing a pool's cost, spending time, concurrency or
disable behavior also requires review. An active use paid on release, for
example, can become free when an upgrade starts charging on activation.

The checker compares how a record uses its menu slots when either version
has two menus with identical candidates. It compares the conditions and
loops around each use in the authored rule, including nested `any` and
`all` tests. Each repeated use must still have a match in the same slot.
Within each `sequenceOf`, the checker compares the order of steps that
use inputs. Inserting a step without inputs or reordering independent
effects keeps existing selections.
A single menu or two distinct menus can change their effects without
invalidating saved choices. For two text inputs the checker compares how the rule
uses each field and looks for defaults that moved between slots.
It also checks direct references in `setup` and `programs`, including
selection tests, prerequisites and validation, alongside ordinary effects.
Two indistinguishable inputs have no stable identity beyond their slots.
Review swaps of identical menus manually if both bonus amounts also
change. Check limits in handwritten purchase scripts separately.

Keep the baseline until a release is ready. After reviewing changes and
planning any migration, run `bun tools/save-compatibility.ts --write` and
review the diff. The tool refuses unknown options and extra arguments before
writing the baseline. This check cannot migrate portfolios or detect changes
in the meaning of arbitrary scripts. See the [live menu checks](bonus-verification.md#selection-compatibility).

## Invalid rule inputs

Type20 labels validation errors with the rule name and ID. Unexpected
exceptions keep their original type and stack. A missing input can be
declared on a feat or adjustment. Other builders cannot own menus.

On December 28, conferred Will bonuses of zero and half a point failed
in the builder before it created a file. Those cases have no Classic
execution. The valid +1 luck control loaded on a fresh hero and raised
Will from +0 to +1 for the enabled adjustment.
