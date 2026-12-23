# Proposal: property testing for Type20

The simulator and fixed regression cases run in TypeScript under Bun. Field checks and generated properties remain proposed.

## Summary

> Test every guarantee Type20 makes. Model only as much of Hero Lab as is necessary to verify those guarantees.

Start with field access checks and generated tests for storage, sampling and deterministic compilation. Run the compiler, [simulator](../test/simulation/script.ts) and generators in the same Bun test process.

Three kinds of evidence answer different questions.

1. **Compiler checks** catch invalid field access before Hero Lab loads a file.
2. **Property tests** generate inputs and look for a counterexample to a guarantee made by a DSL operation. For runtime behavior, they exercise the scripts Type20 actually emits.
3. **Live trials** check assumptions about the engine as soon as a test starts relying on them. Routine tests run without a Hero Lab installation.

## What the old critical range rule teaches us

The former `criticalRange` rule replaced a weapon's critical range. Its example tests passed, but a generated test found weapons for which a bonus made the range worse.

| Weapon | Rule | Result | Native Keen |
| --- | --- | --- | --- |
| 18–20 | +1 to range | 19–20, worse than before | 15–20 |

In a model of 10,000 random cases, 1,132 weapons got worse. The rule has since been replaced by `keen(weapon)`, which assigns Hero Lab's own tag.

“Never makes the weapon worse” caught that bug. It would still pass if the compiler dropped the effect entirely. The stronger test checks exactly what Type20 promises to change, then verifies the result Hero Lab displays on a few known weapons.

## Check field access during compilation

Hero Lab rejected an early read of `wCrit` with “Attempt to access value-based field as text prior to finalization”. Its numeric value and its formatted text, such as “19-20/×2”, become available at different times. The error gives us evidence about this field even though the scripts in `data.hlz` alone leave its type unresolved.

Today [`textField`](../src/compiler/expressions.ts) accepts any syntactically valid field ID. Keep a small registry of Pathfinder fields in [the Pathfinder library](../src/pf1/). Give the generic compiler enough information to check storage type, readable and writable representations, and the script context of each access.

| Evidence | Compiler behavior |
| --- | --- |
| Known field | Reject incompatible reads and writes. A permitted read of finalized text gives no permission to write it. |
| Explicitly declared custom field | Check uses against the declaration. Preserve bindings such as [`state.savedText("usrData")`](../test/pool-primitives.test.ts). |
| Insufficient information | Require a declaration when needed to establish safe access, including an unknown field's text representation. Explain what information is missing. |

Check the script kind when [rendering programs](../src/compiler/program.ts). A Type20 `validate` program emits an `evalrule`, while a prerequisite emits a nested `validate`. The two have different access rules even though both perform validation. A phase called `Validation` alone cannot settle the question.

Test a rejected early `wCrit` text read, an allowed finalized read, an independent field with a known type, and a declared custom field. Recompile existing rules and examples to catch compatibility regressions.

## Properties by operation

### First tests

| Operation | Generate | Check |
| --- | --- | --- |
| `allocate` and saved counters | Valid layouts, slots and values, including zero and the largest encodable value | Writing and reading a value returns it. The version and every other slot stay intact. |
| `draw` without replacement | Deck sizes, valid draw counts and random choices, including a draw of the whole deck | The result has the requested number of distinct, in-range indexes. Different cards may grant identical effects. |
| `draw` with replacement | Draws longer than the deck and repeated choices | Each choice produces an in-range index, including repeated indexes. |
| Compilation | Valid rule definitions and bundles | Compiling the same input twice produces byte-identical output, including any companion file. |

Compile small DSL examples once per rule configuration. For each generated case, create fresh state and pass the random choices to the [TypeScript harness](../test/simulation/reading.ts). Replay should reproduce the draw as well as the initial state. Keep the compilation check separate so it actually compiles twice.

### Adjustments

