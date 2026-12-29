# How the Type20 DSL works

Type20 is a declarative language embedded in TypeScript. Write a Pathfinder
1e rule in game terms. Type20 turns it into Hero Lab Classic scripts and
controls in a `.user` file and, when needed, a companion `.aug` file.

## Start with one effect

```ts
import { abilityModifier, abilityScore, add, adjustment, checks, enhancement } from "type20/pf1";

export default adjustment({
  id: "pT20Focus",
  name: "Battle focus",
  effects: [
    add(checks.attack, abilityModifier("CHA")),
    add(abilityScore("CHA"), enhancement(2)),
  ],
});
```

The first effect adds the Charisma modifier to attack. The second gives
Charisma a +2 enhancement bonus. In either order, the compiler schedules
the enhancement before Hero Lab calculates ability scores. The attack
bonus waits until Hero Lab knows the resulting modifier.

Required lists need at least one entry. TypeScript rejects `[]` and empty
constant tuples in places such as activation effects, adjustment profiles
and menu choices. You can also compute a list from rule data. Type20
checks its length when you build the rule.

**At build time**, TypeScript constructs descriptions. Functions such as
`abilityModifier` return expressions. Use `plus`, `minimum` and `floorDivide`
to combine them. Ordinary TypeScript arithmetic and `if` operate on values
already known while building the rule.

`abilityModifier` takes exactly one score. When mapping a list, write
`scores.map(score => abilityModifier(score))` so the array index and
the list itself stay out of the call. For a minimum modifier of +1, use
`maximum(abilityModifier("CON"), 1)`.

The CLI type-checks a single file and its imports before writing output.
Type20 also checks option names at runtime, including race filters and
tracker policies. Use
`chooseRace({ types: [creatureTypes.animal] })` and
`effectPools("Ward", { policy: { cost: 2 } })`. A typo such as `costs`
stops the build before it replaces the previous output.
Run `bun run check` for the full type check and lint.

**At play time**, Hero Lab evaluates those expressions using the hero's
current scores, equipment, selections and switches. A Charisma modifier
can change each time the character sheet updates.

## Where to find examples

