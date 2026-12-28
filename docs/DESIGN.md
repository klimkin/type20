# Type20 design principles

Type20 has two interfaces. Authors read and write rules in TypeScript.
Players use those rules inside Hero Lab Classic. Both should use the
language of the game.

## Authoring

- Make invalid rules unrepresentable in the public types wherever practical.
  Use compiler analysis for constraints that depend on the complete rule,
  such as input ownership, conflicts and timing. Keep runtime checks for
  dynamic data and callers that bypass TypeScript.
- Use one vocabulary for targets and bonuses across rules, feats and gear.
  Prefer expressions such as `add(abilityScore("STR"), enhancement(2))`.
- Use plain functions for ordinary effects. Keep independent declarations
  easy to rearrange. The [ordering model](semantics.md) reserves
  `sequenceOf` for mechanics that require a particular order.
- Name the rule and describe both conflicting effects in game terms.
  Explain why they conflict and offer a correction the author can apply.
- Show which files a build wrote. Keep installation an explicit step.
- Prefer Hero Lab macros for fixed targets when their behavior fits the
  rule. Use direct field access for selections, loop members and required
  picks where a missing target should report an error. Keep that choice
  in the compiler.

## Generated rules

When multiple records perform the same operation with different data,
prefer a shared procedure, template or iteration with explicit parameters.
Generate separate code only when Hero Lab requires distinct references,
timing or behavior.

For example, pass a row number to one procedure and keep the timing on
each caller. Keep a separate template for each component set when the
controls bind to different fields. Preserve saved IDs and slot order.

## At the table

- Follow Hero Lab's native layout, fonts, spacing and controls. For
  adjustments, put setup on **Adjust**, detailed choices in the **wrench**
  and actions taken during a roll on **In-Play**.
- Show the target, signed modifier and remaining uses together. In
  [Harrowing](harrowing.md), **Reflex +1** with **2 / 2** means two rolls at +1.
  Keep spent entries in the editor and hide them from the action list.
- Distinguish pausing from spending. For a one-roll bonus, checking
  **Activate** applies it and unchecking spends one use. Pausing the
  adjustment preserves that use. Confirm a reroll before replacing saved choices.

## Readability and tone

- Pair color with text, a count or a checked state. Keep labels and focus
  visible, preserve keyboard navigation and check for clipping at narrow
  widths. Never rely on a tooltip alone for a required action.
- Write **Type20** consistently. Prefix generated filenames with `Type20-`.
  Use the brand in player-facing names when it distinguishes a rule from
  a built-in option, as in [Type20 Beast Shape](beast-shape.md).
- Use short, direct instructions. Give the next action and the exact
  amount, such as “Assign 2 more cards.” Keep script details out of play.
