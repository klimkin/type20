# Authoring adjustments

Use `adjustment` for effects that follow the current character, selection and controls.
Use [`spellAdjustment`](dsl.md) for Harrowing-style draws, rows and spendable pools.

Ordinary adjustments default to no placement tag. Use `placement: "spell"`
or `"conferred"` to select a list. Rows and pools default to `"spell"`
and also accept `"conferred"`. To group an ordinary adjustment, use a
value such as `category: categories.equipment`. The other choices are
`classes`, `skills`, `feats`, `race` and `spell` on `categories`.

Use printable ASCII for names, titles and situational notes that become
script literals. Put accented prose in the ordinary adjustment's `help`
field. Give `situational` a nonempty label.

An adjustment ID can have up to 17 characters, including when a profile
or a filtered menu uses it as a tag. On December 28, 2026, selecting a
profile on `pRvProf9123` raised Reflex from +0 to +1 in Hero Lab. On
`pRvMenu9123456789`, the melee menu offered Melee Touch Attack and
Unarmed Strike. Selecting Unarmed Strike raised its attack from +0 to
+1 and its damage from 1d3 to 1d3+1.

## Try the examples

Run these from the repository root. Both commands write standalone data files.
The default build and install commands only process the rules directory.

```sh
bun src/cli.ts examples/adjustments.ts output/Type20-Adjustments.user
bun src/cli.ts rules/beast-shape.ts
```

