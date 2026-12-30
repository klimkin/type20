# Pathfinder catalogs

[Bellwater](../examples/bellwater/index.ts) is an original setting with two river
deities and a family of flying rays. [Gear](../examples/gear.ts) demonstrates
equipment. [River Patrol](../examples/river-patrol.ts) combines items, companions
and adjustments. [Outfitter](../examples/advanced/outfitter.ts) builds two
purchase forms. [Communal Spell](../examples/communal-spell.ts) grants a
metamagic feat to clerics. All examples build without Hero Lab.

```powershell
bun run build:catalogs
```

| Generated file | Contents |
| --- | --- |
| `output/Type20-River-Patrol.user` | 13 records including equipment, adjustments, a companion and rule fixes |
| `output/Type20-Bellwater.user` | Kell, Rusk, the Bellskate subtype and five NPC races |
| `output/Type20-Outfitter.user` | Two items, shared procedures, 16 validation rules and two purchase forms |
| `output/Type20-Outfitter.aug` | Two entities with purchase templates and the custom magic item bootstrap |
| `output/Type20-Gear.user` | Ghost cape, a Strength belt, furs and a cold weather outfit |
| `output/Type20-Communal-Spell.user` | A cleric house rule with a feat, a metamagic power and an automatic grant |

## Install

The default build and install commands omit the examples. Choose a single
catalog to try. The installer handles both files for Outfitter.

```powershell
bun run install --rule examples/bellwater/index.ts
bun run install --rule examples/advanced/outfitter.ts
```

River Patrol replaces the native Fey-Touched template and Guarded Stance
power. Check for competing replacements before installing that example.

## Write a description

Use a plain string for short descriptions. For longer text, import
`prose` from `type20/pf1` and write the description alongside the rule.

```ts
import { feat, prose } from "type20/pf1";

const trailSigns = feat({
  id: "fTrailSign",
  name: "Trail signs",
  description: prose`
    A broken twig or a scuff in the dust can reveal
    which way a traveler went.

    **Example**\
    Look for *fresh* tracks near the ford.
  `,
});
```

`prose` removes the shared indentation and joins wrapped lines with a
space. Leave a blank line between paragraphs. End a line with a backslash
to force a single line break. Use `**bold**` and `*italics*` for emphasis.
Emphasis can span wrapped lines within one paragraph. Write `\*` for a
literal asterisk, including a footnote mark. Parentheses can touch emphasis,
as in `(level 5)*note*`. Keep emphasis markers separate from adjacent
digits. `5*3*2` and `(5)*(3)*(2)` stay literal and `*3*` emphasizes the
number. Plain strings pass through unchanged.

The [Bellwater deities](../examples/bellwater/deities.ts) use a paragraph
for each legend and a bold heading for the ritual at each shrine.

## Equipment and daily uses

Inspect a catalog with `bun src/cli.ts explain examples/gear.ts`.
The same [effect semantics](semantics.md) apply to ordinary effects on
items and feats. A calculated daily count participates in dependency
checks even when the item's effects are toggled off. Equipment keeps its
daily maximum while unequipped, whether the count is fixed or calculated.
Properties benefit the hero only while equipped. Changes to the weapon
itself, such as its damage type, also apply in inventory.

Build [Gear](../examples/gear.ts) alone with `bun src/cli.ts examples/gear.ts`.
It replaces two stock clothing records. Loading it alongside `HR fix (furs).user`
would install competing replacements. The cape has its own ID, so loading
`ravenloft.user` as well would give you two capes.

The cape preserves the original head slot, caster level and separate spell
references for casting and display. The original usage setting means once per
ally per day. The example follows the description and grants one use per day.

Feats, class and racial abilities, wondrous items, custom magic items, gear and
item properties accept `requirements`, `uses`, `grants`, `toggle` and `effects`.
Use `uses: { count: 2, per: "day" }` for a fixed limit or supply an expression for
the count. The tracker records uses separately from the activation checkbox.
For a spell on equipment, supply a fixed daily count and put
`itemSpell(spell)` in `grants`. An optional second spell supplies the tooltip.

