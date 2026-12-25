# Type20

Type20 compiles Pathfinder 1e rules written in TypeScript into data files
for Hero Lab Classic. Describe what a rule changes and when it applies.
Type20 generates the scripts, controls and evaluation order that Hero Lab
uses on the character sheet.

## Quick start

From a checkout with Bun 1.5.0 or later, run these commands in the
repository root. Use trusted sources only. Bun executes rule modules
during compilation.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run build
```

The build checks the project and compiles [the rules](rules/) into
`.user` files and any companion `.aug` files in `output/`. You can build
and test without Hero Lab. [Installing into Hero Lab](docs/install.md)
is a separate step.

## Documentation

- [Write and inspect your first rule](docs/first-rule.md)
- [Understand how the DSL works](docs/dsl.md)
- [Look up commands and outputs](docs/commands.md)
- [Browse all documentation](docs/README.md)

## Development

Run `bun test` for fast unit tests. Run `bun run test:all` for type checks,
lint, unit tests and [offline verification](docs/property-testing.md).