| Operation | Guarantee to test on compiled output |
| --- | --- |
| `keen(weapon)` | Assign `Helper.Keen` to the chosen weapon. Applying it twice has the same effect as once. Preserve every other tag, field and weapon. |
| `damageType(weapon, type, "add")` | The resulting types are the original set plus the requested type. |
| `damageType(weapon, type, "replace")` | The resulting types contain exactly the requested type. Both modes preserve unrelated tags and other weapons. |
| `addTyped("luck", target, amount)` | Send the correct target, amount and luck field to the native stacking macro. |
| Guarded effects | Disabled effects contribute nothing to the character's mechanics. Effects that require a selection do nothing when it is missing. |

Compare mechanical contributions against a baseline with the same hero and other active rules. [Wildlife study](../examples/field-study.ts) intentionally runs setup while disabled, and [Harrowing](../rules/harrowing.ts) keeps its reading. A whole-character equality check would reject valid behavior.

Let the DSL describe intentional overrides. For example, `"replace"` authorizes changing the damage type group. Derive the allowed changes from the operation's contract, independently of the instructions the compiler emitted.

### Example test for Keen

Generate a hero with two weapons, unrelated tags and a choice of target. Include weapons both with and without Keen. Save a copy of the original state before running the compiled [Keen adjustment](../examples/adjustments.ts).

| Case | Expected weapon state |
| --- | --- |
| Enabled with a selection | Original state with `Helper.Keen` added to the selected weapon's tag set |
| Applied a second time | Same state as after the first application |
| Disabled or missing a selection | Original state of both weapons |

Deliberately omit the assignment, change its target and remove the enable guard in separate test runs. Each change should produce a counterexample. Keep the existing [checks for the emitted tag and timing](../test/adjustment.test.ts).

## Keep the evaluator small

```text
DSL example → real compiler → generated scripts ─┐
                                                 ├→ evaluator → observed changes
generated initial state and actions ─────────────┘
```

Extend the existing TypeScript evaluator only when a new property needs another instruction. Reject unsupported statements and script contexts with a useful diagnostic. Never silently skip a line. Keep any reference formulas in tests.

Distinguish what the script asks Hero Lab to do from what the engine does. A trace of `#applybonus` lets us catch a compiler that emits the wrong bonus type. Implementing the macro as `max` and comparing the result with `max` tells us nothing about Hero Lab's actual stacking behavior.

### Check engine assumptions as we introduce them

Use a disposable hero and rules compiled through the DSL. Record the Hero Lab and Pathfinder data versions, inputs and observed results with each fixture.

- **Keen.** Check that a longsword goes from 19–20 to 17–20 and back when toggled. On an eligible 18–20 weapon, check for 15–20. Repeat with Improved Critical and verify the range doubles only once.
- **Damage types.** Start with a weapon that has multiple types. Compare adding slashing with replacing the types with slashing.
- **Luck.** Apply +2 and +3 to the same target in both orders and check for +3. Change one to a compatible bonus of another type and check that both contribute.

If a trial disagrees, inspect the generated instructions, test model and fixture before changing the expectation. Keep the live observations as independent examples for offline tests.

### Preserve fixed coverage

Both [row](../test/simulation/rows.ts) and [pool](../test/simulation/harrowing.ts) simulations exercise the same 648 Harrowing combinations. Keep those exhaustive cases and use generated actions to explore the transitions between them.

## Test trackers through sequences of actions

