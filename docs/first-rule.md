# Write and inspect your first rule

You'll build a switch that adds +2 to initiative, then change it to use
the hero's Charisma modifier. The compiler will show you when each version
runs. All files stay in your checkout. You can finish without Hero Lab.

Start in the repository root after the [quick start](../README.md#quick-start).

## Give the hero a fixed bonus

Create `examples/first-rule.ts`. Files in `examples/` stay out of the
default build.

```ts
import { add, adjustment, checks } from "type20/pf1";

export default adjustment({
  id: "pT20Start",
  name: "Quick start",
  effects: [add(checks.initiative, 2)],
});
```

Check the file and ask Type20 to describe it.

```sh
bun run check
bun src/cli.ts explain examples/first-rule.ts
```

Look for `Quick start adds 2 to Initiative`. The report says the adjustment
must be enabled. The line beginning with `PreLevel/10000` shows that Hero Lab
can apply the bonus early because the number is already known.

## Use the hero's Charisma instead

Add `abilityModifier` to the import and replace the number with
`abilityModifier("CHA")`. Keep the same ID so Hero Lab can recognize the rule.

```ts
import { abilityModifier, add, adjustment, checks } from "type20/pf1";

export default adjustment({
  id: "pT20Start",
  name: "Quick start",
  effects: [add(checks.initiative, abilityModifier("CHA"))],
});
```

Run the same two commands again. Now look for `Reads Charisma` and
`PostAttr/1000`. Hero Lab needs to calculate the hero's ability scores
first. Type20 moved the effect to a later stage for you.

## Compile the rule

```sh
bun src/cli.ts examples/first-rule.ts dist/Quick-start.user
```

Open `dist/Type20-Quick-start.user` in a text editor. Find `pT20Start`
and `phase="PostAttr"`. The generated file has the same ID you wrote and
the timing you saw in the report.

To try the rule on a disposable hero, keep the source and follow
[Install a rule](install.md) with `--rule examples/first-rule.ts`.
If you're finished, delete the two files you created. For a rule with a
choice or a counter, see [Authoring adjustments](adjustments.md#select-and-modify-an-object).
