# Contributing to Type20

Start with the [quick start](README.md#quick-start) and the
[first rule tutorial](docs/first-rule.md). Use the public DSL in rules
and examples. Put new Hero Lab timing, storage and script generation
in the compiler. Give each new primitive a second use case or test.

## Keep campaign files local

Put personal modules in the ignored `private/` folder at the project
root. Compile one explicitly with `bun src/cli.ts private/my-rule.ts`.
Use trusted modules only. The compiler executes TypeScript. Default
builds, example verification and snapshots omit this folder.

Use original examples and short descriptions in contributions. Keep
portfolios, game data, exported records and third-party scripts outside
Git. Use a minimal invented character to reproduce a problem. Check the
staged diff for private paths, names and text in generated snapshots.

## Test a change

1. Reproduce the behavior with a small rule. Cite the rule text or a
   recorded observation beside the expected result. Assert the effect
   on the character, including what stays unchanged.
2. Run `bun test` while working. Run `bun run test:all` before each
   commit. For catalog or importer changes, also run
   `bun run verify:catalogs`. These checks work without Hero Lab.
3. For a new failing behavior test, check the same case on a fresh
   unsaved hero before changing the expected result, compiler or
   simulator. Record versions, inputs and observations in the relevant
   guide. If Hero Lab is unavailable, report the unverified case.
4. Check [saved character compatibility](docs/commands.md) before
   changing IDs, menus or storage. Review any intentional snapshot
   changes and explain them in the same commit. Include live results
   for changes to timing, controls or persistence.

Keep commits focused and use Conventional Commit titles. Describe any
remaining manual checks in the pull request. See the [product principles](docs/PRODUCT.md)
and [design principles](docs/DESIGN.md) for review criteria.