Use `senses.lowLight`, `senses.scent`, `senses.darkvision(60)`,
`senses.blindsense(30)`, `senses.tremorsense(30)` and
`energyResistance("cold", 5)` as grants. Ordinary grants on gear and wondrous
items require the item to be worn. Armor and weapon properties grant their
extras once while any item with that property is equipped.

`gear` supports weight, cost, clothing, merged stacks and situational protection.
The outfit adds a +5 note to Fortitude against cold weather. The furs contribute
+2 to the first matching worn outfit or show their own note when worn alone.
For a standalone note, put `against` in `effects`. For one shared note, give
both items a `combinedNote` and point the supplement at the original outfit
record. The [gear example](../examples/gear.ts) declares the furs this way.

```ts
import { add, against, checks, circumstance, equipment, gear } from "type20/pf1";

gear({
  id: "gFurs", name: "Furs", weight: 5, cost: 12,
  combinedNote: against("cold weather", add(checks.fortitude, circumstance(2))),
  supplements: equipment.coldWeatherOutfit,
})
```

Define both items in the same catalog. Omit `supplements` on the item that
owns the note. An unresolved `supplements` reference fails the build.
Both notes must describe the same target, bonus type and situation. Use a
fixed target and a positive integer amount. Combined notes and daily uses
share a tracker, so a record cannot declare both.

## Author a record

```ts
import { add, catalog, competence, pickOf, skills, skillBonus, wondrousItem } from "type20/pf1";

export default catalog({
  name: "Field gear",
  records: [
    wondrousItem({
      id: "ioTrail", name: "Trail gloves", slot: "hands", cost: 400,
      effects: [add(skillBonus(pickOf(skills.survival)), competence(2))],
    }),
  ],
});
```

A catalog groups definitions with different component sets in one file. An item can reference installed picks through typed records. The compiler supplies the equipment check and evaluation timing. Use `sources` for book restrictions and `replaces` to supersede a native record.

Use the record itself for a reference. For example, `replaces: outfit`
and `supplements: outfit` can share one gear reference. A companion's
`masterHas` requirement accepts the feat returned by `feat(...)`.
Omit `replaces` to create a new record. Use a matching reference for a
replacement, such as `replaces: feats.powerAttack` on a feat. Direct builds
reject missing targets and mismatched kinds such as `skills.fly` on a feat.

For an unlisted target, use `record` with a compatible query. For example,
`wondrousItem` accepts `replaces: record(components.gear, "ioBelt")`.
The query describes where to look for the record. Several kinds can
share a query.

| Query | Compatible replacement builders |
| --- | --- |
| `components.abilities` | Racial abilities, class abilities and stances |
| `components.racialAbilities` | Racial abilities |
| `components.gear` | Gear, wondrous items and weapons |
| `components.races` | Monsters and animal companions |

Named references keep their known kind. For example, `equipment.furs`
identifies ordinary gear, so a wondrous item cannot replace it. A custom
item uses its declared component set and defaults to a wondrous item.
Type20 checks compatibility in TypeScript and direct builds. Hero Lab
determines whether an ID exists and identifies the intended record.
A plain ID string gets only a format check.

Use named references from `type20/pf1` for installed content. A deity
takes `domains: [domains.law]` and `favoredWeapons: [weapons.dagger]`.
A creature can use `type: creatureTypes.outsider` and a companion can
use `classes: [classes.druid]`. For a monster, declare improvements as
`improve: [{ ability: abilities.regeneration, amount: 2 }]`. A template's
damage reduction takes an `ability` reference and at least two `tiers`.
Start at 1 HD and give each subsequent tier a higher threshold. The optional
`familiar` block requires both `levelMessage` and `featMessage`. Supply the
wording for the two prerequisite failures.

