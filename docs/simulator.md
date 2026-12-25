# Testing character results

The [Pathfinder simulator](../test/simulation/pathfinder.ts) runs evaluation
scripts from compiled Hero Lab XML on a small character you supply. Use it
to check what reaches the sheet, which weapon changes, or what a player
sees in a title. It lives in the test suite and needs no Hero Lab install.

For example, in a test under `verify/` you can check why Will shows +9
even though the additive bonus field holds +2.

```ts
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, checks, morale } from "type20/pf1";
import { pathfinder } from "../test/simulation/pathfinder";

test("Will includes base, group and morale contributions", () => {
  const rule = adjustment({
    id: "pCourage", name: "Courage",
    effects: [add(checks.saves, 2), add(checks.will, morale(4))],
  });
  const run = pathfinder(compile(rule));
  const result = run({ saves: { svWill: 3 } }, { id: rule.id });
  expect(result.hero.sheet.svWill).toBe(2);
  expect(result.totals.svWill).toBe(9);
});
```

## Choose the smallest test that catches the defect

| When | Run | What to check |
| --- | --- | --- |
| While editing | `bun test` | One operation, a compiler rejection, or a small [matrix of legal orders](../test/check-matrix.test.ts). |
| When changing effects or timing | `bun run verify:sim` | Character results, generated rules and recorded Hero Lab observations, all in memory. |
| Before merging | `bun run test:all` | Static checks, unit tests and `bun run verify`. Verification includes simulation, tracker scenarios, CLI builds, saved layouts and XML round trips. |
| When relying on new native behavior | Hero Lab on a disposable hero | Check timing, stacking, menus, displayed values and save/reload behavior as relevant. |

Run the full command once when you need all offline checks. There is no
need to run the smaller suites first. For generated failures, [replay the
shrunk case](property-testing.md#reproduce-a-failure) and keep a small
regression test at the lowest tier that can reproduce it.

## How to interpret a result

- Compile once when only the character varies. Each run starts fresh.
  Supply one entry per participating ID, including both a parent and its
  activation. Supply choices, tags and switches explicitly. See the
  [character scenarios](../verify/sheet.test.ts) for examples.
- Scores default to 10. Save bases exclude the ability modifier. Skill
  bases exclude ranks and any linked ability modifier. Supply the skill's
  ability and Knowledge membership when applicable. Weapon baselines
  include their usual attack and damage before the tested bonuses.
- Scripts run in phase and priority order. The model takes snapshots for
  scores, natural armor and weapon inheritance. It distributes group
  changes and combines typed contributions before rendering. Compare
  `hero.sheet` for additive fields, `totals` for saves, skills, initiative,
  speed and unarmored AC, and `weapons` for attack and damage by weapon.
  `totals.Attack` and `totals.Damage` are general modifiers.
- The [generated comparisons](../verify/pathfinder.test.ts) also evaluate
  fixed skill and save actions [directly](../test/simulation/reference.ts).
  That calculation uses the DSL operations and starting values without
  reading XML or calling compiler scheduling or stacking code. Check
  expected results independently so a compiler bug cannot define success.

## Where Hero Lab is still needed

The simulator covers selected scripts and calculations. It does not load a
game database, discover granted records, implement a character builder or
open portfolios. Unsupported instructions, unknown phases and explicit
before/after constraints fail simulation. Matching totals alone cannot
establish the precise native timing of a tie or a new stacking exception.

Use the recorded [skill and save](bonus-verification.md) and
[weapon and initiative](property-testing.md#live-calibration) trials as
examples. For a new native interaction, record the starting character,
switches, observed values and versions. Add an offline replay when the
behavior can be modeled, keeping the live check for UI and persistence.
