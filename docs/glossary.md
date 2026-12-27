# Type20 glossary

Type20 is a **domain-specific language (DSL)** for writing Pathfinder
First Edition (PF1) rules in TypeScript. Hero Lab Classic runs the rules
on a character, called a **hero**.

## Writing a rule

| Term | Meaning |
| --- | --- |
| Builder | A function such as `feat` or `adjustment` that describes a rule. |
| Adjustment | A rule the player adds on the **Adjust** tab. It can have a switch, menus, a counter or text inputs. |
| Catalog | A collection of records such as feats, items and creatures that Type20 builds together. |
| Record or thing | A definition in the game data, such as the longspear available for purchase. Hero Lab calls it a *thing*. |
| Pick | One instance of a definition on a character. Two longspears with different enchantments are separate picks. |
| Reference | A way to identify a record. `skills.stealth` names the skill definition. `pickOf(skills.stealth)` refers to the hero's copy. Neither grants the skill. |
| Grant or bootstrap | A rule gives the hero another entry, such as a feat granting an ability. Hero Lab calls this link a *bootstrap*. |
| Selection | A player's menu choice. `choose(hero.weapons)` selects a pick the hero has. `chooseRace` browses installed definitions without adding a creature. |

See [choosing a builder](dsl.md#choose-a-builder) and
[referencing installed records](adjustments.md#reference-installed-records).

## Reading and changing the sheet

| Term | Meaning |
| --- | --- |
| Effect | A change the rule makes. In `add(checks.will, 2)`, the **target** is the Will save and the **contribution** is +2. |
| Expression | A value Hero Lab calculates. With Charisma 16, `abilityScore("CHA")` gives 16 and `abilityModifier("CHA")` gives +3. |
| Field or tag | A field holds a value such as a weapon's name. A tag marks a property such as Keen. |
| Additive bonus | `bonusOf(checks.will)` reads the amount added directly to Will at that step. Hero Lab stores typed bonuses and bonuses to all saves separately. |
| Typed bonus | A bonus with a category such as morale or circumstance. In `add(checks.will, morale(2))`, the type determines how the +2 combines with other bonuses. |
| Final total | `totalOf(checks.will)` reads the combined Will save. Final save and skill totals arrive in time for titles and annotations, too late to change another save or skill. |
| Stacking | How contributions combine. Two morale bonuses of +3 and +2 give +3. Two circumstance bonuses of those amounts give +5. |
| Limit | `capAt` sets an upper bound and `floorAt` a lower bound on the additive field. Other contributions can still raise the sheet total above a cap. |
| Condition or predicate | A test Hero Lab can evaluate. `when` applies the enclosed effects automatically if the test passes. |
| Situational note | A reminder the player evaluates. `against("traps", add(checks.reflex, 2))` displays +2 against traps and leaves Reflex unchanged. |

See [targets and values](semantics.md#targets-and-values) and
[situational effects](semantics.md#situational-effects).

## Timing and order

| Term | Meaning |
| --- | --- |
| Build time | TypeScript constructs the rule and Type20 compiles it into Hero Lab files. Installation is a separate step. |
| Play time | Hero Lab runs the generated scripts as the character changes. |
| Stage | A point in Hero Lab's calculation. In an `explain` report, `PostAttr/1000` means phase `PostAttr`, priority 1000. |
| Dependency | One effect needs another result first. An attack bonus based on Charisma must wait for the modifier. |
| Sequence | `sequenceOf` tells Type20 to run steps in the written order. The build fails if Hero Lab cannot honor that order. |

See [the first rule tutorial](first-rule.md) and [effect order](semantics.md).

## Controls and saved characters

| Term | Meaning |
| --- | --- |
| Activation | An ability the player switches on during play. A separate resource can count daily uses. |
| Tracker | A control that shows which effects are active and how many uses remain. A spell tracker can show individual rows or group results into pools. |
| Row or pool | A row represents one result. A pool combines matching results. **Reflex +1 (2/2)** gives two uses at +1 each. |
| Lifetime | A consumable effect can be spent. A persistent effect continues while the parent rule is active. |
| Policy | The rules for when to charge a use, how many effects can be active together and what happens when the parent is disabled. |
| Record ID | A stable identifier Hero Lab uses to recognize a definition across builds. Keep it when renaming the rule. |
| Saved slot | Where Hero Lab stores a choice or value. Swapping menus can change what an existing choice means even with the same record ID. |
| Portfolio (`.por`) | A saved set of characters and their choices. |
| Rule files | The installed `.user` files supply definitions and scripts. Companion `.aug` files supply structures such as custom editors. |

See [spell trackers](trackers.md), [saved character compatibility](commands.md#saved-character-compatibility)
and [Hero Lab files](hero-lab-files.md).

## Checking a rule

A [simulator](simulator.md) runs compiled scripts on a test character
without Hero Lab. A [live probe](probe.md) checks behavior in Hero Lab
itself, such as whether a menu choice survives a save and reload.