[Adjustments](../examples/adjustments.ts) and [Beast Shape](../rules/beast-shape.ts)
use independent IDs and illustrate mechanics from
[ShadowChemosh's Community Pack](https://github.com/shadowchemosh/HL-Pack-Pathfinder/tree/3fa54ed44906e08fd0559cedc85a0ef0e6ccf26e).
They do not require a Community Pack installation. They cover selected mechanics and
make no claim of equivalence with the original adjustments.

## Change the native Flanking bonus

[Flanking Bonus](../examples/flanking.ts) adapts ShadowChemosh's
[Community Pack adjustment `pS2FlankBo`](https://github.com/shadowchemosh/HL-Pack-Pathfinder/blob/3fa54ed44906e08fd0559cedc85a0ef0e6ccf26e/COM_BasicPack_ShadowChemosh%20-%20Adjustments%20Conferred.user#L9-L22).
Build it with `bun src/cli.ts examples/flanking.ts`. The standalone file is
`output/Type20-Combat-Flanking-Bonus-DSL.user`. It has its own ID, `pT20Flank`,
so enabling both versions on one character would apply the modifier twice.

In **Adjust → Conferred Ability Adjustments**, add **Combat: Flanking Bonus**.
Set the counter to +2 and enter a source such as *Outflank*. The player decides
when the benefit applies. On the **Condition** tab, Flanking now shows +4 melee
and includes the source in its tooltip. Attacks change only while Flanking is
checked. Disabling the adjustment restores the usual +2.

`add(flankingBonus, amount)` changes the modifier on Hero Lab's condition.
`appendDescription(label, flankingBonus)` adds the note to that same
condition. You can also target a selected weapon or omit the target to add a
note to the adjustment itself.

## Select and modify an object

```ts
import { add, adjustment, choose, counter, enhancement, hero, shields, where } from "type20/pf1";

const shield = choose(where(hero.armor, shields));
const amount = counter({ min: 1, max: 5 });

export default adjustment({
  id: "pT20Ward", name: "Shield enhancement",
  inputs: [shield, amount],
  effects: [add(shield, enhancement(amount))],
});
```

Reuse the same input object in the declaration and effect. Two separate calls to
`choose` make two independent controls. TypeScript checks that weapons, armor, skills
and class abilities are used with appropriate operations. Hero Lab supplies the picks
and values each evaluation. Disabling the parent or leaving a required selection
empty skips the generated actions.

A menu is required when the rule reads the selected pick or definition,
even if only an activation or a daily use count reads it. Declaring a
menu alone keeps its saved slot without blocking effects.
On December 28, 2026, an adjustment with an unused skill menu gave
Reflex +0 until Acrobatics was selected, then +5. With the corrected
guards, a new unsaved hero got +5 with No Selection. Its single feat
and ability grants gave Will +2 and Fortitude +3.

An adjustment supports two selection menus, one counter and two text controls
(Source, then Duration). A profile catalog takes over the selection menu.
TypeScript checks literal input lists. Use `as const` when storing a list
such as `const menus = [weapon, skill] as const` in a variable. This keeps
the length available to the type checker. Feats accept up to two `choose`
menus. The compiler also checks dynamically assembled adjustments and
rejects undeclared inputs, duplicate controls and invalid bounds.

| Intent | Expression |
| --- | --- |
| Calculate a value | `maximum(1, floorDivide(amount, 2))` |
| Adjust one stat | `add(weaponBonus(weapon), amount)` |
| Adjust the DC of one ability | `add(abilityDC(ability), amount)` |
| Adjust the DC of channel energy, which its class abilities share | `adjustChannelDC(amount)` |
| Give a weapon Keen, with Hero Lab doubling its range | `keen(weapon)` |
| Bound a single field | `capAt(skillBonus(skill), 5)` |
| Replace an existing property | `damageType(weapon, "slashing", "replace")` |
| Keep the existing types | `damageType(weapon, "piercing", "add")` |
| Check both conditions | `all(above(amount, 0), matches(shield, shields))` |
| Compute the title | `title(join(nameOf(weapon), " ", signed(amount)))` |
| Describe a situational bonus | `against("traps", add(checks.reflex, circumstance(2)))` |
| Add a free-text sheet note | `situational(skill, "On ice")` |

Some helpers return a list of effects. Use it directly, as in
`effects: damageType(weapon, "slashing", "replace")`, or spread it into a
larger list, as in `effects: [...ignoreArmorSpeed(shield), add(shield, enhancement(amount))]`.
The replacement already sequences removal of the old types before adding the new one.
The compiler chooses timings for each property and keeps the surrounding conditions
in every affected evaluation. Use [explicit sequences](semantics.md#explicit-order)
when a mechanic depends on the result of another effect.

## Installed definitions

Use [`chooseRace`](native-race.md#browse-installed-races) for a read-only menu
of Pathfinder race definitions. It works without putting the creature on the
hero. Use `chooseDefinition` for other components. Both occupy a selection
slot on the adjustment and can share the other slot with a pick menu.

Use [`raceActor`](native-race.md#read-an-evaluated-creature) when a second
character in the portfolio is acceptable and you need its actual weapon
counts, base dice, racial abilities or movement speeds.

Use [native PolyForm](poly-form.md) for a polymorph with its own wrench and
a race evaluated inside the adjustment. Use the form's natural attacks to
exclude abilities that Pathfinder disables for this tier.

## Natural attacks

Use `hero.naturalAttacks` to read the current character's natural weapons.
The [Native Race Probe](native-race.md) shows the results for two stock
creatures and a character using Beast Shape.

```ts
import { appendDescription, forEach, hero } from "type20/pf1";

forEach(hero.naturalAttacks, attack => [
  appendDescription(attack.summary),
])
```

To work with one kind, use the same names as the attack entries in
`creatureForm`. For example, this effect describes paired claws.

```ts
import { appendDescription, equal, forEach, hero, join, when } from "type20/pf1";

forEach(hero.naturalAttacks.ofKind("claws"), claw => [
  when(equal(claw.count, 2),
    appendDescription(join("Paired claws, ", claw.damageDice, " each"))),
])
```

| Property | Meaning |
| --- | --- |
| `name` | Weapon name, such as `Claw` |
| `count` | Numeric expression for the number of attacks represented by this weapon, defaulting to one |
| `damageDice` | Base damage label, such as `2d4`, before bonuses |
| `summary` | Display label, such as `Claw x2 (2d4)` |
| `weapon` | Weapon reference for effects such as `enhancement` |

Each iteration covers one weapon. Several weapons can share a kind, including
multiple pairs of claws. A creature with no matching weapon skips the loop.

## Apply a rule to several objects

```ts
import { above, add, counter, forEach, hero, knowledge, skillBonus, when, where } from "type20/pf1";

const amount = counter();
when(above(amount, 0),
  forEach(where(hero.skills, knowledge), skill => [
    add(skillBonus(skill), amount),
  ]),
)
```

The callback describes one loop body at build time. Hero Lab iterates over
the matching skills at evaluation time. A member cannot escape its loop.
Nested collection loops are currently unsupported.

## Reference installed records

Import references by kind from `type20/pf1`. Use [skills](../src/pf1/components.ts)
such as `skills.bluff` and [other Pathfinder references](../src/pf1/references.ts)
such as `feats.powerAttack`, `abilities.scent`, `weapons.longspear` and
`spells.light`. For an unlisted skill use `record(components.skills, id)`.
For another component, `component("skill", "BaseSkill")` pairs its Type20
pick type with a Hero Lab query ID. Check new IDs in the [Editor](editor-inventory.md).
TypeScript checks declared kinds. The installed game determines whether IDs
exist and whether a given record belongs to the declared component.

```ts
import { chooseDefinition, components, definitionIs, pickOf, skillBonus, skills } from "type20/pf1";

const skill = chooseDefinition(components.skills);
const selected = definitionIs(skill, skills.perception);
const bonus = skillBonus(pickOf(skills.perception));
```

Declare the menu in `inputs`. Use `nameOf(skills.perception)` to inspect the
definition, `hasRecord(skills.perception)` to check for a live pick, and
`pickOf` to address that pick. Guard optional picks with `when`.

Use `{ raceGroup: raceGroups.troll, message: "Must be a Troll." }` in
`requirements`. Race groups are tags. In a December 28, 2026 trial,
Classic rejected `hasRecord(raceGroups.troll)` at compile time because
there was no thing named `Troll`.

List each benefit once. In a December 28, 2026 trial on a new hero,
Classic showed Power Attack and Scent once each despite duplicate grants.
With two copies of a custom feat and a racial ability it applied both
twice, giving +4 Will and +6 Fortitude instead of +2 and +3.
Type20 rejects identical grants on one owner. Distinct parameters,
activation instances and grants from separate owners remain independent.

In adjustments, profiles and creature forms, pass existing records directly. You can grant abilities, class abilities, feats, languages,
trackers and weapons. For example, use `grants: [abilities.scent]` or
`grants: [weapons.longspear]`. To improve Fly, use
`add(skillBonus(pickOf(skills.fly)), 2)`. A skill cannot be granted. Typed feat grants skip purchase prerequisites, including on equipment.

The weapon kind lets the compiler [schedule the grant before weapon initialization](property-testing.md#live-calibration).
A plain ID such as `"xExternal"` has no kind to check or use for timing.
Equipment, item properties and companion advancement cannot conditionally
grant a weapon. Hero Lab initializes weapons before those conditions are ready.

Use `add(skillBonus(pickOf(skills.bluff)), 2)` for a single skill and
`add(checks.knowledge, 2)` for all Knowledge skills. Use the `knowledge`
filter in `where(hero.skills, knowledge)` to select individual skills.

For additive changes to fixed skills and ability DCs, the compiler uses Hero Lab's
`#skillbonus` and `#dc` macros. They use `childfound`, so a missing pick
doesn't trigger a lookup error. Keep `when(hasRecord(...), ...)` when the
whole effect depends on the pick. Choices and loop members use their
selected fields directly.

## Grant an ability or a resource

```ts
import { activation, add, adjustment, checks, counter, resource } from "type20/pf1";

const amount = counter({ min: 1, max: 4 });

const focus = adjustment({
  id: "pFocus", name: "Focus", placement: "conferred",
  grants: [
    activation({
      id: "aFocus", name: "Focus", amount,
      effects: [add(checks.initiative, amount)],
    }),
    resource({ id: "tFocus", name: "Focus uses", daily: 3 }),
  ],
});
```

A grant is available while its parent is enabled. An activation has its own
In-Play checkbox and optional counter. Its effects can also reference inputs
declared on the parent. Declare a counter in just one place. The native daily
tracker is manual. Checking the ability does not spend a use automatically.

Use `ability({ id, name, effects })` for a passive effect. Declare a reusable
`prerequisite(message, predicate)` in the `requirements` array of an
adjustment, ability, activation or resource. These are Hero Lab validation
messages. Use `when` to condition effects. Validation can use hero predicates
including `all` and `any`, independently of adjustment controls.

Feats, gear and animal companions also accept these checks in `requirements`.
[Requirements](../src/pf1/requirements.ts) name Hero Lab's own checks. Hero Lab
evaluates them and marks a failed prerequisite.

```ts
import { any, atLeast, characterLevel, feat, hasFeat, prerequisite, skillRanks, skills } from "type20/pf1";

feat({
  id: "fKeenAim", name: "Keen Aim",
  requirements: [
    prerequisite("Perception 1 rank required.", atLeast(skillRanks(skills.perception), 1)),
    prerequisite("Point-Blank Shot or 5th level required.",
      any(hasFeat("fPointBlnk"), atLeast(characterLevel, 5))),
  ],
})
```

| Requirement | Expression |
| --- | --- |
| Feat, class ability, race or creature type | `hasFeat(id)`, `hasAbility(id)`, `hasRace(id)`, `hasType(id)` |
| Ranks in a skill | `atLeast(skillRanks(skills.perception), 1)` |
| Character level or levels in a class | `atLeast(characterLevel, 5)`, `atLeast(classLevels("Magus"), 4)` |
| Base attack bonus or ability score | `atLeast(baseAttack, 6)`, `atLeast(abilityScore("DEX"), 13)` |

`skillRanks` requires a skill definition such as `skills.fly`. A string
ID alone gives the compiler no way to check that it names a skill.

In a live Hero Lab Classic trial on 2026-12-27, an unsaved level 1 fighter
started at Will +0 with base attack +1. A feat adding both `baseAttack`
and `skillRanks(skills.stealth)` to Will raised it to +1. Spending one
rank on Stealth raised Will to +2.

The four `has…` predicates also accept matching record references such as
`hasFeat(feats.powerAttack)` and `hasType(creatureTypes.animal)`. Direct
builds reject missing references, references of the wrong kind and grants
such as `senses.darkvision(60)`. A grant carries a rating that a record
lookup cannot test.

Hero Lab resolves `hasAbility` late enough for prerequisites and titles,
after it calculates bonuses. If a bonus only requires a live record, use
`hasRecord(abilities.scent)`. Presence alone does not establish eligibility.

Class IDs are Hero Lab's class tags, such as `Magus`.

[Scout and Watch](../examples/shared-abilities.ts) share a prerequisite,
activation and daily tracker. Within one compiled file, matching child
definitions are emitted once. Conflicting definitions or different compiled
parent bindings for the same ID are errors. Each enabled parent gets its
own picks. In Classic, activating Focus added +2 initiative and spending
one use changed just one tracker to 1/3. Scout also added +1 Perception.
If separate files need the same record, define it in one and reference its
ID in the others. An activation using parent fields requires a compatible parent.

## Add a typed bonus

Pass a number to `add` for an additive change. Pass a typed modifier to let
Hero Lab combine bonuses of the same type. Two circumstance bonuses of
+3 and +2 give +5, even if one applies to all saves and the other to
Will. Two morale bonuses of those amounts give +3. Both types use
separate fields, so `bonusOf` excludes them.

| Builder | Supported checks | Modifiers |
| --- | --- | --- |
| Adjustments and ordinary record effects | Attack, initiative, individual or all saves, all skills, Knowledge skills and individual skills via `skillBonus` | Plain amounts and applicable typed bonuses |
| `conferredChecks` | Fixed `checks` targets including `anyD20`, plus concentration, overcoming spell resistance and ability checks | Fixed, nonzero integer, plain or wrapped in `luck` or `morale` |
| Spell tracker rows and pools | Fixed `checks` targets including `anyD20`, plus custom tracker targets | Positive luck or morale, `penalty(n)` with a positive magnitude, or tracker programs |
| `ragePower`, `barbarianStance` | Dodge to Armor Class, optionally limited to a situation | Fixed amounts or `scaling` |

`checks.anyD20` covers attacks, initiative, the three saves and skills.
It does not include concentration or ability checks. For an adjustment
that changes several checks, add each target separately.

Luck and morale accept either sign in ordinary effects. A calculated
value below zero applies a penalty, a positive value applies a bonus
and zero has no effect. Their literal constructors require a nonzero
integer. Other typed bonuses reject negative literals and contribute
nothing when a calculated value is negative. Use a plain negative
amount for an additive penalty.

```ts
import {
  abilityScore, add, adjustment, armorClassBonus, checks, deflection,
  dodgeBonus, enhancement, morale, naturalArmorBonus, sacred, speedBonus,
} from "type20/pf1";

const effects = [
  add(checks.saves, sacred(2)),
  add(armorClassBonus, deflection(1)),
  add(checks.attack, morale(2)),
  add(abilityScore("STR"), enhancement(2)),
  add(dodgeBonus, 1),
  add(naturalArmorBonus, 2),
  add(speedBonus, 10),
];
adjustment({ id: "pBlessing", name: "Blessing", effects })
```

`maneuverBonus("grapple")` and `maneuverDefense("grapple")` are the CMB and CMD of one
maneuver. `weaponProficiency(fighterGroup("crossbows"))` makes the hero proficient with
every matching weapon. Supply at least one filter to limit the grant.

Resistance applies only to saving throws. Armor, shield and deflection apply only to `armorClassBonus`.
Use `add(dodgeBonus, 2)` for dodge. It takes an amount without another bonus type.
Use `abilityScore("STR")` to read Strength in a calculation or change the score.
`checks.ability("STR")` gives a situational note for Strength checks in
`conferredChecks`. It leaves the score alone.

For class levels, supply the Pathfinder class tag, as in
`classLevels("Ranger")`. A class helper such as `classes.ranger` identifies
a different Hero Lab record. Type20 cannot verify arbitrary installed tag names.

## Calculate bonuses from other values

For calculations, [choose a value that Hero Lab has ready](semantics.md#targets-and-values).
Use [explicit order](semantics.md#explicit-order) when an effect reads a field
or tag changed by the same rule. See [limits](semantics.md#limits-and-ability-scores)
for the difference between bounding a contribution and bounding a field.

The compiler checks the inputs to each effect, including nested arithmetic,
labels and enclosing conditions. It waits for character and class levels and
base attack in PostLevel, ability scores and modifiers in PostAttr, and skill
ranks after external ranks are counted. Constant effects keep their usual timing.

For example, `add(checks.attack, abilityModifier("CHA"))` can wait for Charisma.
An effect that changes Strength using the final Charisma modifier would have to
run after scores are calculated and before the same calculation. Type20 rejects
that combination and identifies the record, input and conflicting stages.
An ordinary effect that reads a score or modifier sees the finalized value
even when the rule declares an enhancement later.

Natural armor can use an ability modifier because Hero Lab finishes ability
scores before it collects armor. Skill ranks become available too late for
natural armor, so Type20 rejects that combination.

The same timing checks apply to filters in `forEach(where(...))`.
For example, a rule might add Charisma to attacks with slashing weapons,
then make a weapon slashing. The bonus must wait for Charisma, but the
damage type must change earlier. Type20 rejects that order because the
filter would see the new type.

Hero Lab applies `add(weapon, enhancement(1))` before ordinary weapon
bonuses. To apply an enhancement after `multiply` or `set`, target the
weapon bonus in both steps.

```ts
import { add, choose, enhancement, hero, multiply, sequenceOf, weaponBonus } from "type20/pf1";

const weapon = choose(hero.weapons);
sequenceOf(
  multiply(weaponBonus(weapon), 2),
  add(weaponBonus(weapon), enhancement(1)),
)
```

See [separately stored bonuses](semantics.md#separately-stored-bonuses)
for the same restriction on group and typed bonuses.

These checks apply to DSL actions. Authors of explicit `program.on` blocks
still choose their own timing.

## Put effects on a feat or an item

`feat` and `wondrousItem` accept the same `effects` as an adjustment. A feat checks
that it is not disabled and an item that it is worn. Add `toggle` for effects that the
player switches on. Its text is the label of the In-Play checkbox. Use `toggle: true`
for the record's own name or supply a nonblank label. For passive effects,
omit `toggle`. A value of `false` is invalid.

```ts
import { add, checks, feat } from "type20/pf1";

feat({
  id: "fRush", name: "Rush", requirements: [], toggle: "Charging this round",
  effects: [add(checks.attack, 1)],
})
```

A feat accepts up to two `choose(...)` menus in `inputs`. Each menu selects
something on the current hero. Reuse the same choice in `effects` or a calculated `uses.count`.

```ts
import { add, choose, feat, hero, skillBonus } from "type20/pf1";

const skill = choose(hero.skills)
feat({
  id: "fPractice", name: "Practice",
  inputs: [skill],
  effects: [add(skillBonus(skill), 2)],
})
```

If a required menu is empty or the feat is disabled, Hero Lab skips all its
effects. Menu order determines where Hero Lab saves each choice, so keep
that order stable after publishing. Feats do not accept counters.
Wondrous items accept neither menus nor counters through `inputs`.

See the [independent weapon and skill feats](../examples/feat-menus.ts)
and the [two-menu trial](../diagnostics/feat-menus.ts).

## Write a weapon or armor property

`weaponProperty` passes the weapon that carries the property to `effects`. The same
effects work on a weapon picked with `choose` or visited with `forEach`.

```ts
import { extraDamage, weaponProperty } from "type20/pf1";

weaponProperty({
  id: "ipFrost", name: "Frost", price: { bonus: 1 },
  effects: weapon => [extraDamage(weapon, "+1d6 Cold")],
})
```

The compiler also covers properties that Hero Lab passes on to other weapons, such
as a bow's to its ammunition. Keep an effect on the hero separate from an effect on
the weapon, outside a shared `when`. A hero effect cannot depend on the
property weapon.

`title(nameOf(weapon))` names the property after its carrier.
`appendDescription(nameOf(weapon))` adds the finished name once under
**Additional Info** on the carrying weapon. Hero Lab's property tooltip
shows the static description. To show a value or condition specific
to each recipient weapon, use `annotate(weapon, label)` or
`appendDescription(label, weapon)` instead.

A weapon effect cannot use `forEach` because passing it
on already uses Hero Lab's pick loop. Independent loops over the hero's
skills or equipment are fine. `armorProperty` applies
its effects while the armor is worn. Both accept `toggle` and a price in enhancement
bonus or gold.

A property grants its extras to the character while at least one item carrying
it is equipped. Taking off the last item removes the grants. A toggle controls
the property's effects separately.

To give every weapon +1 per four character levels, use the following effect.

```ts
import { add, characterLevel, floorDivide, forEach, hero, weaponBonus } from "type20/pf1";

forEach(hero.weapons, weapon => [
  add(weaponBonus(weapon), floorDivide(characterLevel, 4)),
])
```

Hero Lab applies this weapon bonus to both attacks and damage. Use
`add(checks.attack, amount)` for an attack-only bonus.

## Write a racial or class ability

```ts
import {
  add, classAbility, classes, floorDivide, pickOf,
  racialAbility, skillBonus, skills, sourceClassLevel,
} from "type20/pf1";

racialAbility({
  id: "raTideborn", name: "Tideborn", type: "extraordinary", kind: "skill",
  toggle: "Under water",
  effects: [add(skillBonus(pickOf(skills.stealth)), 4)],
})

classAbility({
  id: "cKeenEye", name: "Keen Eye", type: "extraordinary", optionFor: [classes.rogue],
  effects: [add(skillBonus(pickOf(skills.perception)), floorDivide(sourceClassLevel, 2))],
})
```

`type` is the extraordinary, supernatural or spell-like mark. `kind` picks the section
of the character sheet. `optionFor` lists the class or archetype records whose menu
offers the ability, such as rogue talents. Leave it out for an ability that a class or
archetype grants.

An ability can also carry numbers. Hero Lab works out the DC and keeps the uses tracker.

```ts
import { abilityModifier, add, checks, classAbility, floorDivide, plus, sourceClassLevel } from "type20/pf1";

const bonus = floorDivide(sourceClassLevel, 2);
classAbility({
  id: "cBattleCry", name: "Battle Cry", type: "supernatural", toggle: true,
  value: bonus, showValue: "signed", dc: "CHA",
  uses: { count: plus(3, abilityModifier("CHA")), per: "day" },
  effects: [add(checks.attack, bonus)],
})
```

`showValue` adds the value to the ability's name. Calculated values and uses
remain visible when the player switches the effect off.

`sourceClassLevel` is the effective level in the class that gave the ability. The
compiler checks that the ability is enabled and that the hero has reached its level.
Hero Lab skips prerequisites on granted records.
A racial ability or a selected class option can grant gear and spells directly.
For example, a rogue talent can use `optionFor: [classes.rogue]` and
`grants: [equipment.furs, spells.scare]`.

A fixed class ability has no `optionFor`. It accepts only typed languages,
such as `grants: [languages.auran]`.
Each enabled entry grants the language when the granting class reaches
that entry's level. If the class earns the same ability twice, Hero Lab
lists the language twice. For a single grant, use a one-time ability.

Other [tested grants](property-testing.md#fixed-class-abilities) initialize
before Hero Lab reports that an archetype removed the ability. Type20 also
rejects bare IDs here because their kind is unknown.

## Change forms

Each profile has a stable ID, a name, and effects or grants. The compiler produces
a menu of definitions, selects the form before conditional grants are evaluated,
and combines identical grants shared by several profiles. A profile cannot
repeat an unconditional grant or its own grant. Use the attack's `count`
for multiple claws. Each profile adjustment can be added
once per hero because its active choice is recorded on the hero. Use stable
IDs across releases to preserve choices when reordering the catalog.

```ts
import { add, adjustment, checks, senses } from "type20/pf1";

adjustment({
  id: "pStance", name: "Stance",
  profiles: [
    { id: "stQuick", name: "Quick", effects: [add(checks.initiative, 2)] },
    { id: "stSharp", name: "Sharp", effects: [add(checks.attack, 1)], grants: [senses.scent] },
  ],
})
```

### Custom creature profiles

Profile IDs must be distinct from grant markers and exclusive group names
in the same file. Hero Lab uses the same Custom tags for all three.
For example, polymorph attacks use the marker `t20Poly`.

Use [native PolyForm](poly-form.md) for spells such as Beast Shape that use
the installed race list and Pathfinder's own eligibility rules. For a fixed
menu of shapes with stats you specify yourself, import `creatureForm` from
`type20/custom-forms`. Each shape becomes an ordinary profile.

Build [Twilight forms](../examples/twilight-forms.ts) with
`bun src/cli.ts examples/twilight-forms.ts`. The spell offers four profiles
to Small or Medium heroes. Each has low-light vision. Choosing Crag cat
adds a bite, two claws, scent and a climb speed. Switching to Moon bull
replaces those benefits with a gore attack, trample and a faster land speed.

Hero Lab stores a negative `naturalArmor` as a separate penalty.
Change the value on the form to replace the penalty.
Use `add(naturalArmorBonus, 1)` to offset it by 1. A rule that sets,
multiplies, limits or reads the bonus alone would miss the penalty, so
Type20 rejects that combination.

The same module supplies `meldArmor()` to suppress ordinary armor and
shields, including their weight and speed reduction. Natural and Wild armor
keep their benefits. `polymorph()` includes that effect, hides the original
weapons, adjusts equipment size and adds +10 to Disguise. Pair it with
`polymorph: true` on each shape. Use native PolyForm for heroes starting
smaller than Small or larger than Medium.

## Verify a change

`bun test` checks compiler output. Run `bun run verify:sim` for simulated
effects, including [recorded stacking and menu cases](bonus-verification.md#stacking-and-menus).
`bun run verify` adds offline builds and compatibility checks.
`bun run test:all` includes both suites and static checks.
The simulator executes a subset of the generated scripts. It does not validate the
Classic UI, installed game data, macro implementation or saved portfolios.

For live verification, use a disposable Pathfinder character with the two example
files loaded. Add one example at a time and compare the same character before,
during and after activation.

| Example | Check in Hero Lab |
| --- | --- |
| Keen Weapon | Select a longsword and check for 17–20/×2, then disable it and check for 19–20/×2. |
| Weapon Damage Type, Slashing | Check the weapon's type before activation and after disabling. |
| Weapon Elemental Damage | Enter +1d6 Fire and check the selected weapon's damage line. |
| Channel Energy DC | Compare the In-Play DC of cleric Channel Positive Energy before and after a +3 adjustment. |
| Low-Light Vision | Toggle it on a human and check the senses line with all forms disabled. |
| Knowledge Skill Bonus | Compare a Knowledge skill with a non-Knowledge skill. |
| Rapid Shot Preview | `hasRecord(feats.rapidShot)` checks for the feat. `attackSeries(first, count, -5)` formats the attacks. The preview disappears while the feat is active. |
| Type20 Beast Shape I | Choose Cat, Leopard. Check bite and claws, then disable and confirm restoration. |
| Type20 Beast Shape II–IV | Compare Leopard's grab at II and rake at III. Check Ankheg at IV. |

## References that depend on the owner

On December 28, Classic 8.9h with Pathfinder 14.19 reported missing
`abilActive` and `abilAct2` fields on Fly when a hero enabled an
adjustment that checked `switchedOff(skills.fly)`. Use an ability,
class ability, feat or activatable item on the hero. Check that the
hero has the record before reading its switch.

A three-HD animal with an advancement grant on its subtype reported
a missing `anCompLev` field on the subtype. Only an animal companion
can own `innate.advancement`. For an unconditional creature benefit,
use `innate.ability`.