List each skill once in a monster's `ranksPerHitDie` or a subtype's
`perHitDie.innateSkills`. On December 28, 2026, a three-HD test creature
in Hero Lab received six innate ranks in Fly and Climb when Fly appeared
twice on its subtype and Climb twice on the monster. Swim and Perception
appeared once each and received three ranks apiece. Type20 rejects
duplicates within either list, including a skill named again by ID.
With each skill listed once, the live check showed three ranks in all
four skills.

For a book restriction use `sources: [books.advancedPlayersGuide]`.
Define a custom source with `userSource("T20Bell", "Bellwater")`.
Use `userSource("T20Bell")` where the source is already defined.
The compiler supplies the parent group.

For a monster, use `role: "combat"`, `"spellcaster"`, `"skill"`, `"special"`
or `"any"`. Supply the creature's environment, organization and treasure
even when they are absent from its description. A direct build checks the
required fields and the native role and size tags. For example, it accepts
`role: { id: "Spell" }` and rejects `role: "Spell"` or `size: { id: "Smal11" }`.

An innate spell can count as a sense with `innate.atWill(spells.seeAlignment,
subtype, { sense: true })`. Use `innate.alternateForm(spells.alterSelf,
"a human")` for a fixed shape. The spell supplies its polymorph effect.
The ability defaults to Change Shape. To override it, pass an ability
reference or a native ability ID as the third argument.

For an off-hand occupancy check, use `slot: "offHand"` with
`occupiedBy: ["secondary", "double"]`.

### Choose a grant target

Type20 checks typed references both in TypeScript and during a direct
build. Use typed references directly in `grants`. Granted feats skip their purchase prerequisites.
A plain ID carries no kind. Wherever a feat can be granted, a plain ID
also skips prerequisites. Fixed class abilities reject bare IDs.
Elsewhere the author must check untyped IDs in Hero Lab.

Pass an authored record directly to a grant or a condition. For example,
`grants: [training]`, `hasFeat(training)` and `hasRecord(training)` can
all use the same feat. Include its definition in the catalog as well.
Type20 checks the record's kind before emitting its ID. For example,
`innate.ability(bellskate)` grants the subtype with its prerequisites intact.
`catalogRef(record)` remains available when you need a separate named reference.

| Where the grant appears | Accepted record kinds |
| --- | --- |
| `innate.rated`, `summon`, `onHit`, `poison`, `skill`, the ability in `alternateForm`, or `ability` with an amount | Ability, including a racial ability |
| `innate.ability` without an amount | Ability, class ability, feat, language, subtype or weapon |
| `innate.advancement` | Ability, class ability, feat, language, subtype or animal trick |
| `innate.atWill` | Spell |
| Feat, racial ability or selected class option (`optionFor`) | Ability, class ability, feat, language, tracker, weapon, gear or spell |
| Fixed class ability | Typed language reference only |
| [Adjustment, profile or creature form](adjustments.md) | Ability, class ability, feat, language, tracker or weapon |
| Gear, wondrous items, custom magic items and item properties | Ability, class ability, feat, language or tracker |

Use `innate.poison(abilities.strengthPoison, "sting", 2, 4)` to attach
poison to a sting. The helper checks that the record is an ability.
Hero Lab determines what that ability does. For a skill bonus, pass the
ability that grants the bonus, as in
`innate.skill(abilities.survivalBonus, 4, "when tracking by scent")`.

Use `innate.ability(weapons.dagger)` for an existing weapon on a creature.
Use `innate.attack(...)` to set natural attack dice or attack counts.
Natural attacks require supported damage tags. For `thrownAttack`, use a
positive fixed amount or dice such as `d6` or `2d4`. Set the critical minimum
between 1 and 20 and the multiplier to at least 2.

Monster hit dice and hit points must be positive integers. Challenge,
gear cost and weight must be finite and nonnegative. These checks also
apply to numeric fields in custom items and raw Pathfinder records.
Use numbers for costs, weights and caster levels, including zero. A property price uses
either a positive integer `bonus` or a nonnegative `gold` amount.
For creature forms, omit unused ranges and resistances. Explicit ratings
must be positive. Speed and reach can be zero.