Use [fast-check](https://github.com/dubzzz/fast-check) to generate sequences of player actions. Keep an independent model of the reading, granted and spent uses, active pools and enabled state. Express it in ordinary counts and sets so it can catch mistakes in the compiler's packed storage.

For example, start with a Harrowing reading that grants a penalty and at least one bonus.

```text
draw → activate → spend → disable → reload → enable → restore → confirm reroll
```

Run each action on the model and the compiled scripts. Compare remaining uses, active effects and penalties after **every step**. A reroll at the end could hide an earlier loss of state.

- Spending stays within the granted count. Loading, pausing and resuming never spend a use.
- Under Harrowing's pause policy, disabling removes mechanical contributions. Re-enabling restores the same reading and spending.
- While enabled, spending the last bonus ends Harrowing's penalties. Restoring a use brings them back. A confirmed reroll resets spending.
- In [Ward practice](../examples/wards.ts), activating a ward spends two charges. Finishing that activation spends none.
- In [Expiring wards](../verify/cli.test.ts), the initiative penalty lasts through the last paid activation. It ends when that activation finishes and no individual pool can pay for another, even if each has one charge left.

See [the tracker policies](dsl.md#choose-a-policy-and-an-editor) for how costs, expiry and disabling vary. Keep actual save and reopen trials in Hero Lab to check the model's assumptions about persistence.

## Where to stop

For an item like the Staff of the Magi, check that linked spells resolve to bundled or declared native records, each spell costs at most the staff's capacity, and the item contributes spell resistance 23 only while equipped. Hero Lab tracks the charges. There is no need to simulate its charge ledger.

## How to run and review properties

Use `fast-check` as a development dependency for generation, shrinking and replay. Start with a fixed seed and about 1,000 cases per property in routine runs. Run larger suites with random seeds on demand. Record the seed and replay path on failure, then keep the smallest reproducing case as an ordinary regression test.

For every property, temporarily introduce a defect it should catch and confirm that it fails. For example, write to the neighboring storage slot or allow the same card index twice in a draw without replacement. Remove the defect before committing.

## What the trial established

A throwaway script compiled three real rules (Keen, damage type replacement and typed luck bonuses). It ran 10,000 random cases on the generated scripts in under 0.3 seconds. It checked disabled behavior, whether bonuses worsened results, unrelated changes, luck stacking and repeated Keen application. No case failed.

The trial covered five kinds of statement and did not use `fast-check`. It shows that a narrow evaluator can run quickly. Measure the full suite separately as coverage grows.

## Where the facts come from

Read these sources locally and keep only the small tables needed for the checks.

| Source | What it gives | Limit |
| --- | --- | --- |
| Scripts readable in `data.hlz` | Field use, official formulas, 391 fields with finalized text | Type is clear for 310 of them. 81 stay unknown, `wCrit` included |
| Authoring Kit PDF | Which script types may read finalized text. Eval, EvalRule and Calculate may not. Label, Validate and Trigger may | Describes the engine, not Pathfinder fields |
| `timing.xml` | Phases, priorities and script names | Order only |
| Hero Lab editor | Fields and allowed tag choices for each record type | Must be read by hand |
| `.stock` portfolios | About 6,700 ready-made heroes and monsters, with text stat blocks showing Hero Lab's own results | Show characters without our rules, as saved by the Hero Lab version that made them |
| Installed `.user` files | 741 real field and tag references to test the checker against | Community files may contain mistakes |

Record the source and version for field facts and engine observations. An incomplete inventory cannot establish that a tag is invalid. Of the 741 references checked, 78 were absent from the scripts, including valid references. Report unknown tags as warnings only.

Defer stock characters until a specific defect justifies a fixture. Check only the relevant saved result before applying a Type20 rule. A saved stat block cannot confirm the effect of a rule added later. Read portfolios locally, skip these checks when unavailable and never commit portfolio contents.

## Rollout

1. **Field access.** Add the Pathfinder registry and compiler checks, including custom fields and compatibility tests.
2. **First properties.** Use `fast-check` for storage, sampling and deterministic compilation. Run generated cases directly against the TypeScript simulator.
3. **Adjustments.** Exercise Keen, damage types and typed bonuses. Check engine assumptions in Hero Lab alongside these tests.
4. **Stateful tests.** Generate tracker and Harrowing action sequences. Extend execution support only as those tests require.
5. **Optional diagnostics.** Add unknown-tag warnings and targeted stock fixtures where they address a concrete problem.

## Review point

After steps 1 and 2, review the defects the generated cases catch and measure their runtime before expanding coverage.
