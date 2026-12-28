# Property testing for Type20

Use `bun test` while editing a rule. Run `bun run verify` to exercise compiled rules against generated inputs and fixed scenarios. Both suites run locally with Bun and TypeScript. Hero Lab is needed only for live trials and comparisons with installed files.

For [character simulation](simulator.md) alone, run `bun run verify:sim`.
See the [command reference](commands.md#checks) for the complete test suites.
For live evidence, see [script timing](timing-verification.md),
[native names and bonus fields](native-name-verification.md) and
[Fey-Touched familiars](fey-touched-verification.md).

## What to test

1. Test boundaries. Include empty inputs, adjacent values and the first
   case beyond each storage, menu or script limit.
2. Exercise each supported entry point. Run invalid examples through the
   direct CLI as well as the type checker when either can accept them.
3. Test removals. Check that a retired export is gone and that an old
   option cannot silently change or drop a rule.
4. Test composition. Combine features that share a value, control or
   schedule. For example, swap two menus used by an activation, or cap
   a bonus large enough to span multiple scripts. Check the character's
   result against an independent expectation.

## Execution order

The [simulation scheduler](../test/simulation/schedule.ts) interleaves
supported parent and activation evaluations by Hero Lab phase and
priority. Unknown phases and explicit before/after constraints fail
simulation. The [resolution properties](../verify/resolution.test.ts)
shuffle declarations and check the resulting field and note against
an independent calculation. They also check rejection in either order
for an ambiguous pair. Verify changes to native timing in Hero Lab.

## Reproduce a failure

The [property runner](../verify/property.ts) uses fast-check with seed `20261223` and 1,000 cases per property.
Use `bun run verify:extended` for a fresh seed across the full suite.
It prints the seed and run count. An explicit `FC_SEED` overrides rotation.
A failure includes the seed, shrink path and counterexample.
Run just the failing test with the reported values. This PowerShell example
replays a case from a temporary defect in Keen.

```powershell
$env:FC_SEED = "20261223"
$env:FC_PATH = "0:0:0:0:0:0:0:0:1"
bun test ./verify/adjustments.test.ts -t "Keen Weapon"
Remove-Item Env:FC_PATH, Env:FC_SEED
```

For a longer run, set `FC_RUNS` to a larger positive integer and `FC_SEED` to a fresh integer. Clear both afterward. Keep a small regression test for a real bug, since changing the generator can change the meaning of a replay path.

## Compiler checks

Hero Lab rejected an early read of `wCrit.text` with “Attempt to access value-based field as text prior to finalization”. The [Pathfinder field registry](../src/pf1/expressions.ts) records scalar and array storage, read-only fields and known finalized text. The [compiler](../src/compiler/fields.ts) checks the requested representation, the operation and the emitted script kind.

| Field access | Result |
| --- | --- |
| `numberField("wCrit", weapon)` | Reads the numeric field during evaluation |
| `textField("wCrit", weapon)` | Readable in a label, trigger or prerequisite's nested `validate`. Rejected in `eval` and `evalrule`, and on every write |
| `numberField("Notes")` or a write to `name` | Rejected for incompatible storage or read-only access |
| Unregistered text field | Requires evidence of storage. Bind an existing custom saved text field with `state.savedText("usrData")` and use that binding |
| Unregistered numeric field | Allowed for native fields outside the registry. Conflicting storage for the same custom field on the same target in one script is rejected |

Type20's `validate` emits an `evalrule`. Its phase name, `Validation`, gives no additional permission to read finalized text. [Field tests](../test/fields.test.ts) cover both validation contexts, custom storage, nested expressions, procedures, labels and buttons. Declaring a field does not create it in Hero Lab.

## What the properties check

The tests compile real DSL rules and execute their emitted scripts with the [TypeScript evaluator](../test/simulation/script.ts). Each case starts with fresh state. The evaluator handles the subset used by the fixtures and rejects unsupported instructions. Reference results come from separate counts, sets and arrays in the tests.

| Fixture | Generated inputs and expected behavior |
| --- | --- |
| [Character calculations](../verify/pathfinder.test.ts) | Compare save and skill fields, totals and rendered titles with an independent evaluation of generated rules. Exercise both orders of score changes and modifier reads, and verify weapon and AC changes on enabled and disabled heroes. |
| [Packed counters](../verify/primitives.test.ts) | Vary slot, neighbors, value and radix. Read back the new digit and preserve the version, flag and every other digit. |
| [Sampling](../verify/primitives.test.ts) | Replay the same random choices against an array of indexes. Remove drawn indexes only for draws without replacement. Include full decks and draws longer than a deck with replacement. |
| [Compiler optimizations](../verify/primitives.test.ts) | Compare field updates with the original arithmetic and check full draws against the reverse order of every deck from 1 through 79. |
| [Compilation](../verify/primitives.test.ts) | Compile a generated pooled rule or bundle twice. Compare both the data and companion documents byte for byte. |
| [Keen](../verify/adjustments.test.ts) | Only the selected weapon gains `Helper.Keen`. Applying it twice leaves the same state. Disabled or unselected adjustments do nothing. |
| [Damage types](../verify/adjustments.test.ts) | Adding slashing preserves existing types. Replacing leaves only slashing. Preserve other tags, fields and weapons in both cases. |
| [Weapon tag order](../verify/adjustments.test.ts) | Check slashing and Keen before and after a change in a sequence. Each check sees the tags at its own step. |
| [Typed luck](../verify/adjustments.test.ts) | Check the exact field, selected weapon ID and amount sent to `#applybonus`, including the absence of calls when disabled or unselected. |
| [Harrowing](../verify/trackers.test.ts) | Generate nine distinct cards and sequences of activation, spending, toggling, simulated reloads, restoring a checkpoint and confirmed rerolls. Check grants, spending, visibility, active effects and penalties after every action. |
| [Ward practice](../verify/trackers.test.ts) | Track two independent wards. Activation pays two charges. Finishing, pausing and reloading spend none. |

The [Wild Watch check](../test/simulation/trackers.ts) uses a fixed catalog
of 101 creatures and three predetermined draws. It checks the three IDs,
the shrinking random bounds, a limit on visits, and how many uses remain
after spending and reloading. A catalog of two creatures must leave a
partially spent reading intact.

The generated Harrowing sequences use a lawful good hero. Both [row](../test/simulation/rows.ts) and [pool](../test/simulation/harrowing.ts) fixtures also run all 648 fixed combinations of alignment, opposition and first card. Fixed checks cover spending the last bonus, restoring a use and [expiry when separate wards each have one charge left](../test/simulation/trackers.ts). The [save and reopen trials](adjustment-storage.md#6-earlier-harrowing-trials-with-the-standard-editor) cover real portfolio persistence. A simulated reload only exercises the scripts' loading path.

A faulty critical range adjustment could narrow an 18–20 range to 19–20. A check that a bonus never makes a weapon worse would miss an omitted assignment. During the initial rollout, temporary defects triggered counterexamples for all ten properties tested at the time. The Keen test caught a missing assignment, a wrong target and a missing enable guard separately.

## Check what the tests can detect

Start from a passing checkout. In a disposable copy, introduce one defect,
run the linked test, and check that it failed for the intended reason.
Restore the source between trials. Also try a behavior-preserving edit.

| Test | Deliberate defects caught |
| --- | --- |
| [Invalid rules](../verify/invalid-rules.test.ts) | Skip a nested option check, accept a negative price, overlook a missing replacement, accept malformed fields or lose the role of an invalid condition in the error. Each trial first builds the valid rule. |
| [Substitution](../verify/substitution.test.ts) | Expose an internal ID in an explanation or apply a disabled feat's bonus. Compare equivalent references and the active and inactive states of six builders. |
| [Composition](../verify/composition.test.ts) | Alias the second menu to the first, ignore conflicts across bonus fields or take the highest circumstance bonus. Changing the compiler and the simulator separately exposed both stacking errors. |
| [Saved selections](../verify/evolution.test.ts) | Ignore compound conditions, text bindings or existing tracker buttons. Predict compatibility from the edit and replay saved skill choices at two levels. |
| [Grant matrix](../test/grants.test.ts) and [ID boundaries](../test/record-ids.test.ts) | Misclassify authored feats or allow 20-character record IDs. |

The trial used seed `20261223` and `FC_RUNS=80`. Reversing the operands
of integer addition passed. With the nested check removed, filtering to
`a single bad option` and setting `FC_PATH=6:0:0` reproduced the same
minimal typo. Replay paths depend on the generator version.

Use [reference fixtures](../test/fixtures/references.ts) for finite cases.
The grant, [replacement](../test/replacements.test.ts) and
[condition](../test/record-conditions.test.ts) tests enumerate the
representations and keep the expected kinds independent of the compiler's
compatibility table. Run `bun test` to include these matrices.

## Live calibration

Generated cases can miss an incorrect assumption shared by the compiler
and simulator. For example, both once kept only the largest circumstance
bonus. [Stacking and menu trials](bonus-verification.md#stacking-and-menus)
provide independent expected results for the [calibration tests](../verify/calibration.test.ts).

These observations come from Hero Lab Classic 8.9h with Pathfinder 14.19. The [offline examples](../verify/calibration.test.ts) check the emitted weapon tags and initiative totals. Hero Lab itself calculates displayed critical ranges.

Build the [calibration adjustment](../diagnostics/calibration.ts) with `bun src/cli.ts diagnostics/calibration.ts dist/Calibration.user`. Load `dist/Type20-Calibration.user` temporarily alongside the [adjustment examples](adjustments.md#try-the-examples). On an unsaved hero, add **Type20 Calibration** under **Adjust → Other Adjustments**. Check the Weapons tab and initiative as you change the counter. Close without saving and remove only the temporary calibration file.

| Mode | Input | Observed result |
| --- | --- | --- |
| 0 | Baseline | Longsword 19–20, rapier 18–20, morningstar B/P, initiative +0 |
| 1 | Keen on all weapons | Longsword 17–20 and rapier 15–20. Both returned to baseline after leaving mode 1. |
| 2 | Add slashing | Morningstar B/P/S, rapier P/S, longsword S |
| 3 | Replace with slashing | All three showed S alone |
| 4 and 5 | Luck +2 and +3 in either order | Initiative +3 both times |
| 6 | Luck +2 and morale +3 | Initiative +5 |

With mode 6 still selected, Improved Critical (rapier) alone gave 15–20. Adding **Keen Weapon** to the rapier kept it at 15–20. Moving Keen to the longsword produced 17–20 there and left the rapier at 15–20. Hero Lab flagged missing feat prerequisites on this unlevelled hero, so the trial checks the displayed effects only. The weapon selector also offers unarmed strikes. Choose a piercing or slashing weapon for Keen.

The first load exposed a timing error. A weapon's first script ran at `First/495`, before the ordinary grant condition at `First/500`. The compiler now schedules typed weapon grants at `First/400`. An [independent longspear test](../test/native-records.test.ts) also verifies that ordinary grants keep their timing.

### Record IDs and overlapping saves

Hero Lab Classic accepted an 11-character feat ID and a 17-character
one. It rejected IDs of 18, 19 and 20 characters. The 17-character feat
was granted once on a blank hero. It gave all saves +2 circumstance and
+2 morale. The granting feat checked `hasRecord` for another +3 circumstance
to Will and `hasFeat` for +3 morale to Reflex. The displayed saves were
Fortitude +4, Reflex +5 and Will +7. The [regression](../test/record-ids.test.ts)
checks these totals and the boundary across definitions and references.

### Ability checks

A feat granted 30-foot darkvision and an authored racial ability. On a
blank hero, `hasRecord` saw both and raised Fortitude by 6. Neither
`hasAbility` check raised Reflex or Will at PreLevel/10000 or PostAttr/12000.
At Render the title confirmed both abilities. Only the missing Scent
prerequisite failed. Pathfinder forwards HasAbility at Final/900000000.
The [condition tests](../test/record-conditions.test.ts) require the
compiler to refuse the early reads, including inside compound conditions.

### Race and creature type checks

On a disposable hero with no Fly ranks, a feat checked Human for +2
Fortitude and Humanoid for +3 Reflex at PreLevel/10000. It checked them
again at PostAttr/12000 for +4 and +5 respectively, each plus Fly ranks.
The early Elf and Animal checks gave +7 and +9 Will respectively.

| Race | Fortitude | Reflex | Will | Failed feat prerequisites |
| --- | ---: | ---: | ---: | --- |
| Unselected | +0 | +0 | +0 | Human and Humanoid |
| Human | +6 | +8 | +0 | None |
| Elf | −1 | +9 | +7 | Human |

The Elf totals include −1 from Constitution and +1 from Dexterity.
Only the Human displayed the title requiring both matches. The
[offline replay](../test/record-conditions.test.ts) covers the saves and
title. These results establish availability at the tested stages only.

A follow-up on an unsaved level 1 fighter checked the same predicates
at First/20000 on every weapon and at PreLevel/10000 on Will. The feat
gave +1 for Human, +2 for Elf, +4 for Humanoid and +8 for Animal. Both
bonus fields showed 0 with no race, 5 for Human, 6 for Elf, 4 for Dwarf
and 0 for Aasimar. Unarmed strike included the fighter's +1 base attack.
Dwarf and Aasimar also had +1 Will from Wisdom.

### Repeated tag assignment

On the same hero, the feat counted each tag at Render/10000 before
assignment, after each of two assignments and after one deletion.
Hero Lab reported **0, 1, 2, 0** for each of `Custom.t20RptZ9`,
`Hero.RageStance`, `Helper.Keen` and `Hero.EquipOff`. Deletion removed
both copies. The probe used direct assignment on the hero.

A second adjustment on a fresh unsaved hero repeated the four counts
on weapons in a BaseWep loop. Both `Helper.Keen` and `wType.S` showed
**0, 1, 2, 0**. Another assignment in the same evaluation adds a copy,
even though the presence check still succeeds either way.

## Extending coverage

Use the Authoring Kit for script permissions, [field trials](adjustment-storage.md) and the Pathfinder editor for storage, and `timing.xml` for execution order. Record the Classic and game data versions alongside new observations. Keep rule-specific limits such as the Telekinesis cap and Guarded Stance's situational bonus in [catalog tests](../test/catalog.test.ts).

Only extend the evaluator for a concrete case. Test a new property by temporarily breaking the behavior and checking that it fails. Keep the engine's own formulas out of the compiler when a native tag or macro supplies them.

The [simulator](simulator.md#how-to-interpret-a-result) rejects unknown tag
names in scripts. Its vocabulary covers tested behavior. Installed scripts
omit valid tags, so the compiler does not use this list to reject authored
rules. Keep portfolios local.

### Profiles, script batches and feat menus

On a blank Hero Lab test hero with all saves at +0, a temporary spell
adjustment offered one profile for +1 Reflex. Its granted ability made
121 guarded +1 additions to Will. The parent capped Will at 5.

| State | Reflex | Will |
| --- | --- | --- |
| Enabled with no profile selected | +0 | +0 |
| Profile selected | +1 | +5 |
| Disabled with the profile still selected | +0 | +0 |

The [profile tests](../test/forms.test.ts) check both an ability and an
activation. The [ordering tests](../test/resolution.test.ts) cover 60, 61
and 121 additions with the cap on either entry.

A temporary feat on the same hero granted +2 Fortitude and calculated
daily uses as two plus the selected skill's additive bonus. With no
selection, Fortitude stayed at +0 and the tracker showed zero uses.
Choosing Perception at +0 gave +2 Fortitude and two uses per day. The
[feat tests](../test/feat-menus.test.ts) also use a nonzero skill bonus,
an empty second menu and a disabled feat.

### Gear, spells and creature weapons

In a disposable Pathfinder NPC, a feat added furs and Light. A racial
ability added a cold weather outfit and Charm Person. The race added a
1d4 dagger and its subtype added a 1d8 longspear that could be equipped.
Choosing a rogue talent added one item and Scare. Removing the talent
removed both. The talent picker preview called Scare a level-0 spell,
while the Spells tab showed level 2 and its counter worked. The direct
spells appeared under Spellcasting with use counters. The control, See Invisibility, appeared under Spell-Like Abilities
with an at-will label.

Attaching the class abilities directly to the race produced missing
class-field errors. The repeat trial used two rogue levels and selected
the talent from the class menu.

### Fixed class abilities

A temporary replacement for Sneak Attack granted a feat, a racial power,
a rogue talent, a dagger, furs, Command, Auran and a daily tracker. Without
conditions Hero Lab granted all ten entries, one per odd level through 19.
Three independent +1 skill bonuses each became +10 at rogue level 1.

Both the granting class lookup (`foctoclass`) and counting `Classes.Rogue`
tags worked against each entry's `ClSpecWhen` threshold. Rogue 2/Fighter 1
received one set and Rogue 3 received two. Both early checks still granted
benefits when Phantom Thief replaced Sneak Attack.

In the debug log, `Helper.SpcDisable` was absent at `First/9999` and present
at `First/20000`. Hero Lab rejected a condition at `First/20001` for seven
of the eight records. Only Auran could wait, until `PreLevel/10000`.

Type20 looks up the granting class at `PreLevel/9998` and checks the
entry's eligibility at `PreLevel/9999`. The saved Phantom Thief had no
Auran on reload. Removing the archetype restored one entry. Adding and
removing the third rogue level changed the count to two and back to one.
The [grant tests](../test/grants.test.ts) replay these cases.

### Long conditions

A disposable hero started with Reflex and Will at +0. One adjustment
checked a counter against 59 values, ordered 2 through 59, then 1.
It gave +7 Will for a match with `any` and +4 Reflex for being below
every value with `all`. At zero only Reflex increased. Both a match on
the final term (1) and a match on the first (2) raised only Will.
Disabling the adjustment restored both saves. A separate title condition
skipped a nested read of the missing Rapid Shot feat without error.

### Fixed creature profiles

On a disposable Medium hero, [Twilight forms](../examples/twilight-forms.ts)
gave Crag cat a bite, two claws, scent and a 20-foot climb speed. Dusk fox
kept only a 1d4 bite and changed the hero to Small. Four-clawed kite had
two pairs of claws and a 30-foot fly speed. Moon bull had a 40-foot land
speed, a gore attack and Trample (1d6+3, spell DC). All four granted
low-light vision and +10 Disguise. Disabling the spell removed those
benefits and restored Medium size and a 30-foot land speed.

### Granted feats and item toggles

A level-one cleric with Strength and Dexterity 10 received Improved
Overrun from an adjustment and Rapid Shot from a worn wondrous item.
Neither feat produced a prerequisite warning. The adjustment guarded a
Rapid Shot state check with `all(hasRecord(...), switchedOff(...))`.
It showed the reminder only after the item was worn.

The same item's toggle raised positive channel energy from 1d6 to 3d6
and Will from +2 to +9. Switching it off restored both values while
Rapid Shot remained available. A toggle controls `effects`. Equipment
grants follow the item's worn state.

### Shared abilities and controls

On December 27, 2026, Hero Lab Classic 8.9h and Pathfinder 14.19 loaded
a fresh, unsaved, level-less PC. Adding Scout raised Perception by +1.
Awareness appeared under Specials. Focus appeared unchecked in Activated
Abilities. Focus uses appeared in Tracked Resources & Abilities at 0/3.
Spending one use changed it to 1/3. Night's Rest with Reset tracked abilities
restored 0/3. Training Drill was already active and initiative showed +3;
checking Focus raised it to +5.

Three temporary feats were added while overspending the available feat
slots. The feat with a toggle and the feat with daily uses appeared in
Specials. Only the toggle feat appeared in Activated Abilities. The daily
feat had a 0/3 tracker. The plain feat appeared only in Feats. The AAA Count
adjustment showed left and right arrows around 0. A fixed +2 Reflex
adjustment showed no arrows.

The [shared ability tests](../test/shared-abilities.test.ts) replay the sheet
changes and check the native tags for these listings, daily reset behavior
and increment controls. Actual resource spending and Night's Rest remain
live observations, since the simulator does not model those native controls.

### Numeric text assignment

On December 27, 2026, a fresh, unsaved hero in Hero Lab Classic 8.9h
with Pathfinder 14.19 received a temporary probe that assigned
`p.format(p.sum(1, 3))` to `p.state.text()` during prepare. A later display
interpolated that text with the prefix `Fmt ` and showed `Fmt 4`.

The simulator had retained the numeric value in the text field. Its
assignment boundary now converts values written through `.text` to
strings. The [simulation tests](../test/simulation.test.ts) replay the
compiled prepare/display probe and check that numeric fields retain
numeric values.
