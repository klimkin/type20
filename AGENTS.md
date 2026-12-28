# Type20

## Rule authoring

See [How the Type20 DSL works](docs/dsl.md) for what runs at build time and what runs in Hero Lab.

Keep game rules declarative in the Type20 DSL. Never bypass the DSL to implement a missing feature, even for a quick live test.

When a rule needs a capability the DSL lacks, review the existing DSL, compiler, and tests first. Refactor or extend the DSL to express the capability, implement the Hero Lab details in the compiler, and test both the new behavior and compatibility with existing rules. Keep spell-specific data in the rule and keep XML, script generation, timing, and storage details out of it.

Design new primitives for reuse beyond the motivating rule. Demonstrate each with an independent example or test. Treat discoveries from live Hero Lab trials as input to the DSL design.

Follow the [generated rules principle](docs/DESIGN.md#generated-rules). Check the emitted Hero Lab scripts for repeated operations even when the TypeScript that produces them is already shared.

## Bug fixes

Trace each bug from the public API through type checking, direct builds, compilation and observable behavior. Review other builders and entry points that share the same assumptions. Fix the underlying cause at the shared boundary and test both the reported case and related cases that should succeed or fail. Check existing rules for regressions.

## Tests

Run `bun test` (unit tests) while you work and `bun run test:all` before every commit. `test:all` adds types, lint and `bun run verify`, which holds the property tests. Don't run mutation testing. The reviewer does that separately after a task is finished.

Take expected results from the Pathfinder rules, the rule's own text or a recorded Hero Lab observation, and name the source beside the test. Never copy them from what the code prints today.

When a new test fails, don't change the expected result, the library or the simulator yet. Check the same case in live Hero Lab on a new, unsaved hero and record what it shows in `docs/`. Only then fix the side that is wrong: the library, the simulator or the test. If you can't reach Hero Lab, report the case and leave both sides alone.

Update the saved copies in `test/__snapshots__` only for an intended change to the output. Do it in the same commit as the change and give the reason in the commit message.
