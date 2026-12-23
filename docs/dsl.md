# How the Type20 DSL works

For runtime selections, effects on objects, In-Play abilities and form catalogs, see
[Authoring adjustments](adjustments.md). For expressions, effects, form bindings and procedures shared by
different record types, see [Catalog programs](catalogs.md#catalog-programs).
This guide follows the draw and pool model used by Harrowing.

In [Harrowing](../rules/harrowing.ts), how many times does this callback run?

```ts
drawOnce(deck, 9).map(({ target, alignment }) => ({
  target,
  effect: effectFor(alignment),
}))
```

**54 times at build time.** TypeScript describes the effect of every possible card.
Later, when a player adds Harrowing to a hero, Hero Lab draws nine distinct cards
and uses the effects for that hero's alignment.

Type20 is a declarative domain-specific language (DSL) embedded in TypeScript.
You use ordinary TypeScript to construct a description of a game rule. The
compiler turns that description into scripts and controls that Hero Lab runs.

```text
Build time    TypeScript rule → rule definition → Type20 compiler
                                                      │
                                          .user and optional .aug
                                                      ↓
Hero Lab      Hero's alignment + player choices → reading → sheet effects
```

When writing a rule, ask **who knows the answer, and when?** The six suits and
nine alignments are known at build time. The hero's alignment, the cards drawn
and the bonuses already spent belong to a particular reading in Hero Lab.

## Start with one effect

A row pairs a **target** with an **effect**. This row gives one use of a +2
luck bonus on a Reflex save.

```ts
const row = { target: checks.reflex, effect: luck(2).consumable() };
```

Each part answers a different question.

| Question | Expression | Meaning |
| --- | --- | --- |
| What changes? | `checks.reflex` | The hero's Reflex save |
| How does it change? | `luck(2)` | Use the highest applicable luck bonus |
| How long does it apply? | `.consumable()` | Activate it for a roll, then spend it |

The modifier determines how values combine. The lifetime determines how the
player uses the effect. For example, [Training drill](../examples/training.ts)
gives two uses of an attack penalty and a persistent morale bonus to initiative.

```ts
import { checks, morale, penalty, spellAdjustment } from "type20/pf1";

const setback = { target: checks.attack, effect: penalty(2).consumable() };

export default spellAdjustment({
  id: "pDrill",
  source: { name: "Training drill" },
  onAdd: [{ target: checks.initiative, effect: morale(3).persistent() }, setback, setback],
  endWhen: "manual",
});
```

An array in `onAdd` gives the hero every listed row. Listing the same `setback`
object twice creates two independently spendable uses. With `endWhen: "manual"`,
the initiative bonus stays active after both uses are spent. Changing that one
setting to `"allConsumed"` would end the bonus with the second use.

## Follow a card through Harrowing

### Build the deck

Harrowing assigns each suit a target. For example, Key maps to `checks.reflex`.
Ordinary array operations pair each of the six targets with each of the nine
alignments.

```ts
const deck = Object.values(suits).flatMap((target) =>
  alignments.map((alignment) => ({ target, alignment })),
);
```

One of the resulting 54 entries is `{ target: checks.reflex, alignment: "LG" }`.
The card is lawful good. The hero's alignment is still unknown.

### Describe the possible outcomes

```ts
const effectFor = byAlignment({
  neutralOpposition: ["LG", "LE", "CG", "CE"],
  opposite: penalty(1).persistent(),
  identical: luck(2).consumable(),
  otherwise: luck(1).consumable(),
});
```

`byAlignment` returns a function that accepts the **card's** alignment.
Calling `effectFor("LG")` builds a **selector**, a list of conditions paired
with effects. Here is what that selector means for the lawful good Key.

| Hero at the time of the draw | Result if the card is drawn |
| --- | --- |
| Lawful good | One use of Reflex +2 luck |
| Chaotic evil | Persistent Reflex −1 |
| True neutral with LG chosen as the opposite | Persistent Reflex −1 |
| Any other valid case | One use of Reflex +1 luck |

For a true neutral hero, the player chooses **one** of the four listed
opposites in the wrench. That choice applies to the whole reading.

### Prepare the draw

The [core DSL](../src/dsl.ts) gives `drawOnce` its own `.map()` method.
Its implementation shows exactly where the callback runs.

```ts
export function drawOnce<T>(items: readonly T[], count: number) {
  return {
    map: (fn: (item: T) => Row): Batch => ({ mode: "sample", pool: items.map(fn), count }),
  };
}
```

`items.map(fn)` converts every card into a row. The resulting batch holds
all 54 rows and a separate count of nine. The compiler can now prepare the
outcomes for every possible hero before any player draws a card.

This distinction matters if you want to change the draw. Sampling the deck
yourself in TypeScript would bake that selection into the generated files.
Using `drawOnce` gives each new reading its own sample without replacement.

### Resolve and spend the reading

Suppose a neutral good hero draws the lawful good Key and the chaotic good
Key. Both grant Reflex +1 luck. Harrowing's `layout` groups matching targets
and modifiers into pools, so the player sees **Reflex +1 with 2/2 uses**.
Each use gives +1 on a separate roll.

Persistent penalties stack. A Reflex −1 and a Crown −1 together reduce
Reflex by 2. Harrowing uses `endWhen: "manual"`, so spending the last bonus
leaves both penalties in place.

Switching Harrowing off pauses the reading. Switching it back on restores
the same uses. A confirmed reroll replaces the reading and resets spending.
See [Using the pool tracker](harrowing.md) for the player controls.

## Where to make a change

| Change | Start here |
| --- | --- |
| Change the draw size or the outcomes of Harrowing | [Spell rule](../rules/harrowing.ts) |
| Define a Pathfinder check, bonus type or alignment relationship | [Pathfinder vocabulary](../src/pf1/index.ts) and [alignment selectors](../src/pf1/alignment.ts) |
| Express a new kind of selection, lifetime or batch shared by rules | [Core DSL](../src/dsl.ts) |
| Validate combinations and prepare the possible outcomes | [Compiler plan](../src/compiler/plan.ts) |
| Generate Hero Lab scripts, storage or controls | [Compiler](../src/compiler/index.ts) and [pool editor](../src/compiler/pools.ts) |

Before adding a primitive, try expressing the mechanic with the existing
pieces. Training drill already shows how to make a penalty spendable. A
special penalty type for that spell would duplicate the lifetime mechanism.

If the DSL lacks a capability, review the compiler and [tests](../test/) with
the rule in mind. Describe the new mechanic in the DSL, implement its Hero Lab
behavior in the compiler, and demonstrate it with a second example or test.
Check that existing rules still work and keep released IDs and keys stable
for saved characters. The [authoring constraints](../README.md#rule-authoring-constraints)
cover the current limits.