A class ability that reads the granting class can fail on a race without
that class. Use a racial ability for a creature's own power.

A direct spell grant such as `grants: [spells.light]` adds an entry under
Spellcasting. It supplies no daily limit. Use `innate.atWill(...)` for an
at-will spell-like ability. For class abilities, see the
[limit on fixed progressions](adjustments.md#write-a-racial-or-class-ability).

Use `itemSpell(spell)` for spells with a daily
tracker on equipment. Weapon initialization precedes equipment status and
companion advancement, so those conditional grants cannot add weapons.

## Share effects across records

This feat and adjustment grant +1 resistance on Fortitude saves, rising to
+2 at level 8. Only the higher resistance bonus applies. The compiler waits
for the hero's level before testing the condition and supplies each record's
own enable checks.

```ts
import { add, adjustment, atLeast, catalog, characterLevel, checks, feat, resistance, when } from "type20/pf1";

const effects = [
  add(checks.fortitude, resistance(1)),
  when(atLeast(characterLevel, 8), add(checks.fortitude, resistance(2))),
];

const training = feat({
  id: "fTraining", name: "Training", requirements: [], effects,
});
export default [
  catalog({ name: "Training", records: [training] }),
  adjustment({ id: "pWard", name: "Ward", effects }),
];
```

## Catalog programs

Import `program` from `type20/core` for infrastructure such as custom
editors and shared procedures. With `p.on` the author chooses the stage.
The compiler cannot infer when a program's inputs are ready. An adjustment's
`programs` inherit its activation and input checks. Programs attached directly
to a feat or race run as written. Use ordinary `effects` for game mechanics.

| Building block | How to use it |
| --- | --- |
| Expressions | Combine `sum`, `multiply`, `divide`, `select` and comparisons. Use `format` and `signed` for text. |
| Effects | Compose `set`, `increase`, `modify`, `when`, `cases` and `forEachPick`. Schedule them with `on`. |
| State | Bind `state.index` to a counter and `state.choice(i)` or `state.skill(i)` to menus. Use `state.notes` for saved text read and written by scripts. Recompute `state.value()` and `state.text()` during evaluation. |
| Forms | Supply an `editor` with rows of controls. Use `repeat` for one-based slots, anchor a row to an earlier control and reuse a predicate in `visibility`. |
| Validation | Each `requireThat` is mandatory. Any passing test satisfies one `prerequisite` or `validate`. Use `required` with exemptions for dependent picks and `distinct` for pairwise checks. |
| Procedures | Use `procedure` for a shared calculation and include its `definition` in the catalog. Use `callable` for a procedure already supplied by Hero Lab. |

```ts
import { program as p } from "type20/core";

const price = p.procedure("priceUnits", { units: "number", cost: "number" },
  ({ units, cost }) => [p.set(cost, p.multiply(units, 250))]);

const pricing = p.on("level", [
  price.invoke({ units: p.state.index }),
  p.set(p.state.cost, price.parameters.cost),
]);
```

Hero Lab shares parameters by variable name. The compiler declares them
in the procedure and caller, reuses declarations on repeated calls and
keeps locals private across [nested calls](simulator.md#nested-procedure-calls).
Assign inputs on each call and write outputs on every return path. Choose
fields and components supported by the target record in Hero Lab.

Copy procedure and parameter names exactly, including capitalization.
[Classic rejects a different procedure name and silently keeps differently
named variables separate](simulator-calibration.md#weapon-timing-and-procedure-spelling).
Type20 checks the spelling against declarations in the same output.
It checks DSL calls against the procedure signature. When one side is
a raw data file, the compiler uses its variable declarations. When both
sides are raw, it checks only the procedure ID because neither script
identifies its parameters. Check the shared names yourself in that case.
A private local or another procedure's output that would be shared
with an omitted parameter needs a different name.
If two procedures use names such as `amount` and `Amount`, call them
from separate scripts or rename one parameter. Type20 reserves a
single spelling per script. A spelling error lists the procedures that
declared either spelling before compilation stopped. Fix the spelling
before checking for missing arguments or shared outputs.
Parameter names start with a letter and may contain letters, digits and
underscores, up to [20 characters](simulator.md#procedure-parameter-length).
Avoid the compiler's `t20p`, `t20q` and `t20v` prefixes in parameter names.
Scripts that call procedures use `t20v` followed by a number for
temporary values and loop flags so an omitted output cannot overwrite them.
Type20 derives short private names from the IDs of procedures that call
others. If two IDs on a call produce the same short prefix, the build
names both procedures so you can rename one.

Use distinct parameter names for an outer procedure and the procedures
it calls. Hero Lab shares matching variables even if a call omits the
argument. Pass the outer value explicitly under the inner parameter's
name. Two procedures called by the same outer procedure can share an
input name such as `amount` if its type matches and every call supplies
a value. Direct calls use one variable, so copy any result you need
before the next call. Repeated calls to the same procedure can reuse
its parameters.

An intermediate procedure can also declare a variable for its own call.
For example, a script calls `First` and `Mid`, and `Mid` calls `Deep`.
If `First` and `Deep` both use `amount`, both callers must supply it
on every call, use the same type and never access it via `parameters`.
Give outputs distinct names or use separate scripts. The compiler checks
the whole script, so copying an output earlier or changing the call order
does not lift this restriction. If both callers use only `Deep` for that
variable, they can reuse its result. These checks also apply to buttons,
labels and editor positioning.

Direct and indirect recursion are refused. The compiler checks call
cycles across catalogs in one output file. It cannot inspect procedures
defined only in other installed files.

Two [Hero Lab procedure rules](simulator.md#shared-button-and-label-procedures)
also apply to calls from buttons and labels.

- Put `p.allowEdits` before writing saved fields such as `p.state.notes`
  or `p.state.index` in an evaluation or procedure. A button trigger can
  edit directly. Each procedure needs its own permission, even when a
  button calls it. Reading a saved field needs no permission.
- `p.declare(count)` allocates a local whose value can survive another
  call in the same evaluation. Use `p.set(count, 0)` before accumulating
  or `p.set(label, "")` before appending. Each path to the first read
  must assign the local. A loop can run zero times. Use a parameter for
  values you intend to pass between calls.

Type20 can turn identical evaluations on different records into one
procedure. If an evaluation reads a local before assigning it on every
path, Type20 keeps it inline on each record. Initialize accumulators
before the loop to allow sharing. Adding another record with the same
evaluation must never make a valid rule fail to build.

The [program tests](../test/program.test.ts) include a two-choice item with linear pricing, a form with a dependent picker and a procedure called twice with different inputs.

## Reference catalogs

### River Patrol

| Declaration | What the compiler handles |
| --- | --- |
| `wondrousItem`, `animalTrick` | Gear slots, equipped bonuses including `channelDice("positive", 2)`, and feat requirements |
| `animalCompanion`, `feat` | Level tables, conditional grants, master requirements and skill notes via `effects: [situational(...)]` |
| `inheritedTemplate` | Damage reduction thresholds, saves, familiar and master updates, prerequisite exceptions |
| `thrownAttack`, `casterLevelManeuvers` | A spell-granted attack, attribute and weapon menus, maneuver adjustments and selected weapon damage |
| `conferredChecks` | Signed modifiers, concentration checks, situational notes and spell resistance checks after class initialization |
| `equipmentOccupancy`, `ragePower`, `barbarianStance` | Stale equipment tags, level progression, duration and mutually exclusive activations |

Use the same names in catalog attacks and ordinary effects. For example,
`thrownAttack` takes `damageType: "bludgeoning"` and `casterLevelManeuvers`
takes `maneuvers: ["grapple", "bullRush", "trip", "disarm"]`.

Use `byLevel` with human-readable levels. For example, the marsh hound’s level 7 values compile to array index 6. Fey-Touched grants [low-light vision once](fey-touched-verification.md).

Use save targets in template defenses, for example
`saves: [{ target: checks.will, amount: 2 }]`. Use `checks.saves` for all three saves.

#### Scale a rage power or stance

In Hero Lab Classic 8.9h with Pathfinder 14.19 the editor lists
`cBbnGuStUn` under both `BbnRaPowUn` and `BbnRaPoSta`, with no duration
tag. On a disposable level 6 Unchained barbarian with all scores at 10,
rage lowered AC from 10 to 8. A timed melee power left AC at 8. A
Type20 stance raised it to 10. Adding native Accurate Stance flagged
both stances with “Only one Stance rage power may be active at a time!”
The ordinary power had no warning. Raising Constitution to 16 changed
its duration from one round to three.

Core Guarded Stance is an ordinary rage power. Multiple powers can be
active together. Supply `classes.barbarian` or `classes.unchainedBarbarian`
and a duration in rounds. Wrap `add(dodgeBonus, amount)` in `against` for a note
that leaves the displayed Armor Class unchanged.

```ts
import { maximum, abilityModifier, add, against, classes, dodgeBonus, ragePower, scaling, barbarianStance } from "type20/pf1";

ragePower({
  id: "cGuard", name: "Guarded Stance", class: classes.barbarian,
  toggle: "Active",
  duration: maximum(abilityModifier("CON"), 1),
  bonus: against("melee attacks", add(dodgeBonus, scaling({ base: 1, everyLevels: 6 }))),
  display: ["Gain a ", " dodge bonus to AC against melee attacks."],
})

barbarianStance({
  id: "cGuardUn", name: "Guarded Stance (Unchained)", toggle: "Active",
  bonus: add(dodgeBonus, scaling({ base: 1, everyLevels: 4 })),
  display: ["Gain a ", " dodge bonus to AC while raging."],
})
```

Only the second counts against the one active stance allowed by
Pathfinder Unchained, including Hero Lab's own stances. It lasts until
rage ends. Neither a class nor a duration can be supplied for it.

The first power's duration is the Constitution modifier in rounds, with a minimum of one.
A rage power bonus takes a fixed amount or `scaling` for a base plus 1 every N
class levels. Its duration can also use a formula such as
`floorDivide(sourceClassLevel, 2)`. Both use the effective class level.
The bonus starts at +1 and increases by one every six levels. Hero Lab
cannot tell whether an incoming attack is melee. `against` displays the dodge
bonus as a note while the power is active and the barbarian is raging.
Use `bonus: add(dodgeBonus, 2)` for
a stance that raises AC against all attacks.

#### Confer a bonus or penalty on checks

Use a fixed, nonzero integer and one list of targets. Plain numbers add
directly. Wrap the amount in `luck` or `morale` for typed modifiers.
A negative amount gives a penalty. This adjustment grants a morale bonus
on Fortitude saves and shows a note for Strength checks.

```ts
import { catalog, checks, conferredChecks, morale } from "type20/pf1";

export default catalog({
  name: "Endurance",
  records: [
    conferredChecks({
      id: "pEndure", name: "Endurance", duration: "1 min.",
      bonus: morale(2),
      targets: [checks.fortitude, checks.ability("STR")],
    }),
  ],
});
```

| Target | Effect while enabled |
| --- | --- |
| `checks.attack`, `checks.skills`, `checks.knowledge`, `checks.initiative` | Modify attacks, all skills, Knowledge skills or initiative. |
| `checks.anyD20` | Modify attacks, saves, skills and initiative. Handle other d20 checks manually. |
| `checks.saves` or `checks.fortitude`, `checks.reflex`, `checks.will` | Modify all saves or individual saves. |
| `checks.concentration`, `checks.overcomeSpellResistance` | Modify concentration or checks to overcome spell resistance. Other caster level checks remain manual. |
| `checks.abilities` | Show a situational note on all six abilities. |
| `checks.ability("STR")` | Show the note on one ability. Choose `STR`, `DEX`, `CON`, `INT`, `WIS` or `CHA`. |

Ability notes leave the scores unchanged. Apply the modifier when rolling
the indicated ability check. Repeated targets produce one effect per check.

[Foretell](../rules/foretell.ts) adds **Foretell: Ally** and **Foretell: Foe**
under **Adjust → Conferred Ability Adjustments**. Enable the appropriate
effect on each recipient in the 30-foot aura. The wizard tracks rounds
separately. The ally bonus is luck and the foe penalty is untyped.

[River Patrol](../examples/river-patrol.ts) demonstrates two luck effects
that also modify concentration. Fair Tide uses `luck(2)` and Foul Tide uses
`luck(-2)`. The sign and type determine the ability note.

### Bellwater

The [deities](../examples/bellwater/deities.ts) share a source but have
different domains, alignments and favored weapons. Enable **Bellwater** in
Hero Lab to use the catalog.

The [bellskates](../examples/bellwater/bellskates.ts) share a subtype that
grants flight, natural attacks and spells. The `skate` helper builds each
NPC with `monster` and rounds its average d10 hit points down at build time.
The subtype’s `perHitDie` block scales abilities in Hero Lab.

The Keel, Hush and Squall variants share the `deepwater` options. They improve
damage reduction, add ranks in Fly and reduce the number of bonus languages
by one with `bonusLanguageCountAdjustment: -1`.

Monsters and companions accept all nine Pathfinder sizes, from `"fine"`
to `"colossal"`, or a matching native tag such as `{ id: "Small11" }`.
A deity accepts all nine alignment abbreviations (`LG`, `NG`, `CG`, `LN`,
`N`, `CN`, `LE`, `NE`, `CE`) or a matching native ID such as
`{ id: "LawEvil" }`. Unknown IDs fail the build.

### Custom magic items

The [bonus item pattern](../src/pf1/bonus-items/index.ts) uses the public
`type20/pf1` and `type20/core` APIs. Use the same primitives to build a different type of item.
For example, these selections drive the editor and validation for a skill amulet.

```ts
import { program as p } from "type20/core";
import { purchaseEditor, purchaseSlot, selectionList, uniqueSelections } from "type20/pf1";

const skills = selectionList({ target: "skill", count: 2, initialPick: "skSwim" });
const editor = purchaseEditor({
  id: "Tutor", title: "Choose skills", template: "Tutor", panel: "Tutor's amulet",
  defaultSlot: "neck", excludedSlots: [],
}, skills, { choices: [1, 2, 3] });
const checks = [p.required(purchaseSlot, "Choose a slot"), ...uniqueSelections(skills)];
```

`selectionList` binds one to three ability, skill or custom pickers. A shared
`filter` applies to all pickers. By default each picker requires all earlier
choices. Hero Lab can retain hidden choices, so use each field's `selected`
expression to guard reads. Pass `sequential: false` for independent pickers.
`bonusItems` ignores hidden choices for names, bonuses, price, caster level
and validation. Only unlocked rank choices participate in duplicate checks.

`uniqueSelections` checks each pair. The compiler
numbers selection checks in declaration order, skipping indexes reserved by
`p.validate()`. Pass exceptions directly after the message in
`p.required(field, message, disabled, locked)`.

Pass the editor and programs to `customMagicItem` for the standard magic item
tags and purchase entity. Include `bindItemSlot()` to apply the fourth saved choice
as an equipment slot. `p.present(occupies("neck"))` checks that slot. Use
`whileEquipped` to gate effects such as `grantSkillRanks(skill.chosen, amount)`.
Among items using `grantSkillRanks`, the highest grant wins in either
order. Some native Hero Lab items add ranks to `skItem`.
If their scripts run later, they can raise the total above the highest grant.
The [amulet test](../test/custom-items.test.ts) shows the complete composition.

For other record types, use `Identity`, `CatalogRecord` and `tag()` with `catalog()`.
Within one catalog, wrap each reusable procedure definition in
`sharedProcedure(procedure.definition)`. The compiler emits one definition per
ID and rejects different script bodies or contexts for a shared ID. Ordinary
procedures still require distinct IDs.

### Outfitter

Import `bonusItems` and `squarePrice` from `type20/bonus-items`. The pattern
uses item primitives from `type20/pf1` and `program` from `type20/core`.

`bonusItems` groups editors that share slot names, weights, ring handling and warning text. Each editor specifies its target, bonus choices or range, pricing, caster level, naming and preferred slots. Using the same check procedure ID with the same slot policy shares the procedure. Conflicting policies fail the build.

Ability and skill presets cannot apply resistance or dodge directly. Resistance
belongs to saving throws and dodge to Armor Class. Use an explicit `apply`
callback when an editor's choices control a bonus to one of those targets.

The bonus-item preset supports one to three targets. It reserves the fourth saved choice for the item slot. The example specifies the bonus kind, pricing formula, naming groups and an optional rank policy that grants one skill selection per two points of Intelligence enhancement. The editor, required selections, rank grants and item name share the same thresholds. Reducing an Intelligence bonus from +6 to +2 leaves only the first skill eligible, even when Hero Lab retains all three selections. The preset accepts a custom target, effect, price formula and layout. The form ID determines its template, layout, panel and companion entity.

Use ability abbreviations such as `"DEX"` for the initial ability, `"INT"`
for the rank policy and `STR` through `CHA` for adjective keys. Purchase
forms use slot names such as `"headband"` and can exclude `"armor"` and
`"rune"`. Procedure names and form IDs stay explicit.

For each eligible skill, Outfitter keeps the higher of the existing item
grant and the wearer's Hit Dice. On a 10 HD hero, it raises a grant of 3
to 10 and leaves a grant of 13 alone.

## Verify catalog round trips

Run `bun run verify:catalogs` to build all catalog examples in a temporary
directory. The [verifier](../tools/verify-herolab.ts) imports each document,
type-checks the generated TypeScript, rebuilds the XML and compares the
elements, attributes, scripts and child order. It also checks the companion
file for Outfitter. No installed game data is needed.

This checks the import and export cycle. Use the [simulator](simulator.md)
for character effects and Hero Lab for the purchase controls.

### Custom grant tags

A grant that assigns a new `Custom` tag also needs a declaration. On
December 28, Classic rejected a standalone feat that assigned a new
tag to Scent with “Undefined tag ... referenced in auto tag”. The same
grant on an adjustment loaded. Type20 declares each such tag once on
the owner and preserves explicit declarations. Property grants use a
separate equipment marker, which Classic accepted without a display name.

After the fix the standalone feat loaded and showed Scent once. On a
level 1 fighter, the adjustment reading its switch showed “Switch off”
at +0 Will. Activating the feat removed that label and raised Will to +2.

### Equipment trials in Classic

On December 28, before the equipment fix, a property on a dagger gave
+1 Will even in inventory. Its fire resistance 7 followed the equipped
state. The armor control gave +1 Reflex and cold resistance 8 only while
worn. At Charisma 10 the unworn daily trackers showed 0/3 for a constant
three and 0/0 for three plus the Charisma modifier. Both showed 0/3
while equipped. A belt with a switch appeared in In-Play alone.

After the fix a fixed item, a calculated item and a custom item with
a caption in its purchase editor all showed 0/3 in inventory at Charisma
10. The worn belt appeared on the Special tab. Its In-Play switch raised
Fortitude from +0 to +2. The dashboard Specials column remained blank.
The test dagger gave +0 Will in inventory, +1 while wielded and +0
after removal. Fire resistance 7 appeared only while wielding it.
The test weapon still had the minimum +1 enhancement warning.
