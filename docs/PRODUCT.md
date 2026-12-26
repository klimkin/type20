# Type20 product principles

A one-sentence Pathfinder 1e rule can take several Hero Lab Classic
scripts to implement. A bonus can compile yet arrive too late to affect
a roll. Type20 lets authors declare the rule once and test its effects.

## Who it serves

- **Rule authors and GMs** describe targets, conditions, stacking and
  duration with the [TypeScript DSL](dsl.md). The compiler handles scripts,
  timing and storage, producing `.user` files and any required `.aug` files.
- **Players** use familiar Hero Lab controls. They can tell what applies
  now, spend a use and reopen a portfolio without reconstructing the session.

## What to prioritize

1. Protect saved characters and correct silent errors first. If Hero Lab
   cannot run effects in the required order, fail the build and explain why.
2. Solve a real table need. Reuse native Pathfinder behavior where it fits.
   If Hero Lab cannot determine a condition, show a precise situational
   note and leave the decision to the player.
3. Extend the DSL with reusable concepts. Keep campaign content in rules
   and optional [catalogs](catalogs.md). Leave character management, dice
   rolling and the game database to Hero Lab.
4. Make independent effects safe to rearrange. Authors specify order only
   when it changes the game mechanic. The [effect semantics](semantics.md)
   define which combinations the compiler can resolve safely.

## How to judge a change

| Measure | Acceptance target |
| --- | --- |
| Sheet behavior | All affected totals match expectations. Equipping a +2 belt raises Strength from 16 to 18. Removing it restores 16. |
| Saved state | Zero lost choices, rerolled draws or restored spent uses after a supported save and reload. |
| Compatibility | Preserve game effects, controls and supported saved state. Explain intentional changes and document upgrade steps. |
| Reuse | Every new DSL primitive has an independent example or test beyond the rule that prompted it. |

Judge generated scripts by the behavior of the compiled rule. Byte comparisons
help locate changes during review. Never add a compiler exception, extra work
in Hero Lab or obsolete storage solely to keep a historical hash.

Use automated tests for rule logic. Confirm timing, native controls and
persistence in Hero Lab when a change affects them.
