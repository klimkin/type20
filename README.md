# Type20

Type20 is a TypeScript DSL for tabletop rules. It compiles Pathfinder 1e adjustments into Hero Lab Classic `.user` files.

[Русская документация](README.ru.md) · [Harrowing](rules/harrowing.ts) · [Fixed rows](examples/training.ts)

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

Check a consumable row to activate it. Uncheck it to spend it. The parent counter switches between live rows and history. A persistent row stays enabled while its parent is active.

## Build from source

Use Node.js 24 or later and npm. Tests also require Python 3. Run only trusted rules, since building loads the compiled rule modules.

```sh
npm ci --ignore-scripts
npm run build
npm test
```

The build type-checks the project, lints the rules and writes one file per rule to `output/`. The package name resolves locally through Node's package exports. No registry installation is required.

## Try Harrowing

Copy `output/Harrowing-DSL.user` into a test copy of the Pathfinder data directory. Remove any earlier Harrowing adjustment with the same IDs before reloading. In **Adjust → Spell Adjustments**, add **Harrowing**.

The rule draws nine cards without replacement. For true neutral, replace `DRAW` in the parent Duration field with `LG`, `LE`, `CG` or `CE`. After initialization, that field stores the row states. Leave it unchanged.

A Crown card affects attacks, all three saves, skills and initiative. Apply it manually for other d20 checks. Spend a positive card after one roll. Penalties stack and expire when all consumables are spent. Remove the parent manually when the spell ends early or its duration expires.

## Project layout

| Import | Purpose |
| --- | --- |
| `type20/core` | Symbolic selectors, modifiers, lifetimes and row definitions |
| `type20/pf1` | Pathfinder checks, alignments and modifier types |
| `type20/herolab` | Compile a definition into Hero Lab Classic XML |

The current backend supports up to ten rows and 79 candidates per pool. The test suite checks the generated XML and executes a subset of its scripts against simulated character fields. Compilation, row visibility and portfolio persistence in the desktop application remain unverified.
