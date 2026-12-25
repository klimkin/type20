# Install rules in Hero Lab Classic

Start from a [working checkout](../README.md#quick-start) and an existing
Pathfinder 1e data directory. Save your work in Hero Lab and make a copy
of any portfolio you plan to upgrade.

## Check existing characters first

- [Beast Shape](beast-shape.md#moving-an-existing-portfolio-to-native-forms)
  requires you to record choices from the old profile menus.
- [Harrowing](harrowing.md#upgrading) needs a manual transfer if the
  character still uses the old adjustment ID.
- For optional examples, check [catalog upgrades](catalogs.md#install-or-upgrade)
  and [equipment replacements](catalogs.md#equipment-and-daily-uses) for
  duplicate IDs or competing replacements.

## Choose what to install

To install every rule in `rules/`, run the following from the repository root.

```sh
bun run install
```

To install only one source file, use `--rule`. You can use this form for
a rule, an example or a diagnostic.

```sh
bun run install --rule rules/beast-shape.ts
```

The installer defaults to `C:\ProgramData\Hero Lab\data\pathfinder`.
If your data is elsewhere, append the existing directory to either command.

```powershell
bun run install --rule rules/beast-shape.ts "D:\Hero Lab\data\pathfinder"
```

The installer checks and builds the selected sources, then updates their
`Type20-` files. Keep each `.user` and companion `.aug` together. If an older
unprefixed file matches exactly and the destination is free, the installer
renames it. If it asks for review, compare the copies and move the superseded
files outside Pathfinder's data directory before retrying. Removing a source
from the build leaves previously installed files in place.

## Check the result

Reload Pathfinder. Open a disposable hero and check that the new entries
appear. Try enabling and disabling the rule, then save and reopen the test
portfolio to check any choices. For a controlled reload test, use the
[diagnostic probe](probe.md).
