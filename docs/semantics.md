# Type20 effect semantics

These rules govern ordinary effects within one authored record.
See [Authoring adjustments](adjustments.md#calculate-bonuses-from-other-values)
for the available targets and [the DSL guide](dsl.md) for examples.

## What counts as one record

For dependency analysis, one record is one authored rule. Analyze an
adjustment together with its Type20-defined abilities and activations,
including activation instances. Hero Lab gives them separate entries
and schedules. Check the effects that can run together, including those
in the selected profile. Analyze shared activations separately for each
parent that grants them.

For example, if an adjustment raises Stealth and its activation reads
Stealth to increase Will, report a conflict naming both effects. Separate
entries do not establish an order. A reference to an installed record by
ID does not bring that record's effects into the analysis.

## Independent effects

Rearranging sibling mechanical effects must preserve their result.
If two effects need an order that the compiler cannot infer from these
rules, the build fails in either order. This applies inside conditions
and loops too.

| Operations on the same field or tag | Resolution |
| --- | --- |
| Additions, including overlapping selections | Apply all contributions under the native stacking rules. |
| Multiplications | Apply all factors. |
| Additions and limits | Add first, then apply the limits. |
| Several limits | Use the highest floor and lowest cap. |
| Multiplication with addition, a limit or assignment | Conflict. |
| Assignment or replacement with another change | Conflict. |
| Reading a value or testing a tag that another effect changes | Conflict unless a final read or explicit sequence applies. |

Check actual operations on potentially shared targets. Adding 1 to all
weapons and 1 to a selected weapon is valid. Checking for Keen while
another declaration grants Keen to a potentially matching weapon needs
an explicit order. Reads include conditions and `forEach` filters.

## Limits and ability scores

Let `stealth` denote the additive Stealth bonus field. With 4 already in
that field, these effects leave 5 in either order.

```ts
import { add, capAt, pickOf, skillBonus, skills } from "type20/pf1";

const stealth = skillBonus(pickOf(skills.stealth));
const effects = [capAt(stealth, 5), add(stealth, 3)];
```

Use `add(stealth, minimum(amount, 5))` to limit just one contribution.
Reject a fixed floor of 8 with a fixed cap of 5. If calculated bounds
cross at runtime, apply the floor first and let the cap win.

**Ability scores only accept additive changes.** Use
`add(abilityScore("STR"), enhancement(2))`. Reject `capAt`, `floorAt`,
`set` and `multiply` on an ability score, even inside a sequence.
Hero Lab collects bonuses before it calculates the score. Capping the
bonus field at 18 cannot enforce a maximum Strength of 18.

## Explicit order

`sequenceOf` is the only way to request an order among ordinary effects.
Each step sees the preceding steps. Here Will uses the increased Stealth
bonus, even if the outer cap later reduces that bonus.

```ts
import { add, bonusOf, capAt, checks, pickOf, sequenceOf, skillBonus, skills } from "type20/pf1";

const stealth = skillBonus(pickOf(skills.stealth));
const effects = [
  capAt(stealth, 5),
  sequenceOf(add(stealth, 3), add(checks.will, bonusOf(stealth))),
]
```

Treat a sequence as one declaration among its siblings. An outside limit
applies after the sequence. Any other outside change to a value the
sequence reads or limits conflicts with it. An addition's implicit update
of its own field does not count as a separate read. Independent additions
remain compatible.

Two separate sequences do not order each other. If one limits Stealth
and the other adds to it, put both operations in distinct steps of one
sequence or move the limit outside both. The same rule applies to
siblings inside a single `when` step.

If Hero Lab cannot honor the order, name the record, the failing step
and the timing constraint. Describe conflicting effects in game terms,
such as “adds 1 to Stealth” and “reads Stealth to calculate Will”.

### Separately stored bonuses

`set` replaces the additive field and `multiply` scales it. Neither changes
a contribution Hero Lab stores separately. If a group bonus or a typed
modifier also affects that target, put `set` or `multiply` before that
contribution in a shared `sequenceOf`. Without that order the build fails.
The same rule applies when changing a group and adding to one member.
For example, `sequenceOf(set(checks.saves, 3), add(checks.will, 2))`
contributes +3 to each save and another +2 to Will.

Independent uses of `set` and `multiply` on a group and a member need
no sequence. Each changes its own field. For example,
`set(checks.will, 2)` and `set(checks.saves, 3)` contribute +5 to Will
in either order, with or without `sequenceOf`. The usual conflict checks
still apply if one effect reads a field the other changes.

```ts
import { add, checks, sequenceOf, set } from "type20/pf1";

sequenceOf(set(checks.will, 3), add(checks.saves, 2))
```

These effects contribute +5 to Will. Reversing the steps fails the build.
With `add(checks.will, 2)` instead, both steps write the same field, so
either sequence works. Adding first leaves +3 and setting first leaves +5.

```ts
import { add, checks, morale, multiply, sequenceOf } from "type20/pf1";

sequenceOf(multiply(checks.will, 2), add(checks.will, morale(2)))
```

With +1 in the additive field and no other bonuses, this gives +4 to Will.
Reversing the steps fails because the +2 morale bonus would escape the
multiplier. A plain +2 added before doubling would give +6.

A calculation can read `bonusOf(checks.will)` before a later bonus to all
saves or a typed bonus to Will in the same sequence. Reading it afterward
fails because the additive field excludes those contributions. A condition
around the sequence counts as an earlier read. A note's displayed value
always counts as a final read.

## Conditions

Compound conditions short-circuit from left to right. For example,
`all(hasRecord(feat), switchedOff(feat))` checks the switch only if the
hero has the feat. An `any` stops after its first true test.
A single `when` can check [59 simple terms](property-testing.md#long-conditions)
in either form. Nested conditions and branches in the guarded effect
also count toward the script's branch limit.

A condition is **stable** if no ordinary effect in the same record can
change a field or tag it reads. Include changes from the parent and its
activations, even through overlapping selections. Ignore writes from
other records when deciding stability.

A stable condition may be tested again at each required Hero Lab stage.
If the condition can change within the record, test it once for the
whole guarded sequence. Reject the sequence if its steps must run at
different stages.

Two tests for different values of a counter exclude each other only
when they read the same entry's counter. Children can share an adjustment
counter. Each activation instance has its own activation amount, even
when the same counter declaration is reused.

A single guarded effect may change the value it tests.

```ts
import { below, bonusOf, pickOf, set, skillBonus, skills, when } from "type20/pf1";

const stealth = skillBonus(pickOf(skills.stealth));
when(below(bonusOf(stealth), 3), set(stealth, 3))
```

Check the condition once before applying that effect. Reject an unordered
group if another effect depends on the changed condition or value.
Use a sequence to express the dependency.

```ts
import { sequenceOf, when, type Action, type Predicate } from "type20/pf1";

function onSlashing(slashing: Predicate, makePiercing: Action, addDamage: Action) {
  return when(slashing, sequenceOf(makePiercing, addDamage));
}
```

Here `makePiercing` removes the slashing tag. Retesting `slashing` before
`addDamage` could silently skip the damage.

## Targets and values

A check or skill target identifies what to change. A calculation, label
or condition must explicitly choose what to read.

- `bonusOf(stealth)` reads the additive field at that step. If the same
  record grants a typed modifier to Stealth, a calculation or condition
  must explicitly read the field **before** that modifier in `sequenceOf`.
  A later or unordered read fails because it would omit the modifier.
  A note always reads the final value, so moving it earlier cannot help.
  Hero Lab distributes group changes later, so a record cannot rely on
  a group change reaching an individual field.
- `totalOf(stealth)` and `totalOf(checks.will)` read Hero Lab's final skill
  and save totals. Use them in a title or annotation. They arrive too
  late to calculate another save, skill or ordinary situational note.
- A limit applies to the additive field. Within a record, Type20 rejects
  a limit paired with a separately stored bonus to that target. It also
  rejects a limit on a group paired with a change to a member, or the
  reverse, even in a sequence. This covers all saves, all skills and
  Knowledge skills. Other records can still change the total.
  See the [live results](bonus-verification.md).

### Related targets that remain independent

Type20 checks operations on the fields a rule names. It does not trace
every contribution Hero Lab combines into a sheet total. The following
pairs can appear together in one rule without a sequence.

| A limit on | Leaves this separate change untouched |
| --- | --- |
| `armorClassBonus` | A dodge bonus from `dodgeBonus` |
| `checks.attack` | A maneuver bonus such as `maneuverBonus("trip")` |
| `checks.attack` or `damageBonus` | A bonus to one weapon from `weaponBonus(weapon)` |

For example, `capAt(armorClassBonus, 5)` and `add(dodgeBonus, 9)` leave
the full +9 dodge bonus in place. To limit that contribution, apply the
limit to `dodgeBonus` itself. Reading, setting or multiplying one of these
fields also leaves the other field independent.

## Final reads and presentation order

- Equipment reads the size of the selected creature form. For example,
  `polymorph()` adjusts armor after `creatureForm` sets the hero's size.
  Two simultaneous size assignments still conflict.
- Ability scores and modifiers read the finalized score regardless of
  declaration position. Reject an explicit order that requires a score
  before Hero Lab can finalize it.
- Notes always display the final available value of the field they read,
  even inside a sequence. A note cannot capture an intermediate value.
  Its own `when` condition is tested at its step, before an outside
  limit. If that test and the final display would require splitting a
  changing guard, the build fails in either order.
- Text appended to the same destination appears in declaration order,
  even when its values become available at different stages. An adjustment's
  own annotations precede the selected profile's annotations. Competing
  assignments such as two calls to `title` require an explicit sequence.
  Swapping two appends requests a different display order. The compiler
  rejects a display order that would violate a dependency.

## Situational effects

Use plain functions. `when` applies an effect automatically when its
predicate holds. `against` accepts only an `add` and displays a note.
It never changes the unconditional total.

```ts
import { add, against, checks, circumstance, dodgeBonus } from "type20/pf1";

const coldWeather = "cold weather";
const meleeAttacks = "melee attacks";
against(coldWeather, add(checks.fortitude, circumstance(2)))
against(meleeAttacks, add(dodgeBonus, 2))
```

Use the same form for gear, rage powers and barbarian stances. Only
`barbarianStance` counts toward the Unchained one-stance limit. An
ordinary `ragePower` has a duration in rounds and may run alongside it. For [combined gear notes](catalogs.md),
`supplements` names the other item explicitly. This link is specific to
that note and gives no general ordering guarantee between records.

## Scope

The compiler coordinates ordinary effects within one record. It cannot
order other records or isolate their contributions to a shared field.
Typed bonuses stored separately can raise the sheet total above a field
cap. Explicit `call(procedure, step)` and `program.on` blocks keep their
author-selected timing and fall outside these guarantees.
