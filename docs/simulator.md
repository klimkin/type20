# Testing character results

**Unknown information must remain unknown. Failed calculations must never silently become authoritative results.**

Use a field only when its inputs are resolved. A saved value in
`lastKnown` is historical evidence. Replaying a failed rule without its
writes can recover independent facts. It cannot establish that the
missing contribution was zero.

Omit unknown optional character facts. Builds need all six base
abilities. The simulator rejects invalid numeric facts such as a JSON
`null` ability, a nonfinite imported total or a nonnumeric capacity
override before applying any defaults.
This includes expenditure counters, equipment statistics, familiar
attributes and saved learning overrides. Supply zero explicitly for a
known zero or omit an optional counter that has never been used.

The [Pathfinder simulator](../src/simulator/index.ts) runs supported rules on
a supplied character. The public API and the [test adapter](../test/simulation/pathfinder.ts)
share an evaluator. Neither requires a Hero Lab install.

## Build a package once

Run this step in the authoring project. Supply a catalog revision and one or
more Type20 inputs. Each input keeps its own procedure namespace.

```ts
import { buildCatalog } from "type20/simulator/build";
import { add, adjustment, checks, luck } from "type20/pf1";

const gift = adjustment({
  id: "pGift", name: "Gift", effects: [add(checks.will, luck(2))],
});
await Bun.write("rules.json", JSON.stringify(buildCatalog("example-1", gift)));
```

The builder compiles rules and parses XML. Bundle the resulting JSON alongside
the application. Rebuild version 1 packages before use. Version 2 contains defaults, grant links, scheduled script
bodies, procedures and known tags. Only load trusted, locally built packages.
The runtime prepares selected scripts on first use and reuses them across
evaluations. It never evaluates JavaScript from a catalog.

## Evaluate offline

```ts
import { createSimulator, type RulePackage } from "type20/simulator";

// Pass the bundled rules.json text into this function.
function example(json: string) {
  const simulator = createSimulator(JSON.parse(json) as RulePackage);
  const request = {
    character: {
      scores: { aCON: 10, aDEX: 10, aWIS: 14 }, saves: { svFort: 0, svRef: 0, svWill: 3 },
      speed: 30, initiative: 0, concentration: 0,
    },
    entries: [{ id: "pGift", instance: "gift-1" }],
  };
  const result = simulator.evaluate(request);
  // Will is +7 from base +3, Wisdom +2 and the +2 luck bonus.
  console.log(result.totals.svWill, result.diagnostics);
}
```

For a play decision set `requireComplete: true` on the request. Supply
`equipment: { size: "medium", items: [] }` for an unequipped Medium hero.
Supply current `health` or explicitly set `healthUnrestricted: true` to
ignore health restrictions. Supplied health always takes precedence.
Incomplete play context blocks checks, spending, casting and rest.
Without a loadout, complete play withholds all totals, including
imports, because item rules can change any of them. With a supplied
loadout, unresolved equipment blocks physical totals.

The default allows scoped previews such as the Will example above.
Inspect `context.missing` before using a proposal. The context identifies
the equipment source (`request` before `character`) and whether health is
`supplied` or `unrestricted`. Both can be `unknown` or `unresolved`.
A native total calculated without a loadout carries
`equipmentOmitted: true`. The same context accompanies check, attack,
control, master strike, rest, spellcasting and activation results.
Callers who accept a preview take responsibility for omitted restrictions.

Keep definition IDs stable. Use distinct instance IDs for repeated copies.
Each run creates fresh picks. The result reports additive fields separately
from totals. Inspect each total's status before using its value. The sources
list records changes made by scripts and equipment, including timing,
instance, applied amount and the winner of a stacking conflict. Add the
numeric terms in `base` and the applied amounts in `sources` to check a
calculated total. Each attack row also exposes `attackTerms` and
`damageTerms` before critical multiplication. Attack and Damage are general
modifiers. Supply the pre-effect concentration value for a single caster.
Inspect `resolution.sharedRules` for the instance chosen for a redundant
item rule and `resolution.importAliases` for equivalent import sources.
Each maps an alias to the selected instance. Physical armor and charges
keep their own IDs. An attack row's `bonusSource`, when present, identifies
the local weapon pick used, preferring the instance over the definition.

Treat `fields` and `entries` as script data. Use `totals` for final values.
If a rule reads a skill or save total that is unresolved or differs
from the accepted import, the simulator withholds every title that
instance can write. This includes fixed text, skipped branches and
annotations on other entries. For example, an adjustment that displays
“Ready” and annotates a feat with Stealth loses both titles if the
Stealth total changes. A rule that copies an affected title inherits
the same uncertainty. Each affected entry gets a `livename` diagnostic
for each unreliable check. Other contributions remain in effect.

For an imported AC that already includes an active ward, supply
`imported: { ac: { value: 18, includes: ["ward-1"] } }`. Use instance IDs,
including `feature/forewarned` for Initiative if that bonus is present.
When that ward ends, the total becomes unresolved and retains 18 as
`lastKnown`. Supply the underlying facts before using a recalculated value.
For imported skills supply the linked ability on the skill or include
the progression table. Without either, the engine cannot infer the
dependency from an opaque skill ID. Missing definitions, cyclic grants
and unsupported conditional grants produce diagnostics. The affected
instance is blocked. The caller supplies manual
decisions about targets and situations.

An absent definition leaves its possible contributions unknown. Complete
play withholds all totals, including imports, and lists the missing
definition in the diagnostics. A scoped preview can still show results
from independent rules when an undated definition is absent. Those
totals list the missing instances in `omittedRules`. An unknown
permanent definition prevents even that preview. This includes a missing
class, an unlocked feature rule or a grant from a learned feat.
`advancement.missingPermanentDefinitions` lists absent classes, dated
rules, unlocked rule definitions and missing grants of accepted choices. When
`incompleteProgression` is true, the history describes only the steps
the engine could replay. Even a scoped request withholds lasting scores,
pool maxima, caster level and spell capacity. Resolve the missing rules
before reconciling saved spells. Check `advancement.missingDefinitions` for the wider set
of unavailable build rules. Complete play also blocks an unknown race,
option or feat, even when advancement rejected the choice for lack of a
slot. A duplicate or over-budget choice of a known rule remains a build
issue without marking that definition missing.

Choices at the same level use the scores and ranks available when
selection starts. A missing grant discovered during selection makes
the resulting scores and rank budget unresolved in either choice order.
If a missing class stops replay, purchases at that step and later stay
unresolved. The simulator leaves switches for later choices in the
saved build without applying them. The final check of a fighter exchange
uses the resulting scores, including any uncertainty discovered during selection.
If a missing grant prevents verification, the original feat stays in
place. An undated source can leave the exchange uncertain while
lasting scores remain available. For a permanent source the simulator
keeps the grant in `missingPermanentDefinitions`
from the level that exposed it, even if a later choice or exchange
disappears on replay. An unknown child could itself grant the old feat.
Check a replacement's own prerequisites before adding it. For retained
feats, the simulator checks access after applying the replacement's grants.

Saved spending keeps its recovery schedule when the requested levels
and selections could still unlock the pool after replay stopped.
`advancement.unresolvedFeatures` also includes options whose prerequisites
could not be checked, even if replay reached the final level. These
features cannot authorize spending. A pool can require a level in one
class and a feature granted by another. A missing class might grant a
feature that the chosen school does not. In this case the pool remains
unresolved and follows its saved recovery schedule. Set
`minimumClassLevel` alongside a pool's `class`
to specify a known minimum, such as Wizard 8 for Foretell. A pool
excluded by the new build keeps its spending for reconciliation.
An allowed rest with `newDay` resets eligible daily pools without
authorizing a new use. If supplied health cannot be reconciled or
complete play lacks required facts, the entire rest is blocked.

To propose a cost, include `resources: [{ id: "daily", maximum: 3, spent: 1 }]`
and `controls: [{ instance: "gift-1", pool: "daily", cost: 1 }]` in the
request. Call `simulator.resolve(request, "gift-1")` to get a proposed change
from one spent use to two. Recheck the current character revision before
applying it once. Repeating the call consumes nothing.

Run `bun run verify:browser` for the isolated package replay. The Windows
CI job runs it after `test:all`. See the
[live druid trial](simulator-calibration.md) for the spell combinations.

## Create and revise a character

Include a progression in the versioned rules package. Supply either a
character with base facts or a build with the final starting scores after
racial adjustments. A build records choices in level order. Supply later
Hit Die results yourself. Missing choices stay open.

