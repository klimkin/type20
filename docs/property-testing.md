# Proposal: property testing for Type20

Status: proposal. Nothing described under "Rollout" is implemented yet.

## Summary

Check Type20 without starting Hero Lab, in three layers:

1. **The compiler** rejects descriptions that can never work, such as an unknown field or a read of the wrong type.
2. **Property tests** run the compiled rule on thousands of random heroes and weapons, and check statements that must always hold.
3. **A few live trials** in Hero Lab confirm that the test model matches the real program.

Start with field types in the compiler and five properties for the existing adjustments.

## Why example tests are not enough

An example test checks the cases its author thought of. A property test checks a statement about every case, and a generator looks for a counterexample.

The former `criticalRange` rule shows the difference. It replaced the weapon's critical range, and its example tests passed. The property "a bonus never makes the weapon worse" failed at once in a model:

| Weapon | Rule | Result | Native Keen |
| --- | --- | --- | --- |
| 18–20 | +1 to range | 19–20, worse than before | 15–20 |

Over 10,000 random cases, 1,132 weapons got worse. The rule has since been replaced by `keen(weapon)`, which only assigns Hero Lab's own tag.

## What each layer catches

| Mistake | Layer | Outcome |
| --- | --- | --- |
| Field name does not exist | Compiler | Error |
| Numeric field read as text, or text read too early | Compiler | Error |
| Tag not found in any known source | Compiler | Warning |
| Disabled rule still changes the hero | Property test | Failure with a counterexample |
| Bonus worsens the result, or stacks when it should not | Property test | Failure with a counterexample |
| Rule removes tags it did not declare | Property test | Failure with a counterexample |
| Our model of Hero Lab is wrong | Live trial | Fix the model |

### Example: `wCrit`

`wCrit` is stored as a number. Hero Lab builds its text, such as "19-20/×2", only at finalization. An `eval` script runs earlier, so reading the text there stops the load with "Attempt to access value-based field as text prior to finalization".

This is a type error, not a property. Today `textField("wCrit")` accepts any name. The compiler should know the field's type and which scripts may read finalized text.

## Where the facts come from

All sources are read-only. Type20 should keep only the small tables it needs, not a catalog of game records.

| Source | What it gives | Limit |
| --- | --- | --- |
| Scripts readable in `data.hlz` | Field use, official formulas, 391 fields with finalized text | Type is clear for 310 of them. 81 stay unknown, `wCrit` included |
| Authoring Kit PDF | Which script types may read finalized text. Eval, EvalRule and Calculate may not. Label, Validate and Trigger may | Describes the engine, not Pathfinder fields |
| `timing.xml` | Phases, priorities and script names | Order only |
| Hero Lab editor | Fields and allowed tag choices for each record type | Must be read by hand |
| `.stock` portfolios | About 6,700 ready-made heroes and monsters, with text stat blocks showing Hero Lab's own results | Show characters without our rules, as saved by the Hero Lab version that made them |
| Installed `.user` files | 741 real field and tag references to test the checker against | Community files may contain mistakes |

Two rules follow from the limits:

- **Unknown type:** reject the text read unless the field's type is declared.
- **Unknown tag:** warn only. 78 of the 741 references do not appear in the scripts, and many of them are valid.

## How a property test works

```text
Type20 rule → real compiler → generated scripts ─┐
                                                 ├→ evaluator → hero after → check
random hero, weapon and settings ────────────────┘
```

The test runs the **compiled output**, so it covers both the rule and the compiler. The evaluator supports only the statements our compiler emits, and throws on anything else. It must never skip a line it does not understand.

[test/probe.py](../test/probe.py) already does this for fixed cases, including 648 Harrowing combinations. Property tests need the same idea in TypeScript, because starting Python for each random case would be slow.

Official results, such as the threat range, come from a small set of **reference formulas** copied from Hero Lab's behavior and used only in tests. They must not move into `src`, where they would duplicate Hero Lab again.

### What `data.hlz` and `.stock` do in each layer

| Layer | `data.hlz` | `.stock` |
| --- | --- | --- |
| Compiler | Field types and finalized fields | Not used |
| Property tests | Official formulas for the reference model | Realistic heroes beside the random ones, and known results to check the model against |
| Live trials | The formulas that a trial confirms | Not required |

A stock character comes with its saved state and a finished stat block. The test loads the character, runs the reference
formulas, and compares totals such as Armor Class, saves and attacks with the stat block. A mismatch means that the model is
wrong or incomplete. Only then does the test apply a Type20 rule, whose effect the stat block cannot confirm.

Read the stock files from the local Hero Lab installation and never commit their contents. Skip these tests where Hero Lab
is not installed.

## The properties

### First set: every adjustment