| Directory | Purpose | Start here |
| --- | --- | --- |
| [`examples/`](../examples/) | Declare Pathfinder rules with public builders, conditions and effects. | [Feat menus](../examples/feat-menus.ts), [gear](../examples/gear.ts) or [spell trackers](../examples/wards.ts) |
| [`examples/advanced/`](../examples/advanced/) | Customize controls, saved state or explicitly scheduled programs. | [Purchase forms](../examples/advanced/outfitter.ts), [counter editor](../examples/advanced/owner-form.ts), [storage](../examples/advanced/reserve.ts) or [tag inheritance](../examples/advanced/field-study.ts) |
| [`diagnostics/`](../diagnostics/) | Investigate Hero Lab behavior on a disposable character. | [Native forms](poly-form.md), [activation instances](adjustment-storage.md#3-repeated-activations) or [bonus stacking](bonus-verification.md#stacking-and-menus) |

Place a new file according to what it teaches. For example, a feat that
grants a bonus to a chosen skill belongs in [examples](../examples/feat-menus.ts).
A trial that checks whether two menus survive a reload belongs in
[diagnostics](../diagnostics/feat-menus.ts). Keep automated replays in
[`verify/`](../verify/). The default build includes only [`rules/`](../rules/).

Rules and ordinary examples use the public Pathfinder, bonus item and
custom form entry points. Rules can share helpers within `rules/`.
Diagnostics can reuse rules and import `type20/core` and `type20/herolab`.
Keep imports of compiler internals inside the library.

Actions, targets, predicates, picks, menus and calculated values are opaque in TypeScript.
Build them with functions such as `add`, `skillBonus` and `above`. Pass the
result to another builder unchanged. To vary a rule, pass different arguments
to its builder. Copying an action with object spread loses its type.

Use `pickOf` for a fixed record, `choose` for a hero pick and
`chooseDefinition` for a definition. Reuse the same menu in `inputs`
and in its effects. A copied menu loses its binding.

`definitionCount(race.input)` returns the number of installed definitions
matching a `chooseRace` query as text, including `"0"` for no matches.
It needs no selection. Use it outside bootstrap loops.

In ordinary examples, pass the record or stat itself to the builder.
Use [named references](catalogs.md#author-a-record) such as `skills.fly`
or `classes.barbarian`. Keep your own record IDs stable. The
[example tests](../test/examples.test.ts) check for native IDs, access to
internal properties and imports from the compiler or advanced examples.

## Choose a builder

| What you want to build | Start with |
| --- | --- |
| A switch, selection or counter that affects the sheet | [`adjustment`](adjustments.md) |
| An adjustment with its own In-Play controls | [`activation` and `resource`](adjustments.md#grant-an-ability-or-a-resource) |
| A feat, ability, item or gear record | [`catalog` and record builders](catalogs.md) |
| A weapon or armor property | [`weaponProperty` or `armorProperty`](adjustments.md#write-a-weapon-or-armor-property) |
| A persistent draw with spendable effects | [`spellAdjustment` and `effectPools`](#stateful-rules) |
| A form selected from installed creatures | [Beast Shape](beast-shape.md) |

Record builders share `effects`, `requirements`, `uses`, `grants` and
`toggle` where applicable. Declare the equipment bonus once. The builder
supplies the equipped check. See [Gear](../examples/gear.ts) for examples.

A [feat](adjustments.md#put-effects-on-a-feat-or-an-item) accepts up to two
`choose` menus in `inputs`. Its effects wait until the feat is enabled and
every declared menu has a selection. Counters are available on adjustments.

## Select targets and conditions

A target names what changes. A predicate describes when it changes.
A selection lets the player choose a target. A collection applies the
same declaration to each eligible pick.

```ts
import { add, adjustment, choose, counter, forEach, hero, melee, weaponBonus, when, above, where } from "type20/pf1";

const weapon = choose(hero.weapons);
const amount = counter({ min: 0, max: 5 });
export default adjustment({
  id: "pT20Train",
  name: "Weapon training",
  inputs: [weapon, amount],
  effects: [
    when(above(amount, 0), add(weaponBonus(weapon), amount)),
    forEach(where(hero.weapons, melee), w => [add(weaponBonus(w), 1)]),
  ],
});
```

A selected melee weapon receives both additions. TypeScript calls the
`forEach` callback once to describe the operation. Hero Lab iterates
over the actual weapons. Reuse the same `weapon` and `amount` objects
when referring to the declared controls.

## Resolve bonuses and dependencies

Write independent effects in any order. Use [an explicit sequence](semantics.md#explicit-order)
when one effect needs the result of another. Before you calculate or cap a
bonus, [choose the field you mean](semantics.md#targets-and-values).
Hero Lab stores typed modifiers separately. Two circumstance bonuses of
+3 and +2 stack to +5. Two morale bonuses of those amounts give +3.

Use `when` for a condition Hero Lab can evaluate. When the player must
judge the situation, use `against("traps", add(checks.reflex, 2))`.
The player sees a +2 note on Reflex and the save stays unchanged.
Only `add` can go inside `against`.

## Inspect a rule

```sh
bun src/cli.ts explain examples/gear.ts
bun src/cli.ts explain examples/shared-abilities.ts
```

The report lists contributions, dependencies and the stages chosen by
the compiler. Use it to find a conflicting read or a missed deadline.
It cannot predict a character's final totals or inspect opaque procedures.
Run [verification](property-testing.md) to check observable behavior.

## Stateful rules

Some rules create choices that must survive a save and reload. In
[Harrowing](../rules/harrowing.ts), how often does this callback run?

```ts
import type { Check, Selector } from "type20/core";
import { draw, type Alignment } from "type20/pf1";

type Card = { target: Check; alignment: Alignment };
function reading(deck: readonly Card[], effectFor: (alignment: Alignment) => Selector) {
  return draw(deck, 9, { replacement: false }).map(({ target, alignment }) => ({
    target,
    effect: effectFor(alignment),
  }));
}
```

**54 times at build time.** Each of six suits pairs with nine alignments.
Hero Lab later draws nine distinct cards for one reading and applies the
outcomes for the hero's alignment.

### Targets, modifiers and lifetimes

A row pairs a **target** with an **effect**. This row gives one use of a +2
luck bonus on a Reflex save.

```ts
import { checks, luck } from "type20/pf1";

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
  id: "pT20Drill",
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
import { alignments, checks } from "type20/pf1";

const suits = {
  Hammer: checks.attack, Key: checks.reflex, Shield: checks.fortitude,
  Book: checks.skills, Star: checks.will, Crown: checks.anyD20,
};
const deck = Object.values(suits).flatMap((target) =>
  alignments.map((alignment) => ({ target, alignment })),
);
```

One of the resulting 54 entries is `{ target: checks.reflex, alignment: "LG" }`.
The card is lawful good. The hero's alignment is still unknown.

### Describe the possible outcomes

```ts
import { byAlignment, luck, penalty } from "type20/pf1";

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

The [core DSL](../src/dsl.ts) maps every card to a row when TypeScript runs.
The batch holds 54 candidates, a draw size of nine and a replacement policy.
For draws without replacement from up to 79 fixed candidates, Type20
prepares the pool string at build time. Larger pools use ordinal sampling.
Hero Lab chooses the indexes when the reading initializes or the player confirms
a reroll. Setting `replacement: true` lets one candidate appear multiple times.

### Resolve and spend the reading

Suppose a neutral good hero draws the lawful good Key and the chaotic good
Key. Both grant Reflex +1 luck. Harrowing's `layout` groups matching targets
and modifiers into pools, so the player sees **Reflex +1 with 2/2 uses**.
Each use gives +1 on a separate roll.

Persistent penalties stack. A Reflex −1 and a Crown −1 together reduce
Reflex by 2. Harrowing uses `endWhen: "allConsumed"`, so both penalties stop
when the last bonus is spent. The adjustment stays on, and restoring a use
brings the penalties back.

Switching Harrowing off pauses the reading. Switching it back on restores
the same uses. A confirmed reroll replaces the reading and resets spending.
See [Using the pool tracker](harrowing.md) for the player controls.

## Reuse the parts of a tracker

Use `effectPools(prefix, options)` on a spell adjustment for a wrench editor and
one parameterized In-Play ability. The editor groups duplicate effects by target
and modifier. Optional `onActivate` and `onSpend` callbacks receive the zero-based
pool slot. They run on the ability after the charge, checkbox and saved
state have been updated. If activation spends a use, `onSpend` runs before
`onActivate`. An early return from one hook leaves the transition intact
and the other hook still runs. Use `program.root` for the parent.
`onReset` runs on the parent after a successful reroll. Loading, pausing and
resuming do not spend a use.

Import rule builders and effects such as `add` from `type20/pf1`.
Low-level programs and tracker editors live in `type20/core`.

| Need | Use |
| --- | --- |
| Persistent fields | `allocate("S1", { stores: digits(2), mode: flags("AB") })` assigns offsets in declaration order. Run `init` and the checks in `verify` before reading or updating individual cells. |
| Collections | `groups` groups input data at build time. `indexed` reads fixed-width entries in Hero Lab and provides `each` and `total`. `lookup` dispatches by runtime key. |
| Lifecycle | `initializeOrReset` gates setup on fresh state or a reset request. `lifecycle` compares requested and previous states, checks availability and handles resume. Use `spend` on the transition that consumes a charge. |
| Interaction | A dynamic `Editor` combines `place`, buttons, toggles and labels. A named counter's `buttons` use its allocated slot. Their optional `minimum` and `canIncrease` limits can depend on other counters. Catalog forms support the same controls. |
| Sampling | `program.sample` visits drawn indexes. `program.samplePick` gives each eligible pick on the current character an equal chance and skips the callback when none match. |

Use named stages such as `"level"` with `program.on`. When a rule needs a
raw schedule, supply a [Classic phase ID](simulator.md#script-scope-and-phase-ids)
and an integer priority. Use `each` inside a pick loop and `eachThing`
inside a definition or bootstrap loop. `exitLoop` skips the remaining
effects of the innermost loop. Classic still scans the remaining picks.

### Choose a policy and an editor

[Ward practice](../examples/wards.ts) sets `policy` to spend two charges
on activation and allow both wards at once. By default a tracker spends one
charge when unchecked, allows one active pool and pauses on disable.
Use `disabled: "release"` to clear active selections on disable.
`canActivate` supplies extra conditions for a new activation.
With `endWhen: "allConsumed"`, an effect ends once no individual pool can pay
the cost and the last paid activation has finished. This is worked out from the
saved counts each time, so the adjustment stays on and restored uses bring its
lasting effects back. A reading that has no uses at all does not end.

[Watch reserve](../examples/advanced/reserve.ts) counts twelve uses with a versioned
base-36 counter. [Watch shift](../examples/advanced/watch-editor.ts) reuses the rule
with a compact editor. A `TrackerEditor` receives the bound captions, buttons,
choices and totals. Use `program.place` to position them, or start with
`standardTracker(view)` for the two-section editor. The editor does not own
the saved values.

### Sample native records

[Wild watch](../examples/wild-watch.ts) uses `drawRaces` to sample installed
races with the same types, optional sizes and exclusions as `chooseRace`.
Give each requested type one outcome. The optional `trace` label logs the
draw index, race ID and name.

```ts
import { checks, creatureTypes, drawRaces, luck } from "type20/pf1";

const encounter = drawRaces({
  types: [creatureTypes.animal, creatureTypes.magicalBeast], count: 3, replacement: false,
});
const onAdd = encounter.classify({
  animal: { target: checks.reflex, effect: luck(1).consumable() },
  magicalBeast: { target: checks.will, effect: luck(1).consumable() },
});
```

For other components, use `drawNative`. Choose `from: "definitions"` for installed things or
`from: "picks"` for instances on the character. The filter and iteration order
must stay stable while sampling. If the collection is too small, the default
stops the evaluation before recording a partial result. Use `program.sampleNative`
for a custom callback and an optional `insufficient` action list.

## Advanced programs

Use the ordinary effects API for game rules. The lower-level `program`
API is for implementing reusable library behavior and custom controls.
Explicit `program.on` blocks and `call(procedure, step)` choose their own
timing. The compiler cannot infer their reads and writes. See
[Catalog programs](catalogs.md#catalog-programs).

With `program.bonus`, resistance requires a fixed saving throw or all
saves. Dodge requires Armor Class. Use `program.child` or `program.find`
with the corresponding ID. A menu choice or loop variable does not
establish which fields are available, even in an item callback.

### Share an evaluation

An adjustment can combine declarative actions with `programs`. Both share
the adjustment guards and script index allocation. Use `setup` for work that
must run even while the adjustment is disabled. [Wildlife study](../examples/advanced/field-study.ts)
inherits the native type of a leopard during setup and adds its name only while
enabled. The [survey test](../test/program.test.ts) combines a counter with a
runtime enumeration of skills.

The Pathfinder library defines the stages, field mappings, macros and native
procedure calls. `collectionCheck` targets filtered character picks and
`checkGroup` combines targets. The existing `checks.anyD20` covers attacks,
three saves, skills and initiative. Use `programEffect` for an effect that runs
actions instead of changing a numeric field.

### Use a native component

```ts
import { program as p } from "type20/core";
import { components, effectTarget } from "type20/pf1";

const armor = effectTarget("W", "Armor", (modifier, stacks) => [
  p.forEachPick(components.armor, [
    p.increase(p.numberField("Bonus", p.each), p.multiply(modifier.delta, stacks)),
  ], p.fieldTest("gIsEquip", p.present)),
]);
```

This example defines an additive effect. Its callback owns stacking and targeting.
Hero Lab evaluates the filter against the hero's current armor. For installed
definitions, use `forEachThing` and `eachThing`. Harrowing uses that query to
find a unique spell reference by name, school and level. No external catalog
export is required. Hero Lab determines which fields and components exist.

### Field access

The compiler [checks field storage and script permissions](property-testing.md#compiler-checks)
when it renders a program. For example, `numberField("wCrit", weapon)` can read
the value during evaluation. Its formatted text is available to labels, triggers
and prerequisite validation. A `validate` program emits an `evalrule`, which
cannot read finalized text.

### Save compatibility

Harrowing uses a versioned `P1` layout. The 18 grant counts, 12
activation flags and 12 spent counts occupy 44 characters including the version.
Changing field order or pool ordering requires a migration. The default storage
uses Notes with a verified 64-character capacity. An entity with its own saved
text field can supply `state.savedText(id)` and the corresponding capacity.
The binding declares that field to Type20. The entity must already provide it.

See the [independent examples](../test/pool-primitives.test.ts) for a supplies
editor, a resource that spends two units, and a tracker with lifecycle hooks.

## Where to make a change

The [Hero Lab entry point](../src/herolab.ts) routes definitions to the
[Pathfinder library](../src/pf1/) and passes their document entries to the
[compiler](../src/compiler/index.ts) for ordering, validation and serialization.

| Change | Start here |
| --- | --- |
| Change the draw size or the outcomes of Harrowing | [Spell rule](../rules/harrowing.ts) |
| Define a Pathfinder check or alignment relationship | [Pathfinder checks](../src/pf1/checks.ts) and [alignment selectors](../src/pf1/alignment.ts) |
| Add a bonus type to ordinary effects | [Targets and bonuses](../src/pf1/adjustments.ts) and [script generation](../src/pf1/adjustment-entries.ts) |
| Express a new kind of selection, lifetime or batch shared by rules | [Core DSL](../src/dsl.ts) |
| Check ordinary effect conflicts and scheduling | [Analysis](../src/pf1/analysis.ts) and [resolution](../src/pf1/resolution.ts) |
| Validate tracker combinations and prepare the possible outcomes | [Rule plan](../src/patterns/plan.ts) |
| Generate Hero Lab scripts, storage or controls | [Programs](../src/compiler/program.ts), [tracker storage](../src/patterns/tracker-store.ts) and [editor](../src/patterns/pool-form.ts) |

Before adding a primitive, try expressing the mechanic with the existing
pieces. Training drill already shows how to make a penalty spendable. A
special penalty type for that spell would duplicate the lifetime mechanism.

If the DSL lacks a capability, review the compiler and [tests](../test/) with
the rule in mind. Describe the new mechanic in the DSL, implement its Hero Lab
behavior in the compiler, and demonstrate it with a second example or test.
Check that existing rules still work and keep released IDs and keys stable
for saved characters. The [tracker reference](trackers.md)
covers the current limits.
