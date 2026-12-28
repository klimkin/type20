# Round-trip Hero Lab documents

Use the importer to inspect existing `.user` and `.aug` files as editable
TypeScript. Work outside the live data directory to avoid duplicate IDs.

## Check the source files

Run these PowerShell commands from the repository root. The verifier converts each file to typed TypeScript in a temporary directory under `dist`, type-checks it, compiles it with the same builder as the CLI and compares the parsed XML. It checks attributes, scripts, repeated elements and child order. Formatting whitespace, comments, encoding declarations and CDATA boundaries may differ. The originals stay in place.

```powershell
bun run build:catalogs
bun tools/verify-herolab.ts output/Type20-River-Patrol.user output/Type20-Outfitter.user output/Type20-Outfitter.aug
```

## Inspect and rebuild a module

After verification, run the following in the same PowerShell session.

```powershell
bun tools/import-herolab.ts output/Type20-River-Patrol.user | Set-Content -Encoding utf8 dist/patrol.ts
bun src/cli.ts dist/patrol.ts dist/Type20-patrol.user
```

Keep regenerated copies outside the live data directory to avoid duplicate IDs. The typed vocabulary covers the tested files. Hero Lab remains the authority on Pathfinder fields, script semantics and UI behavior.

## Read the generated TypeScript

Use the DSL for game rules. Extend it when a rule needs new behavior. The compiler and importer use [typed document entries](../src/compiler/document.ts) for Hero Lab structures such as procedures, items and custom editors. A tuple contains a tag, its attributes and its children or script in source order. For example, this module defines a display-only spell adjustment.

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

Export an array of data files and rules for a single combined `.user`. The compiler checks duplicate top-level IDs per element kind. A `dataFile` callback can receive the bundle revision for debug messages, as in [the probe](../diagnostics/probe.ts). Use `structureFile` for standalone entities or pass them as the third argument to `dataFile` for an automatic companion. The [Pathfinder tracker](../src/pf1/tracker.ts) binds the wrench template to the parent adjustment.

For programmatic builds, call `compile(rule)` for the data, then compile
`companion(rule)` if it returns a structure. For new mechanics, see
[how the DSL works](dsl.md).