1. **Off means off.** A disabled rule leaves the hero unchanged.
2. **A bonus never hurts.** A larger bonus never gives a worse result.
3. **Only declared changes.** Tags and fields the rule does not name stay as they were.
4. **Stacking follows the type.** Two luck bonuses give the higher one, in either order. Penalties add up, except where the rules say otherwise.
5. **Same input, same output.** Compiling a rule twice gives the same file.

### Second set: particular features

| Feature | Property |
| --- | --- |
| Keen | The range equals the official formula, and Keen with Improved Critical doubles it only once |
| Harrowing | Penalties apply exactly while at least one bonus is unspent. Restoring a bonus restores them |
| Uses and charges | The number spent never goes below zero or above the maximum |
| Limits | Telekinesis never throws more than 15 objects at any level |
| Situational bonuses | Guarded Stance never changes the general Armor Class |
| References | Every record that a rule grants or selects exists in the bundle or is declared native |

### When a rule contradicts Hero Lab on purpose

Sometimes a house rule must override Hero Lab. The rule should say so, and the test should relax only that part.

The DSL already has one case: `damageType(weapon, "slashing", "replace")` removes the other damage types because the author wrote `"replace"`. Property 3 then allows changes to damage types and still protects every other tag. New overrides should follow the same pattern: an explicit word in the rule, never an exception hidden in a test.

## What a test would look like

This is a sketch. `compiledRule`, `weapons`, `apply` and `threatRange` are test helpers to be written.

```ts
import { expect, test } from "bun:test";
import fc from "fast-check";
import { keenWeapon } from "../examples/adjustments";

const rule = compiledRule(keenWeapon);

test("Keen never narrows the threat range", () => {
  fc.assert(fc.property(weapons, weapon => {
    const after = apply(rule, weapon, { enabled: true });
    expect(threatRange(after)).toBeGreaterThanOrEqual(threatRange(weapon));
  }));
});

test("a disabled rule changes nothing", () => {
  fc.assert(fc.property(weapons, weapon => {
    expect(apply(rule, weapon, { enabled: false })).toEqual(weapon);
  }));
});
```

I recommend [fast-check](https://github.com/dubzzz/fast-check) as a development dependency. It shrinks a failure to a small counterexample and prints a seed that replays it. It is MIT licensed and has one dependency. The alternative is a small generator of our own, which avoids the dependency but gives up shrinking.

## What a trial run showed

A throwaway script compiled three real rules (`keen`, `damageType` with `"replace"`, and typed luck bonuses) and ran 10,000 random cases on the generated scripts. It checked properties 1 to 4, using luck bonuses only for stacking, and also applied Keen twice. No case failed, and the run took under 0.3 seconds.

This shows that the approach is fast and works on real compiler output. It does not show that all rules are correct: the evaluator knew only five kinds of statement, and the script did not use fast-check.

## Example: Staff of the Magi

This native item is almost entirely data: 50 charges, caster level 20, 19 linked spells and one script that gives spell resistance 23 while the staff is equipped. A Type20 item of this kind needs few tests:

- **Compiler:** every linked spell and every tag is known.
- **Property:** spell resistance applies exactly while the item is equipped.
- **Property:** no spell costs more charges than the staff holds.

Hero Lab tracks the charges, so Type20 should not model or test that part.

## Rollout

Each step is a separate commit and is useful without the next one.

1. **Field types.** Add a table of the fields Type20 uses, with type and access rules. Reject wrong reads. Test with `wCrit` and with one independent field.
2. **Evaluator and generators.** Add the TypeScript evaluator, random weapons and heroes, and the first five properties for the existing adjustments.
3. **Feature properties.** Add Keen, Harrowing, limits and situational bonuses.
4. **Stock characters.** Read a small sample, compare the reference formulas with the stat blocks, then run the properties on those characters.
5. **Tag warnings.** Check generated tags against known names and report unknown ones.
6. **Live check.** Compare a handful of generated cases with Hero Lab on a disposable test hero. Correct the model where they differ.

For every property, first break the rule on purpose and confirm that the test fails. A property that cannot fail proves nothing.

In regular runs, use a fixed seed and about 1,000 cases per property, so that results are repeatable. Run more cases with random seeds on demand. When a counterexample is found, keep it as an ordinary example test.

## Limits

- The model covers only what we put in it. Agreement with the model is not proof that Hero Lab behaves the same.
- Hero Lab macros, such as `#applybonus`, are modeled by their known behavior, not executed.
- Layout, menus and saved portfolios still need live trials.
- Hero Lab updates can change fields and formulas, so the tables need a recorded source version.

## Decision needed

Approve steps 1 and 2 as the first piece of work, with fast-check as a development dependency.
