# Type20

Type20 compiles Pathfinder 1e rules written in TypeScript into data files
for Hero Lab Classic. Describe what a rule changes and when it applies.
Type20 generates the scripts, controls and evaluation order that Hero Lab
uses on the character sheet.

Type20 is an independent, pre-1.0 project. It targets Hero Lab Classic
on Windows with Pathfinder First Edition data. Start with a copy of
your portfolio when testing a change.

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
- [Use the offline Pathfinder simulator](docs/simulator.md)
- [Browse all documentation](docs/README.md)

## Development

Run `bun test` for fast unit tests. Run `bun run test:all` for type checks,
lint, unit tests and [offline verification](docs/property-testing.md).
See [Contributing](CONTRIBUTING.md) for the testing workflow and how
to keep local rules separate.

## License

Type20 is available under the [ISC license](LICENSE).
See [third-party notices](THIRD_PARTY_NOTICES.md) for compatibility
and attribution.