```ts
import { createSimulator, type Build, type RulePackage } from "type20/simulator";
import { coreProgression } from "type20/simulator/core";

function createFighter(rules: RulePackage) {
  const engine = createSimulator({ ...rules, progression: coreProgression });
  const build: Build = {
    scores: { aSTR: 16, aDEX: 10, aCON: 14, aINT: 10, aWIS: 10, aCHA: 10 },
    speed: 30, favored: "Fighter", levels: [{ class: "Fighter", benefit: "hp" }],
  };
  const request = { build, entries: [] };
  const original = engine.evaluate(request).advancement!;
  const alternative = engine.preview(request, {
    ...build, levels: [{ class: "Fighter", benefit: "rank" }],
  });
  return [original.hp, alternative.proposed.advancement!.hp]; // 13, 12
}
```

Inspect `history` for each level's budget and unlocks, `outstanding` for
unspent choices, and `issues` for choices the engine rejected. Resolve
issues before confirming. Preview uses the proposed level order and keeps
the supplied entries and pool usage. Discard the result to cancel.

`advancement.ranks` is the current total budget. Each history row shows
the allowance at that step. After a lasting Intelligence change, use
`outstanding` for the remaining choices. The simulator recalculates
earlier Hit Dice with the [one-rank minimum](https://legacy.aonprd.com/coreRulebook/gettingStarted.html).
Increases become available at the level of the change. For each Hit Die,
a decrease reverses its newest awards first. The simulator reduces open
choices at the levels that granted those awards, then uses the newest
remaining open choices. It keeps earlier skill selections and flags spending
above the revised budget for the caller to resolve. See
[permanent bonuses and ability drain](https://legacy.aonprd.com/coreRulebook/glossary.html).

The sample progression follows the [Core advancement table](https://legacy.aonprd.com/coreRulebook/classes.html)
and the [fighter](https://legacy.aonprd.com/coreRulebook/classes/fighter.html),
[rogue](https://legacy.aonprd.com/coreRulebook/classes/rogue.html),
[wizard](https://legacy.aonprd.com/coreRulebook/classes/wizard.html),
[cleric](https://legacy.aonprd.com/coreRulebook/classes/cleric.html) and
[warrior](https://legacy.aonprd.com/coreRulebook/nPCClasses.html) tables.
The package lists example schools, domains and bonds. Extend `options`
with allowed choices and power schedules, and `featCategories` with the
feat IDs allowed in each bonus slot. Unlisted options produce issues.
A concrete weapon in the build also qualifies for mastery.
A zero in an option schedule means the level of selection.
Use `optionRequirements` for minimum class level, feature or Intelligence,
and `featureRules` to grant compiled definitions under `feature/<name>`.
Use `optionSlots` for a choice that grants a slot, such as Combat Trick.
Only a feat with a compiled definition can fill a feat slot. Its
prerequisites run at the chosen level. Current gear only enters
advancement when it has a permanent start level. The sample uses the
untyped initiative bonus in [Forewarned](https://aonprd.com/SchoolDisplay.aspx?ItemName=Divination).
A compiled rule for that feature takes precedence.

For a [Core human](https://legacy.aonprd.com/coreRulebook/races.html),
set `build.races` to `["rHuman"]` and include the chosen racial ability
increase in the starting scores. Spend both first-level feats in
`choices.feat`. Skilled adds one rank per character level after the
class minimum. The package's optional `progression.races` table controls
these benefits. Replace its human row for alternate traits. A supplied
`character` already includes its racial benefits.

Class grants use class membership. Query `engine.metamagic(request,
"mmEcho", "cHelpDrd", spellTags)` for a compiled modifier's cost and
restrictions. The casting class comes from the preparation. A selected
and granted copy of the same feat count once by default. The optional
request setting `compatibility: "heroLab"` reproduces the two picks in
the [nonunique feat trial](simulator-calibration.md#generated-armor-shield-speed-and-grants).
When the default rejects a duplicate feat, it compares choices by menu
position. Swapping two skills flags both totals as unresolved, even if
the current bonuses are equal. Slots can have different conditions.
Keep the intended selection and remove the duplicate to resolve them.

## Equipment, attacks and recovery

Supply `equipment` with the size of a biped and an array of item instances.
Include weights in pounds and mark each item equipped, stowed, dropped or
consumed. Armor penalties are signed, failure is a percentage and weapon
dice use the supplied size. Supply proficiency, training and unusual traits
explicitly when evaluating a character without its build. The optional
`rule` field activates a compiled equipment definition when worn.

```ts
import { createSimulator, type RulePackage, type Request } from "type20/simulator";

function longsword(rules: RulePackage) {
  const engine = createSimulator(rules);
  const request: Request = {
    character: { bab: 7, scores: { aSTR: 18, aDEX: 16 }, speed: 30 },
    entries: [],
    equipment: { size: "medium", items: [
      { id: "longsword", instance: "blade", location: "equipped", weight: 4,
        weapon: { dice: 1, sides: 8, critical: 2, grip: "one", proficient: true } },
    ] },
  };
  return engine.attack(request, { weapon: "blade", mode: "full" }).rows;
}
```

The equipment sources `size` and `load` identify inherent size modifiers
and encumbrance. Reserve those IDs and include them in an imported value
when applicable. Worn armor penalties use the item's own instance ID.
For Strength and Dexterity skills, include the source of the effective
penalty. For example, use `["load"]` when a heavy load imposes a worse
penalty than worn armor. An ID in `includes` asserts the same contribution
as at import. If its amount changes, remove the ID from that list so
the engine flags the stale total. IDs alone carry no historical amounts.
Weapon-specific script bonuses bind to `character.weapons` by item
instance first, then definition ID. The attack proposal uses only the
local adjustment from that pick, adding general modifiers once.
Supply a magic weapon's printed bonus as `weapon.enhancement`. The
[highest enhancement](simulator-calibration.md#enhancement-on-a-magic-weapon)
among the item, the weapon pick and the general rules wins separately
for attack and damage. The winning amount appears in the `enhancement`
term. Each row's `enhancementSources` shows which bonuses were suppressed.
Imported Attack and Damage values represent general modifiers before
the weapon and item are applied.
The simulator captures general and weapon contributions for damage at
PostAttr 15000 and attack at PostAttr 21000. Later changes can still
appear in raw fields. See the [seven live timing cases](simulator-calibration.md#weapon-timing-and-procedure-spelling).

Read `gear` for load, defenses, penalties and conflicts. `defenses` lists
rogue features separately. Above maximum carrying capacity, AC, touch,
speed and physical skill totals remain unresolved. This also applies
to flat-footed AC with uncanny dodge. Choose what to drop before using
the carrying table again. Lifting and dragging are separate actions
outside this loadout model.

Trapfinding applies to trap searches and Disable
Device. Decide whether the target qualifies for precision damage before
confirming a hit. Supply confirmed critical status separately. An attack
proposes ammunition use only with `use: true`. The caller owns all rolls.
For an attack of opportunity, set `opportunity: true` and `mode: "single"`.
For a single blow with a longsword held in both hands, set the equipped
item's `weapon.grip` to `"two"` and keep `mode: "single"`. The
`"twoHanded"` attack mode requests a full attack with that grip.
The caller determines reach and provocation. The Core simulator requires
a melee attack without cover or total concealment. Set `weapon.ranged`
for a ranged use, including a thrown weapon. Ranged attacks get no
flanking bonus.
See the Core [equipment](https://legacy.aonprd.com/coreRulebook/equipment.html),
[encumbrance](https://legacy.aonprd.com/coreRulebook/additionalRules.html)
and [combat](https://legacy.aonprd.com/coreRulebook/combat.html) rules.

Use `damage(health, effects, hit)` for a single packet with one energy
or physical type. The result names absorbed amounts and depleted wards.
Pass healing points or a stabilization outcome to `recover`. Use
`engine.rest(request)` for pools marked with rest recovery. A pool ID
can back several controls. All changes remain proposals. To replay a
saved Harrowing, supply its original Notes in the entry's fields. The
simulator runs the compiled tracker scripts in loading mode, preserving
the original drawing and its spent counters.

### Explain changes and reconcile a day

`conditions` records executed branch, while and early-exit tests with
instance, timing, expression and Boolean result. Contributions carry
the enclosing decisions at the write. A disabled adjustment can have
a true stop test with no bonus. This trace covers control flow only.

For prerequisites, explicit entries and their feat grants are starting
facts unless dated. Use the timeline for temporary grants. Current
equipment only participates in history with a stated start level.
For builds, set `permanentFromLevel` on an entry or equipped rule to its
first qualifying character level. Advancement replays these rules at
each eligible level. Intelligence can raise earlier rank budgets without
qualifying earlier feats. Compare base, lasting and current scores in
`abilities`. The final evaluation runs all effects together once. Use a
build for HP when a changed Constitution penalty may trigger per-die floors.

A package can declare `pools`. Each maximum combines a base, an optional
rate per class or character level, and an optional lasting ability modifier.
Controls specify source rule IDs and costs. An empty list on a feature
gives a unit cost at `feature/<name>`. The sample `corePools` covers
[Prescience and Foretell](https://legacy.aonprd.com/advancedplayersguide/coreClasses/wizard.html).
An equipped item can specify `charges` with maximum, cost and recovery
(`daily` or `rest`). Worn items that grant the same feat share one
effect in Pathfinder mode. Each still has its own charges.
Explicit controls and imports can refer to either worn instance while
both are present. Removing a named source invalidates the import.
Different menu choices or customized picks trigger duplicate diagnostics.
That warning preserves the explicit choice and each item's charge control.
If the choice fails, a charge requires the item's own rule to work.
An imported total naming the suppressed effect needs recalculation.
Only equivalent picks share imported contributions, including their grants.
An armor bonus or check penalty from the same physical item remains
independent of its feat.

Use `item.rule` for passive effects. For a toggle, omit `item.rule`
and supply an entry with a distinct instance ID while equipped. Set
`gIsEquip: 1` and use `abilActive` for the switch (1 on, 0 off).
A feat can ignore `gIsEquip`, so remove its entry when unequipped.

In Pathfinder mode, supply **one entry per shared toggle feat**.
For example, if two rings are the only sources of the feat, keep one
stable entry while either ring is worn. Set `abilActive` to 1 if either
worn ring is active, otherwise 0. Remove the entry when neither is worn.
Use the shared entry's ID for its effects in imports. Include each
physical item's ID for its own armor bonus or penalty.

This example assumes a supplied character. Duplicate explicit feat
entries trigger a diagnostic and only the first switch counts.

In a level-by-level build, a toggle feat learned through a level choice
defaults to off. Use `build.featSwitches: { fGuard: true }` to enable the
learned copy. Remove the key or set it to false to switch off. Remove
stale keys when changing choices. Invalid switches and races missing
from the progression appear in advancement issues. An explicit entry
counts as learned from `permanentFromLevel` (from the start if undated)
and blocks a choice of the same feat at or after that level.

An entry dated after the choice leaves the earlier advancement decision
intact. It has no effect until the build reaches its start level. At
that point, check the sheet diagnostics before using a result.

* With distinct instance IDs, Pathfinder mode reports `Duplicate feat`.
  The explicit entry supplies the switch and the learned copy is skipped.
  In `heroLab` compatibility mode both copies stay on the sheet.
* Reusing the learned feat's ID as the instance ID (including by omitting
  `instance`) causes `Duplicate instance ID` in both modes. Both entries
  are blocked and affected totals can become unresolved. The collision
  leaves previously earned feats and their valid grants in advancement
  history for later prerequisites and duplicate checks.

At each level, dated entries start before that level's choices. Give
independent sources distinct IDs. A collision between supplied entries
or items blocks both sources. An ID occupied by a different level choice
blocks the incoming source. Other sources still count, including grants
of the same feat. If an exchange frees the ID, the newly available
source can satisfy a prerequisite from that point on. Its own requirements
also count immediately. The exchange reserves the replacement and its
grant IDs. A grant attached to an existing feat uses that copy's instance.
The ordinary feat slots at a level share
the same starting access and can supply prerequisites for each other.

Before accepting a build, check both `advancement.issues` and sheet
`diagnostics` (in a preview, `issues` and `conflicts`). A dated rule
can collide with a learned feat, including one chosen at that level,
or an undated entry. Current equipment and active timeline rules without
an acquisition level occupy their instances on the final step only.
If a feat can qualify only by using the bonus of the very instance
it would displace, the simulator rejects the choice and releases its
reservation before calculating ranks. Give the bonus a separate ID.
The simulator checks conflicting choices individually. For two mutually
exclusive reservations, the earlier feat ID in lexical order takes
priority. A successful exchange releases the original instance at the
exchange level. Retaking the feat uses that instance again. The exchange
precedes ordinary choices at that level. The simulator rejects a later
pick that would displace a permanent source needed for the exchange.
An exchange cannot repair uncertainty at earlier levels.
For a prerequisite involving one uncertain skill, the simulator accepts
it only if the compiled condition holds for every possible rank count
from the previously earned minimum through the Hit Dice limit.
The permanent pass checks those occupied IDs without applying any
temporary bonuses. A failed pass sets `advancement.scoreStatus` and the
affected history steps to `unresolved`. Each step lists `unresolvedScores`.
Independently verified scores remain usable. For example, a failed
Will adjustment cannot cancel an unrelated Intelligence bonus.

Missing scores are absent from `permanentScores` and the corresponding
ability's `lasting` field. Dependent prerequisites cannot pass on base
scores alone. Unknown Intelligence withholds rank awards, the cumulative
budget and open rank choices. `unresolvedRanks` lists affected skill
selections. A familiar with base statistics also lists unresolved rank
comparisons and omits those skills from its rank totals. The original
build retains the selections for replay. A missing permanent definition
has no known set of writes. The affected step withholds all six scores,
including on the current sheet if it affects the final step. Unknown
Constitution withholds HP. A missing resource maximum cannot authorize
spending. Such pools appear in `unresolvedPools` with their expenditure
and recovery schedule. A valid reset clears spending even if the
maximum is unknown. Check `capacityStatus` before interpreting empty spell slot
lists. An unresolved Wizard step cannot use today's Intelligence to
justify an earlier spell choice. Explicit capacity and historical
overrides still describe only their designated scores and levels.

An equipped item's `rule` with `permanentFromLevel` can satisfy a
prerequisite without preventing independent acquisition of that feat.
If you exchange a Fighter bonus feat that a dated ring also grants,
the ring can still satisfy prerequisites. You can learn the feat again.
For a choice made by the exchange level, including the replacement,
replay flags the exchange if another choice or dated entry later
displaces the last ring supplying its prerequisite. A feat first
chosen after the exchange relies on the ring at its own level and
cannot retroactively invalidate the earlier trade.
An explicit feat remains learned even when a ring supplies its active copy.
Its former instance ID becomes available. To recover its ownership the
simulator removes only that feat's covering item and keeps other hosts.
Replay the build without the ring to check which choices depend on it.
This exemption applies only to equipment rules.

Store expenditures under `request.spent` keyed by pool ID or item instance.

Include `casters` for `preview(request, build, equipment?)` to compare
slot capacities and flag invalid preparations. Inspect `before`,
`proposed`, changed totals, resources, conflicts, level issues and
outstanding choices. The candidate `next` preserves spending, inventory,
preparations, damage and timeline unless a new loadout was supplied.

`rest(request, { hours: 8, newDay: true })` proposes elapsed time,
expiry, natural healing, rest refresh and a new request. Interruptions
prevent nightly healing and refresh. Nonlethal damage heals hourly.
Use 24 hours for complete bed rest. Only an explicit new day resets
channel, bond, domain and `daily` pool uses. Pools marked `rest`
reset after a completed night. Pass `release` with the concentration
IDs the resting actor gives up. Preparation remains separate.
Resolve pending casts first. See [Combat](https://legacy.aonprd.com/coreRulebook/combat.html)
and [reconciliation examples](../test/simulator-reconciliation.test.ts).

### Resolve a turn

With a supplied character, the Fighter progression provides bravery and
armor mastery. Missing equipment or an unknown load can leave `evasion`
and `improvedEvasion` undefined. Improved evasion also depends on the
talent choice. Only offer either
defense when its value is true. Medium or heavy armor rules out both.

Use `evaluate(request).checks.skUseMagic` for eligibility and the
modifier. Zero ranks can leave a positive modifier but prevent a roll.
The progression’s `trainedOnly` patterns and individual skill overrides
also work for other skills. Call `check(request, skillId, options)`
for a roll or a situational modifier. Supply a die or a safe take-10
or take-20 attempt. Taking 20 also requires time and harmless retries.
Specify tools for Disable Device, `locateTrap` for a Perception search,
and DC or library access for untrained Knowledge. The result includes
notes and the trap and tool adjustments. See [Using Skills](https://legacy.aonprd.com/coreRulebook/usingSkills.html).

For a noncaster, call
`activate(request, item, { instance, targets, rolls })`. Supply d20s in
`rolls.decipher`, `rolls.ability` and `rolls.activate` as requested.
Deciphering takes a separate minute. On success, resubmit with
`deciphered: true`. A failed natural 1 on activation returns a 24-hour restriction. Set
`item.locked` while it lasts. Apply a returned cost only once.
See [Use Magic Device](https://legacy.aonprd.com/coreRulebook/skills/useMagicDevice.html).
Spell and item proposals respect the acting creature’s pending cast and turn.

For a full attack, first inspect the rows. Then supply `outcomes` in
row order with each hit, target, confirmed critical and precision
eligibility. A miss spends ammunition but contributes no damage.
`hits` contains the connected strikes. Each row gives the threat threshold,
confirmation modifier, damage types, defense, cover bonus and miss chance.
Use the original request-wide flags for a shared outcome. The caller
determines hits, confirmation and position. Weapon and ray proposals
without hit outcomes mark potential damage with `damagePreview: true`.

A weapon can declare a category and groups. Omit `proficient` to use the
union of the class proficiency lists and additional `proficiencies`
(category, defense kind, tower shield or exact item ID). Explicit flags
override this. Without training data or an explicit flag, the preview
shows nonproficient penalties and lists the affected equipped items in
`context.unknownProficiencies`. Complete play requires confirmation.
One known list can establish proficiency. To infer nonproficiency,
the simulator needs a list for every class with levels, or an explicit
list (possibly empty) if no classes were supplied.
Match the IDs in your own progression, including specific
weapons. Fighter training applies the strongest selected group. Use
`slot` on worn items and `equipment.slots` for capacity overrides.
Two rings and one of each other named slot fit by default.

`advancement.hp` describes the build. The sheet's `maximumHP` can be
known without current `health`. Missing health remains absent through
rest and no healing amount is reported. Use the evaluated `health` for
play. Maximum HP reflects current Constitution, with at least one HP
per die. Existing damage survives reevaluation and expiry. Supply level
or classes and current health for a character without a build.

`resistanceChecks` gives a total per caster. Wizard, Cleric and Druid
default to their class levels. Set `character.casterLevels` for other
or adjusted progressions. For imports use `resistance:Druid`, for example.
The casting proposal includes the check for its own caster level.
See the [live calibration](simulator-calibration.md) and
[regression cases](../test/simulator-play.test.ts).

## Prepare, cast and advance effects

Inspect `casterLevelSource` and `capacitySource` on the spellcasting
result to distinguish explicit caster overrides from character facts,
class levels and advancement. A cast lists ordinary component assumptions
in `unconfirmed`. Complete play requires a component definition and asks
for missing confirmations such as speech, a pouch or a focus before
proposing any cost. Use an empty component definition for a spell
known to require none. A preview without gear also flags an assumed
free hand for gestures or holding a wand.

At build time, `buildRulesPackage` accepts a spell list, power tables and
character progression alongside the compiled rules. An optional spell
`rule` names an adjustment in the same package. For example, link Slow
to the compiled speed, attack and AC changes in the [calibration rules](../diagnostics/companion-effects.ts)
by supplying `{ ...coreSpells.slow!, rule: "pT20Slow" }` as the slow entry.
The builder checks these references. The list in `type20/simulator/core`
is a set of examples. Extend it with campaign content.

```ts
import { buildRulesPackage } from "type20/simulator/build";
import { coreProgression, coreSpells, corePowers } from "type20/simulator/core";

const catalog = buildRulesPackage({
  revision: "core-1", progression: coreProgression, spells: coreSpells, powers: corePowers,
});
await Bun.write("core.json", JSON.stringify(catalog));
```

### Books, learning and modifiers

Prepare, learn and replace proposals preserve caller overrides. Omit
`casterLevel` to follow the current progression. Earlier saves may
contain a derived value written as an override. Clear it only if the
caster should follow progression. Existing effects retain their duration.

Inspect `learningIssues` and preview conflicts under `learned/<level>`
when changing a build. Reconcile invalid free selections before accepting
the preview. The simulator leaves all books and claims intact because
separate copies of a spell can have independent origins.
Cleric conversion requires a non-domain preparation of a spell above
level zero, even when an orison occupies a higher slot.

`spells(request, caster).learning` lists free choices per wizard level.
Use `learn(bookId, { 1: firstChoices, 2: laterChoices })` for one or
more earned levels. The proposal includes the starting cantrips, tracks
claimed levels in `learned` and lists outstanding levels separately.
With a build, earlier levels use the Intelligence recorded at that step.
An explicit capacity override applies to learning only when the current
character level is a wizard level. Without history, use lasting capacity.
First-level selections use starting Intelligence. When an explicit Intelligence
override applies to a later selection, the proposal stores it under that wizard
level in `learningOverrides`. Without build history every later claim
records the Intelligence used. Keep these values with their claims even
after equipment changes. A new capacity override applies only to unclaimed
levels. Claims without a recorded override use the revised build scores
or the supplied character's base Intelligence for later levels.
For older saves, restore any known historical override with the claim.
An automatic
starting cantrip cannot take a free pick later, even after losing the book.
Learning records a level choice. Incapacitation and pending casts block preparation, copying,
borrowing and replacement for the actor, while leaving level choices open.
Supply enough spell definitions for the choices. The sample list alone
does not cover every starting selection.

`copy` accepts the existing scroll input or a source with `kind: "book"`,
`id`, `spell` and `deciphered`. Inspect the study DC, specialty bonus,
time, cost and page count. Only scrolls return a removal instruction.
For a borrowed volume, set `borrowed: true` on the book, call `borrow`
for the two DCs and include `borrowed: { book, deciphered, passed }` on
the preparation. Keep a lost book in the record as inaccessible.
`replace(bookId, preparationId)` writes from an unspent preparation.
See [Arcane Magical Writings](https://legacy.aonprd.com/coreRulebook/magic.html).

Use the modifier IDs in `preparation.metamagic`. The simulator checks
compiled prerequisites against the character, casting class and spell
`tags`, adds slot increases and returns the selected IDs. Supply range
and duration tags on custom spells, such as `sRange.Touch` and
`sDuration.Minute`. Missing metadata blocks a modifier that needs it.
Use exact tag spelling. Declare additional range and duration facts
in the package's `spellTags` array, for example `["sRange.Miles"]`.
Both the direct modifier query and preparation check required metadata.
The qualifiers `PerLevel` and `Dismiss` alone leave the duration unknown.
See [Obscuring Mist](simulator-calibration.md#obscuring-mist-metadata).
For mechanical changes, map the IDs to
`extend`, `still`, `silent`, `quicken` or a fixed increase of `heighten` in
`metamagicEffects`. Other modifiers affect eligibility and slot cost only.
The legacy Extend flag remains available. Check `occupancy` for open,
prepared and spent slots and `preparationIssues` after a build change.
See [spellbook examples](../test/simulator-books.test.ts).

The browser receives that JSON. Keep a stable caster ID per class.
Slot IDs are local to the caster. The first number gives the slot level.
The suffix is a one-based index, `school` or `domain`. A single opposition
preparation occupies two slots. Costs refer to the preparation ID so
both slots are expended together. Keep caster IDs unique on a shared
timeline. Changing the target leaves a pending cast's original preparation
reserved until the cast completes or is interrupted. Bond uses follow
the caster ID. A pending scroll or wand charge follows the physical
item ID within its kind across actors. Supply charges before pending costs
are applied. Preview the build with its actor as `timeline.target`.
Include the caster so a lost preparation or bonded object is reported
as a conflict. Previews skip other actors' casters and pending costs.
A pending cast with no actor still blocks every actor. For a reserved
preparation or bond, the caster's actor identifies whose build to check.
Omitting that caster produces a conflict. Pending scroll and wand
charges require no caster record in the preview.

```ts
import { createSimulator, type RulePackage } from "type20/simulator";

function ward(rules: RulePackage) {
  const engine = createSimulator(rules);
  const request = { character: { classes: { Wizard: 3, Cleric: 1 },
    scores: { aINT: 16, aWIS: 14, aCHA: 12 } }, entries: [] };
  const mage = engine.spells(request, {
    id: "arcane", class: "Wizard", school: "universalist",
    preparations: [{ id: "ward", spell: "protectionFromEvil", slots: ["1:1"] }],
  });
  return mage.cast({ instance: "ward-7", via: { kind: "prepared", id: "ward" }, targets: ["ally"] });
}
```

The result has caster level 3, concentration +6, DC 14, a duration of
30 ticks and one proposed slot cost. An unprepared bonded spell still
needs a spellbook entry. Supply an independent `Caster` for the cleric.
The engine uses the class level unless you supply an adjusted caster level.
The caller applies accepted costs to that caster or item once. Supply
`actor` on the caster when multiple creatures share a timeline. Only
that creature is occupied during a pending cast. If omitted, the request's timeline target supplies the actor. Without
either value a pending cast is unscoped and occupies the current creature.
Use unscoped casts only with single-creature timelines.

The spell list uses the current evaluated ability for DCs and checks.
By default, daily capacity uses lasting scores after level
increases. For lasting effects such as a headband worn for 24 hours, set
`capacityScores` on the caster to the final lasting scores. The caller
decides when the [permanent bonus](https://legacy.aonprd.com/coreRulebook/glossary.html)
takes effect. Initial wizard spell choices use Intelligence at the first wizard level
in an ordered build, or the supplied base Intelligence for a character.
Set `startingIntelligence` to override either with a historical score.

| Operation | Result and caller decisions |
| --- | --- |
| `mage.free` | Initial choices and later additions, plus eligible cantrips in this package. |
| `mage.learn(bookId, byLevel)` | Validate free selections and propose an updated caster. |
| `mage.copy(bookId, source, learned)` | Study a deciphered scroll or borrowed book. Only the scroll loses its spell. Duplicating an owned volume halves cost and time and skips study. |
| `mage.borrow(bookId, spellId, deciphered, passed)` | Check borrowed access and Spellcraft DCs. A failed preparation check permits another try the next day. |
| `mage.replace(bookId, preparationId)` | Write a legal, unspent preparation to a book. A pending cast reserves its own preparation. |
| `mage.prepare(picks, study)` | Daily study checks rest or prayer time and reserves recently cast preparations. Provide their IDs in `recent`, including an empty array for none. Unspent preparations stay until replaced in their slots or listed by ID in `abandon`. Later sessions fill only open slots. |
| `mage.cast(input)` | Check `available`, `reasons` and `decisions` first. Use `via.kind` of `prepared`, `bond`, `item` or `roll`. A roll query spends nothing. Supply a separate hit outcome per ray. |
| `priest.channel(kind, area)` | Healing and damage share the channel pool. Converting a prepared spell costs only the preparation. |
| `priest.domainPower(domain)` | Uses the power table and its own spent count. |

Study and scribing times are in minutes. For active spells and casting
time, one tick is six seconds. Pass elapsed ticks to `elapse(state, ticks,
release)`, with optional concentration IDs to release. A pending cast
holds proposed costs until completion. If time remains, the new effect
ages by only that remainder. Use `interrupt(state, "spend")` or
`interrupt(state, "release")` for the GM's ruling on an interrupted cost.
The engine owns no clock. No call rolls dice or changes its inputs.

Use `applyEffects(existing, incoming)` to preview replacement on overlapping
targets. An older casting keeps aging while suppressed on the overlapping
targets. It resumes if the newer casting ends first. Other targets keep
their timer throughout. A communal
`split` maps target IDs to ticks in the spell's allowed increments.
For one shared duration, pass the target IDs together. Set the request's
`timeline` to the effects, target and any already-used turn actions to
inspect `turn` guidance and apply linked rules. Inspection spends no time.
Use fresh instance IDs and keep a single pending cast per timeline.

The [Core magic rules](https://legacy.aonprd.com/coreRulebook/magic.html)
cover learning, recent casting and preparation. The
[scroll rules](https://legacy.aonprd.com/coreRulebook/magicItems/scrolls.html)
describe activation checks. [Magic item save DCs](https://legacy.aonprd.com/coreRuleBook/magicItems.html)
use the minimum ability for the spell level. [Communal Darkvision](https://legacy.aonprd.com/ultimateCombat/spells/darkvision.html)
allocates time in whole hours. See [the spell examples](../test/simulator-magic.test.ts)
and [replay tests](../verify/replay.test.ts) for the exact inputs. Spell
descriptors provide durations, resources and roll instructions. Supply
compiled adjustments for sheet changes. Target validity, saving throws,
failed scroll mishaps, rest history and GM rulings come from the caller.

### Casting checks and costs

Declare `components` on the spell and use `divineComponents` when the
divine version differs. The bundled spells include both versions where
needed. Ordinary speech, a pouch, an unpriced focus and a divine focus
are assumed available unless the caller passes `false` for `speech`,
`pouch`, `focus` or `divineFocus` in the cast's `components`. Equipped
hands supply the default for `freeHand`. A wielder can release one hand
from a two-handed grip. Override the default when that is impossible.
Confirm priced components with
`materialGP` and `focusGP` on the cast. Only the material is consumed.

For [defensive casting](https://legacy.aonprd.com/coreRulebook/magic.html),
set `defensive` and supply the d20 in `concentrationRoll`. The DC uses
the effective spell level. A somatic arcane spell or scroll checks the
armor and shield percentage against `failureRoll` (d100). Supply component
metadata for custom spells in armor. Under the [activation rules](https://legacy.aonprd.com/coreRuleBook/magicItems.html),
scrolls use the final words and gestures and wands require speech.
[Wands](https://legacy.aonprd.com/coreRuleBook/magicItems/wands.html)
bypass the armor check and must fit in a hand. Use `freeHand: true`
when a hand is available despite the equipment defaults. A wand already
held as a weapon uses its own item instance. The hand holding the wand need
not be free for gestures. Without a loadout, `freeHand: false` rules out
gestures but leaves possession of the wand unconfirmed. Neither device
requires new materials or foci.
Inspect `checks` and `decisions` for the next roll. An unanswered check
proposes no cost. **A failed casting can spend resources.** If `failed`
is present, apply the proposed costs even though `available` is false.
A failed casting creates no effects. Use `action` for the turn cost.

For a [held touch](https://legacy.aonprd.com/coreRulebook/combat.html),
cast with `hold: true` and omit targets. Save `held` and call
`deliver(held, target, hit)` for each attempt. A miss preserves the
charge. Pass the previous charge in `held` on a new spell and discard
the instance identified by `releaseHeld`. Supply saves and damage for
instantaneous touches separately.

For a readied counterspell, pass `counter` with the incoming spell ID,
level, range and readiness flags. The `readied` action consumes no second
standard action. Supply the Spellcraft outcome in
`identified` when requested. Matching spells and declared `counters`
can cancel that casting. [Dispel Magic](https://legacy.aonprd.com/coreRulebook/spells/dispelMagic.html)
instead uses the opposing `casterLevel` and a d20 `roll`. For a targeted
dispel, pass `dispel: { effect, roll }` with the selected spell effect.
Check `countered` or remove only the instances in `dispelled`. Use
`elapse` at zero ticks to restore any suppressed effects after removal.
For voluntary dismissal use `dismiss(state, instance, source)`. The
caller checks range and spends the action. Effects use the caster's
`actor` or the timeline target for ownership across classes and items.
Without either, the source falls back to the caster or device ID. Supply
stable actor IDs and add source and caster level to older effects when
known. The engine handles single spell targets. The GM resolves other
uses such as suppressing an item.

### Class actions

- [Fighter](https://legacy.aonprd.com/coreRulebook/classes/fighter.html)
  levels 4, 8, 12, 16 and 20 allow one `replaceCombatFeat: { from, to }`
  on that level. The engine checks the prior fighter slot, eligible
  combat feats and prerequisites at the time each retained feat was learned.
  An automatic grant alone bypasses selection requirements. If the same
  feat was also selected or supplied explicitly, that copy still counts
  when checking prerequisites. Resolve any duplicate on the sheet.
  For a supplied feat without a recorded acquisition step, the engine
  checks eligibility at the exchange, after that level's other choices
  and at subsequent levels. Dated entries participate from their start
  level. For example, if the feat needs the old feat and BAB +6,
  a level 4 exchange can be legal in a four-level build and rejected
  when previewing level 6. Later choices then see the original feat.
  The simulator checks exchanges newest first and considers combinations
  of trades when a feat has several prerequisites. For incomplete builds
  it also checks upper bounds from open ability increases, skill ranks
  and favored class benefits. These bounds can overstate what
  can be spent across several requirements. Complete those choices and
  replay to get a definite answer.
  An unresolved requirement naming the traded feat can block the exchange.
  Supply the ordinary level choices separately.
- [Rogue](https://legacy.aonprd.com/coreRulebook/classes/rogue.html)
  level 20 unlocks `engine.masterStrike(request, input)`. Supply the
  rogue and target IDs, confirmed sneak damage, immunity and chosen
  result. Record the returned immunity after either save outcome.
- [Cleric](https://legacy.aonprd.com/coreRulebook/classes/cleric.html)
  channeling accepts an optional area with self ID, self inclusion, holy
  symbol availability and targets with distance in feet and creature
  kind. For [Selective Channeling](https://legacy.aonprd.com/coreRulebook/feats.html)
  set `selectiveChannel` on the caster and list excluded IDs in `exclude`.
  Supply the rolled `amount`, individual `saved` flags for damage and
  target health to preview healing or damage. Under the
  [undead traits](https://legacy.aonprd.com/advancedraceguide/raceBuilder/racialQualities.html),
  a creature destroyed at zero HP cannot benefit from later channeling.
- A [wizard familiar](https://legacy.aonprd.com/coreRulebook/classes/wizard.html)
  has `familiarStats` beside the existing benefit. Supply the creature's
  `familiar.base` for natural armor, melee, ranks and saves. The master
  supplies maximum HP, Hit Dice, base attack and base saves. Apply
  creature-specific exceptions separately.

See the [action examples](../test/simulator-actions.test.ts) for complete inputs.

## Verification map

| Acceptance | Executable examples |
| --- | --- |
| A1–A4 | [Browser](../tools/offline-simulator.ts), [public replay](../verify/simulator.test.ts), [stacking](../test/simulator.test.ts), [imports](../test/simulator-imports.test.ts) |
| B1–B5 | [Advancement](../test/simulator-advancement.test.ts), [dependencies](../test/simulator-dependencies.test.ts), [level tables](../verify/advancement.test.ts), [class actions and Fighter exchanges](../test/simulator-actions.test.ts) |
| C1–C5 | [Equipment, attacks, damage and resources](../test/simulator-combat.test.ts) |
| D1–D8 | [Preparation, casting, items and durations](../test/simulator-magic.test.ts), [learning history](../test/simulator-history.test.ts), [casting checks and responses](../test/simulator-actions.test.ts) |
| E1–E2 | [Turn guidance and replay](../verify/replay.test.ts) |

The [saved preparation test](../verify/simulator.test.ts) takes a Wizard 3
through every combination of Wizard and Warrior level counts with at least
one Wizard level and at most 20 total levels. It repeats each preview with
no caster level override, an explicit 3 and an explicit 6. The active ward
keeps its original duration. Only the new spell follows the revised caster
level. Dropping below Wizard 3 flags the free picks and keeps both the
claims and the book available for reconciliation.

## Legacy verification adapter

For example, in a test under `verify/` you can check why Will shows +9
even though the additive bonus field holds +2.

```ts
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, checks, morale } from "type20/pf1";
import { pathfinder } from "../test/simulation/pathfinder";

test("Will includes base, group and morale contributions", () => {
  const rule = adjustment({
    id: "pCourage", name: "Courage",
    effects: [add(checks.saves, 2), add(checks.will, morale(4))],
  });
  const run = pathfinder(compile(rule));
  const result = run({ saves: { svWill: 3 } }, { id: rule.id });
  expect(result.hero.sheet.svWill).toBe(2);
  expect(result.totals.svWill).toBe(9);
});
```

## Choose the smallest test that catches the defect

| When | Run | What to check |
| --- | --- | --- |
| While editing | `bun test` | One operation, a compiler rejection, or a small [matrix of legal orders](../test/check-matrix.test.ts). |
| When generated files change | `bun test test/saved-output.test.ts` | Review the [saved copies](../test/__snapshots__/saved-output.test.ts.snap) separately from behavior. For an intended change, append `-u` and inspect the diff. |
| When changing effects or timing | `bun run verify:sim` | Character results, generated rules and recorded Hero Lab observations, all in memory. |
| Before merging | `bun run test:all` | Static checks, unit tests and `bun run verify`. Verification includes simulation, tracker scenarios, CLI builds, saved layouts and XML round trips. |
| When checking historical output | `bun run compare:output` | Review differences in the selected files, including changes to local variable names. |
| When changing the importer | `bun run verify:catalogs` | Rebuild the example catalogs and compare their XML offline. |
| When relying on new native behavior | Hero Lab on a disposable hero | Check timing, stacking, menus, displayed values and save/reload behavior as relevant. |

Run `test:all` once for the regular checks. There is no
need to run the smaller suites first. For generated failures, [replay the
shrunk case](property-testing.md#reproduce-a-failure) and keep a small
regression test at the lowest tier that can reproduce it.

## How to interpret a result

- Compile once when only the character varies. Each run starts fresh.
  Supply one entry per participating ID, including both a parent and its
  activation. Supply choices in input order with `menus` for both
  adjustments and feats, for example `menus: ["wRapier", "skStealth"]`.
  Supply tags and switches explicitly. See the
  [character scenarios](../verify/sheet.test.ts) for examples.
- Scheduled scripts use the record's Hero Lab component set to check
  [modeled fields](../test/simulation/expressions.ts) on access. For
  example, Classic loads a script that writes `wSizeMod` on an adjustment
  but reports the missing field when it runs. The simulator also rejects
  that write, even if the fixture initializes the field. A weapon can
  start without it. For a standalone script, pass `component: "Weapon"`
  or initialize the required fields. Supply extra fields on their own pick.
  This models a subset of Classic's component sets and fields.
- Each script checks full tag names before execution, including reads,
  writes and filters in skipped branches and empty loops. The simulator
  recognizes [modeled native tags](../test/simulation/tags.ts) and Custom
  tags declared in the simulated document. Supply other exact names with
  `knownTags: ["Campaign.Trained"]` on the character or script options.
  This declares a name without assigning it. A tag present on a character
  does not by itself establish that its spelling is valid.
- Supply matching race IDs in `races` and creature type IDs in `creatureTypes`
  for `hasRace` and `hasType`. Use an empty array for no matches. The
  simulator doesn't infer types or ability scores from a race. Both inputs
  become available at the [first tested stage](property-testing.md#race-and-creature-type-checks).
- Scores default to 10. Save bases exclude the ability modifier. Skill
  bases exclude ranks and any linked ability modifier. Supply the skill's
  ability and Knowledge membership when applicable.
- Give each weapon its base attack and damage modifiers **before** ability
  modifiers and tested bonuses. Set `attackAbility` and `damageAbility`
  independently. Each contributes its full final modifier once. Use
  `null` for no contribution. The simulator does not infer weapon rules
  from IDs or model two-handed multipliers or special damage caps.
- Scripts run in phase and priority order. The model takes snapshots for
  scores, natural armor and weapon inheritance. It distributes group
  changes and combines typed contributions before rendering. Compare
  `hero.sheet` for additive fields, `totals` for saves, skills, initiative,
  speed and unarmored AC, and `weapons` for attack and damage by weapon.
  `totals.Attack` and `totals.Damage` are general modifiers.
- The [generated comparisons](../verify/pathfinder.test.ts) also evaluate
  [generated scenarios](../test/simulation/reference.ts) before constructing
  DSL actions. Expected fields and totals come from the starting character,
  contributions and ordered operations. This catches errors in the builders
  as well as script generation.

## Weapon calibration

On a level 8 fighter with all scores at 10, Hero Lab Classic 8.9h and
Pathfinder 14.19 showed +8 to hit and 1d8 damage for both weapons.
The [sheet tests](../verify/sheet.test.ts) replay the +2 Strength belt
with and without a +1 weapon bonus per four levels.

| Fighter | Longsword (Strength for both) | Longbow (Dexterity to hit) |
| --- | --- | --- |
| Belt only | +9, 1d8+1 | +8, 1d8 |
| Level bonus only | +10, 1d8+2 | +10, 1d8+2 |
| Both | +11, 1d8+3 | +10, 1d8+2 |
| Belt and Dexterity 14, no level bonus | +9, 1d8+1 | +10, 1d8 |

## Test boundaries

- Calculate expectations from independent examples, game rules or live
  observations. Give selected items and the hero's collections the same
  underlying picks so a change to an unselected item is observable.
- Exercise emitted scripts through their results. Reserve XML assertions
  for native contracts such as field names, menu bindings and timing.
  Keep historical output comparisons separate from behavior tests.
- Use a temporary defect to check that a regression test fails for the
  right reason. Renaming a compiler temporary should leave it passing.

Each simulated evaluation resolves procedures in its own source document,
even when the test selects a single record. Nested calls share matching
declarations with their immediate caller. The simulator rejects cycles.
The [tracker tests](../test/simulation/pools.ts)
derive visibility from the emitted tags and allow clicks only on visible
controls. These checks do not model Hero Lab's entire editor.

The [side-effect comparisons](../verify/side-effects.test.ts) compare totals,
scores, weapons, notes and tags together when a rule is switched on or gear
is worn. They include Knowledge skill selection, competence and enhancement
skill bonuses, and the concentration modifier in the River Patrol example's
Fair Tide and Foul Tide. The [standalone Foretell rule](../rules/foretell.ts)
leaves concentration unchanged.

## Tracker checks

### Harrowing controls

On December 27, 2026, three builds ran on unsaved Pathfinder heroes in
Hero Lab Classic. With grouped alignment checks, True Neutral waited for
an opposition. Choosing CE drew six bonuses and three penalties. With
compact draw tables, Lawful Good drew nine bonuses automatically. Reroll
replaced them with eight bonuses and an Any d20 penalty.

With shared visibility checks, an unaligned hero saw the heading and
both totals. The opposition buttons and Reroll were hidden. Switching
to True Neutral replaced the heading with four choices. Choosing LE
revealed Reroll. Spending one Fortitude use left seven of eight uses.
Switching to Lawful Good brought back the heading, hid the choices and
kept Reroll, the nine assigned cards and the seven remaining uses.

### Comparing builds

The [tracker scenarios](../verify/tracker-scenarios.test.ts) exercise readings,
spending, editing and native draws without the CLI.
The [tracker behavior tests](../verify/tracker-behavior.test.ts) cover a saved
reading, large decks, repeated awards and damaged data. When changing
the draw algorithm, use the same random choices with both builds.
Compare the visible effects, captions and saved uses on the initial draw,
activation, reload, release and a second reload.

For the change from `7951814` to `576e2a2`, all five observations matched
for each of 648 Harrowing readings and one scenario each for Wild Watch,
Ward Practice, Watch Reserve and Watch Shift. The five pooled rules each
lost one evaluation. Their generated files and Training Drill together
shrank by 9,137 bytes. These are output measurements. Hero Lab execution
time was not measured.

On December 26, 2026, a disposable Lawful Good hero in Hero Lab Pathfinder
started with +0 saves and initiative. The probes used distinct IDs and
panel titles so the installed rules could remain loaded.

| Action | Observed result |
| --- | --- |
| Reroll Harrowing | Eight one-use awards and a Will penalty became nine one-use awards. Activating Will raised it to +1. Releasing it restored +0 and removed the spent option. |
| Add Training Drill | One ongoing +3 initiative row and two separate ready −2 attack rows appeared. Initiative rose to +3. |
| Activate the Fortitude ward | Fortitude rose to +2. Its charges fell from four to two while the Reflex ward retained four. |
| Activate and release Wild Watch | Three Reflex uses were available. Reflex rose to +1 and returned to +0 with two uses left. |

Reloads in this comparison were simulated. The disposable hero was
discarded without saving.

## Where Hero Lab is still needed

The legacy adapter covers selected scripts and calculations. It does not load
a game database, discover granted records or open portfolios.
Unsupported instructions, unknown phases and explicit
before/after constraints fail simulation. Matching totals alone cannot
establish the precise native timing of a tie or a new stacking exception.

Use the recorded [stacking and menu](bonus-verification.md#stacking-and-menus) and
[weapon and initiative](property-testing.md#live-calibration) trials as
examples. For a new native interaction, record the starting character,
switches, observed values and versions. Add an offline replay when the
behavior can be modeled, keeping the live check for UI and persistence.

### Foretell and Prayer

On December 28, 2026, a new, unsaved level 1 druid with all scores at 10
received each Foretell adjustment separately in Hero Lab for Pathfinder.
Both came up enabled. The druid's sheet showed these results.

| Check | Neither | Foretell: Ally | Foretell: Foe |
| --- | ---: | ---: | ---: |
| Fortitude / Reflex / Will | +2 / +0 / +2 | +4 / +2 / +4 | +0 / −2 / +0 |
| Unarmed attack, melee and ranged touch attacks | +0 | +2 | −2 |
| Initiative and Acrobatics | +0 | +2 | −2 |
| Survival | +2 | +4 | +0 |
| Against spell resistance | +1 | +3 | −1 |

Caster level stayed at 1, concentration at +1 and unarmed damage at 1d3.
Enabling both Foretell adjustments restored the original attack, save,
initiative and skill values. With Prayer: Ally active, the unarmed attack
was +1 with neither adjustment, +2 with Ally alone and −1 with Foe alone.
Prayer kept its +1 damage in all three cases. Other ability checks and
dispel checks require manual adjustment.

### Tracker starting controls

On December 27, 2026, a new blank, unsaved PC in Hero Lab Classic 8.9h
with Pathfinder 14.19 had 413 available adjustment choices. Adding Training
drill removed it from the picker (412 choices); adding Harrowing removed
that too (411). Both adjustments started enabled. Training drill showed
counter 0 and increment/decrement arrows for live/history, +3 initiative,
and two ready, unchecked penalty rows. Harrowing showed a wrench and no
increment/decrement arrows. With no alignment selected it displayed Set up.
The disposable hero was closed without saving.

### Additional state bindings and malformed pool saves

On December 27, 2026, Hero Lab Classic 8.9h with Pathfinder 14.19 ran the
state probes on a new, unsaved blank PC with both adjustments enabled.
The state probe showed `AAA State 22/33 second/third`, confirming separate
second and third numeric and text fields. With no purchased weapons the
sample probe showed `AAA Picked wTouch`; native touch attacks are eligible
weapon picks even when no weapon has been bought.

On the same versions, three separate Harrowing probes on a new, unsaved
PC without an alignment exposed insufficient validation of saved Notes.
The full records were 44 characters long. The first increased a granted
count so the allocation became 10/9. The editor said `Remove 1 to reach 9`
and its minus button reduced the total to 9/9. The second had nine spent
Attack +1 uses but only two grants. The editor said `Attack +1 needs at
least 9`; its plus button still increased the allocation to 10/9. The third
had two active statuses under an exclusive activation policy. It showed
no warning at 9/9 and its plus button increased the allocation to 10/9.

These observations motivate a stricter saved-state contract. Loaded counts
must total at most the draw size, spending cannot exceed its pool's grants,
and exclusive trackers permit at most one active or paused status. Invalid
records preserve their saved text, apply no effects and lock editing and
redraw. Valid partial allocations remain editable. Incrementing a pool
cannot exceed the total draw size; decrementing cannot reduce its grants
below its spent uses. Activation transitions retain their existing policy.

On December 28, 2026, Classic rejected a comparison of Charisma modifier
plus one with level plus two. It also rejected a literal on the left and
parenthesized arithmetic on the right. A numeric local on the right
worked in both cases. A temporary feat with calculated prerequisites
and a loop compiled too. On a new level-zero hero, raising Charisma
from 10 to 16 switched the adjustment from Will +4 to Fortitude +3.
The independent check for two being at least level plus two gave
Reflex +5 both times. The simulator rejects the invalid grouped operand.

The first stricter-validation probes were refused during Classic compilation
with `Error parsing right-side expression in relational comparison` in the
initialization, preparation, application and display scripts. They compared
two parenthesized decoded counters directly. The generator now assigns
each decoded value to a numeric local before comparing them, including
the dependent floor in decrement controls.

The repaired probes compiled successfully in Classic 8.9h / Pathfinder
14.19 on a new, unsaved PC. Each of the three bad seeds displayed
`Check saved data before editing.` and exposed no edit controls. The valid
seed started at 9/9 with Attack +1 granted twice and spent once. Increasing
Attack +2 at that point changed nothing. Two decrement clicks on Attack +1
left the total at 8/9 and its count at one. Two increment clicks on Attack
+2 then left the total at 9/9 and its count at one. Thus a valid partial
allocation stays editable while the spent floor and total cap hold.

### Shared tracker validation

On December 27, 2026, in Classic 8.9h with Pathfinder 14.19, a button
on an unsaved PC called a pick procedure with two numeric locals. At
2 the caller saw a total of 2 and a success flag of 1, then advanced to
4. At 4 the procedure exited early. The caller still ran, saw 4 and a
flag of 0, and left the value at 4. Every caller must check the result.

All five pooled trackers loaded together with distinct trial IDs and
panel names. Harrowing repeated the three refusals and the valid edits
above. Watch Reserve showed 12/12 Initiative. Wild Watch awarded two
Reflex uses and one Will use. Activating both Ward Practice saves left
each at 2/4 with a +2 bonus.

Watch Shift's custom editor went from 12/12 to 11/12 and back. A
separate probe on a fresh PC replaced the valid `P2CR0` with `P2?R0`.
The editor showed `Check saved data before editing.` and a count of
−1. Its two buttons stayed visible. Clicking each left `P2?R0` intact.
The standard editor hides its buttons on damaged data.

The first shared validation procedure replaced repeated checks in four
evaluations and 37 buttons in Harrowing. The other 20 generated files,
including all companion files, were byte-identical to `32aeeac`.

| Generated `.user` | Before (bytes) | After (bytes) |
| --- | ---: | ---: |
| Harrowing | 193,928 | 97,870 |
| Watch Reserve | 19,235 | 15,163 |
| Watch Shift | 17,146 | 13,074 |
| Ward Practice | 22,244 | 17,342 |
| Wild Watch | 27,878 | 19,650 |

The December 28 build at `96d8ece` produced a 44,793-byte Harrowing
file. Six evaluations and one button trigger called the check directly.

### Dodge and deflection

On December 27, 2026, a fresh hero at AC 10 received a plain +1 dodge
bonus and a +2 deflection bonus incorrectly addressed to dodge. Classic
showed AC 13, touch 13 and flat-footed 12. The +2 went to deflection
and survived flat-footed. Type20 now requires the general AC target
for deflection.

### Menu identity

On December 27, 2026, a hand-written skill menu used the weapon
component on a fresh Pathfinder hero. Classic offered weapons.
Choosing Unarmed Strike applied the intended +4 skill bonus to both
attack and damage. The separate fixed Fly bonus correctly gave +3.

### Shared button and label procedures

On December 27, 2026, Classic rejected a feat writing `abUserVal`
without `trustme` in its PostLevel evaluation. With two identical
feats it rejected the same write in their generated pick procedure.
Both feats compiled with permission in the shared body.

On December 28, 2026, Classic rejected `var count as number` as an
invalid use of a reserved word on a fresh hero. It reported both
inline feat evaluations and the generated procedure for the other
two feats. Like `activated`, `count` needs a different local name.
Procedure parameters must match the caller by name, so Type20 rejects
these names in signatures.

With the compiler allocating `count2` for the same local hint, Classic
loaded all four feats. Two inline evaluations relied on fresh locals.
The other two feats shared one procedure with an explicit reset.
Skills & Feats showed 3 for all four, then 4 for all four after adding
a club. The test hero had no levels, so Hero Lab also flagged the four
extra feats.

In a second PostLevel trial, two feats called the same generated
procedure once each. Both counted three weapons on a fresh hero
(Unarmed Strike and two touch attacks) and four after adding a club.
Each matched a counter explicitly reset to zero and reported one call.
We saw no carryover between feats. Repeated calls within a single
evaluation behave differently, as the “1 then 2” trial below shows.

On December 27, 2026, a separate trial on new, unsaved Pathfinder heroes
tested pick procedures with one write each. Without `trustme`, Classic
refused `Notes`, `pSource`, `pDuration`, `pAdjust`, `pIsOn`, `pMode`,
`abUserVal`, `abilActive`, `abilAct2`, `actUser`, `gIsEquip`, `trkUser`
and `usrIndex`. It accepted `CustDesc`, `abText`, `livename`, `abValue`
and `gCost`. All the procedures compiled with their own permission.

A feat called a procedure twice and reset its result parameter each
time. The procedure added one to a private counter and copied it to
the result. Skills & Feats displayed “1 then 2” with a declaration
alone and “1 then 1” with an explicit reset in the procedure. Training
Drill, Ward Practice, Wild Watch, Watch Reserve and Watch Shift loaded
together after their label builders began clearing temporary strings.

On December 27, 2026, we tried the rebuild from `f1a09cb` on a fresh
unsaved Pathfinder hero. Classic stopped compilation at the writes to
`Notes` in the step procedures for Watch Shift, Watch Reserve, Ward
Practice, Wild Watch and a separate two-label counter probe. A pick
procedure called by a button does not inherit the trigger's permission
to edit a saved field.

With `trustme` in the step procedure, all six trackers, Beast Shape,
Bellwater and a custom item catalog compiled and loaded together. Watch Shift's
buttons and labels went from 12/12 to 11/12 and back. A separate
native counter grid with twelve Initiative uses changed its Used
limit from 12 to 11 and back, then refused an increase to 13.

In Harrowing the same check procedure runs twice in one evaluation,
first on the saved reading and then on the proposed edit. With Attack
+1 active (two uses drawn), the original procedure rejected lowering
that count as required. It also rejected removing either an Attack or
a Fortitude penalty, leaving 9/9 assigned. These other rows should be
editable. A declaration alone is insufficient to reset an accumulator
across calls within the same evaluation.

After resetting the counters on every call, the same reading kept
Attack +1 at two uses and accepted removal of the Attack penalty.
The partial reading (8/9) paused the bonus. It still refused raising
the protected count to three. Raising Reflex +2 from one to two
restored 9/9, resumed Attack and left all five uses unspent.

A separate display script called the same procedure twice. Each
call incremented a private numeric local and copied it to an output
parameter. The caller reset the output to zero before each call.
The adjustment title read **Trial 1 then 2**, confirming that the
private local survived the first call.

### Empty attached race menu

On an unsaved hero, a spell adjustment with
`chooseRaceActor("mEmpty", ["rmLeopard"], ["climb"])` started enabled.
Its menu showed **No Selection**. The attached actor appeared on the
dashboard with 0 HP and AC 10. Neither setup script reported an invalid
selection, including after adding the two twelve-charge adjustments.

### One-row labels and numeric literals

On December 28, 2026, Classic 8.9h with Pathfinder 14.19 refused a
single Will row with a +2 morale bonus. The row label joined text with
a bare number (`"#" & 1`). Classic reported an undeclared variable
named `1`. Two rows loaded because the shared label procedure used
a numeric variable. The same failure occurred without a spell reference.
Quote literal numbers when joining text. A standalone numeric assignment
to a text field remains valid.

After quoting the literal, the single row showed **#1 READY**.
Activating it changed the label to **ACTIVE** and Will from +0 to +2.
Switching it off left **USED**, zero remaining and Will back at +0.

### Script scope and phase IDs

On December 28, 2026, Classic rejected a read of `eachpick` outside
a pick loop and a schedule using `Nonsense`. The phase display names
Levels and Attributes also failed as IDs. The same ten evaluations
loaded with First, PreLevel, Level, PostLevel, PreAttr, Attr, PostAttr,
Final, Validation and Render in the order shown in the timing report.

Classic refused a bootstrap loop over `state.thing[rHuman]`. A definition
loop over the human race allowed a bootstrap loop over `eachthing`.
Reading `eachpick` in that loop failed to compile. Reading `eachthing`
returned the linked record `raHuSkill` on a new hero.

A procedure set a local inside the fixed range 1 to 1. Its caller
displayed **Result 7**. A pick loop, in contrast, can have no matches.

### Loop exits

On December 28, 2026, a disposable adjustment counted one visit before
`break` and 100 more after it. Classic showed **404 3333 48076 606**
for a range, human bootstraps, animal definitions and attribute picks.
It executed both statements on every iteration. `leave` failed to
compile. A simulator that treats `break` as an early exit understates
the scan cost and can hide effects applied to later picks.

With a loop-local exit flag the same probe showed **1 1 1 1 1**,
including a fifth case with a calculated `while` condition. Classic
still visits the rest of a collection, skipping the guarded effects.
In the Wild Watch trial, Debug Output listed three distinct creatures
including a dog and a brachiosaurus. The editor showed two Reflex uses
and one Will use. The adjustment showed 3/3.

On December 28, 2026, an adjustment built a number from the indices
of a range starting at 1 and stopping at 2. On each visit it called a
procedure that exited its own loop immediately. Hero Lab showed **1**
instead of **12** when both exit flags had the same name. The caller's
private `scratch` also changed from 5 to the procedure's 77. A control
with different names kept its original value of 6.

With separate procedure locals, the new hero showed **Loop 12 vars 5 6**.
The second caller variable kept its value even with a name matching the
compiler's first private variable. Only declared parameters should carry
values across a call.

### Procedure parameter length

On December 29, 2026, Hero Lab 8.9h (64-bit) compiled the Pathfinder
14.19 data through Develop → Compile Data Files. This was a compilation
check only. No character was needed or changed.

Six temporary Type20 feats each called a separate procedure that set a
numeric parameter. The feat read that parameter into its displayed name.
Names started with `test`, the two-digit length and enough `v` characters
to reach that length. Hero Lab reported “Invalid identifier in declaration”
in both caller and procedure for 21, 25 and 26 characters. A second build
with only 10, 11 and 20 characters succeeded. After removing the probe,
the original Pathfinder data compiled successfully again.

### Nested procedure calls

On a new hero on December 28, 2026, an adjustment called a procedure
that stored 5, called another procedure and displayed both results.
The inner procedure stored 77 and returned it through a parameter.
With the same private variable name in both procedures, Hero Lab
displayed **Outer 77 inner 77**. The two source locals even had
different names.

Hero Lab rejected 26-character variable names made from the full
procedure IDs. With compact private names, a three-procedure chain
using IDs that differed only in their final character displayed
**Outer 5 inner 77**. The third procedure wrote 99 to its own local.

An unsaved cleric's feat called a parameterless procedure with two
sibling calls. It passed `amount: 5` to a procedure that added the
amount and `amount: 3` to one that added double the amount. Hero Lab
displayed **Sibling sum 11**. The caller declared `amount` once and
assigned it before each call.

### Row history and labels

On December 28, 2026, Classic loaded a one-row tracker and a two-row
tracker together on a new hero. Each used one procedure for its parent
and row labels. Slot zero displayed the remaining count. Row 2 showed
**READY +1 morale Fortitude**. Enabling it raised Fortitude from +0 to
+1. Spending it restored +0, reduced the count from two to one and
left row 2 marked **USED** in History. The other tracker still showed
one use. Its only row raised Will from +0 to +2 and spending it left
zero uses with Will back at +0.
