# Reading native Hero Lab race definitions

The [Native Race Probe](../examples/native-race.ts) reads an installed race while
the test character stays human. Its menu stores a display name, a stable selection
key and a native race ID. It has no dependency on the Type20 Bestiary catalog.

## Run the probe

1. Run `bun run install --rule examples/native-race.ts`. The example uses Pathfinder
   Bestiary and Bestiary 3 race IDs. Check availability before using it on another
   installation. A missing definition can cause a script error.
2. Save before reloading Pathfinder with Ctrl+R. On a disposable human add
   **Adjust → Spell Adjustments → Native Race Probe**.
3. Select a form, check the adjustment and click **?**. Read **Additional Info**.
   A title starting with **Pounce** means the race links directly to that ability.
   The probe never grants the ability.
4. Compare the choices below. Disable the adjustment. The extra details should clear
   and the selection should remain.

## Observed on Test

Hero Lab Classic 8.9h with Pathfinder 14.19 returned these values. The last column
comes from the corresponding installed Bestiary `.stock` text statblocks.

| Selection | Definition | Native type and size | Land speed | Examples of direct links | Details absent from the queried child tags |
| --- | --- | --- | ---: | --- | --- |
| Dire Tiger | `rmDiTiger` | Large animal | 40 | Bite, claw, grab, pounce, rake, scent | Two claws, 2d4 each |
| Leopard | `rmLeopard` | Medium animal | 30 | Bite, claw, climb, grab, pounce, rake, scent | Two claws, 1d3 each, climb 20 |
| Eagle | `rmEagle` | Small animal | 10 | Bite, fly, talon | Two talons, 1d4 each, fly 80 (average) |
| Dragonne | `rDragonne` | Large magical beast | 40 | Bite, claw, fly, pounce, roar | Fly 30 (poor) |
| Shark | `rmSharkLg` | Large animal | 0 | Aquatic subtype, bite, swim | Swim 60 |

The native fields `rReach` and `rSpace` can contain a default marker of -1.
Dragonne returned an explicit reach of 10 feet and Shark returned 5. The direct
links can include feats and languages. They can also miss abilities supplied by a
creature type. Eagle's stock entry includes low-light vision and its direct
`raLowLight` check was false. The disabled probe's saved text statblock matched
the baseline byte for byte.

## Claw damage and count

In **Editor → Race → Race → New (Copy) → Natural Attacks → Edit**, open
**Tags** on the Claw row. Both races attach tags to the same `wClaw` weapon.

| Editor race | Tags on the Claw bootstrap | Live weapon on the stock creature |
| --- | --- | --- |
| Tiger, Dire (`rmDiTiger`) | `Helper.NatPrimary`, `Value.2`, `wMain.2d4` | 2 claws, 2d4 each |
| Cat, Leopard (`rmLeopard`) | `Value.2`, `wMain.1d3` | 2 claws, 1d3 each |

On a human, both definitions linked to `wClaw`. The linked thing returned
empty `wMain` and `Value` groups and a numeric maximum of zero. Filtering the
bootstrap loop by `thingid.wClaw` found the claw. Adding the expected damage
or count tag to that filter found nothing. Zero here means the lookup did
not supply a count. It cannot tell us how many attacks the form grants.

To repeat the comparison, add the same probe to disposable copies of the
two stock creatures. The **Hero claw** row reads each actual `wClaw` pick
on the active character. `tagIds(claw, "wMain")` returns a tag such as
`wMain.2d4`. `tagMax(claw, "Value")` returns the number 2 for both creatures.
The dice are base dice before damage bonuses. On the Leopard, selecting
Dire Tiger changed **Selected race** to `rmDiTiger` while **Hero claw**
still showed `wMain.1d3`. A human with no claw has no **Hero claw** row.

This makes the probe useful for checking the attack catalog against stock
creatures. Reading the caster's weapons cannot supply a prospective form's
attacks for Beast Shape.

## How to use this in a rule

```ts
const tiger = definition("rmDiTiger", "BaseRace");
const speed = definitionValue(tiger, "rSpeed");
const showPounce = when(hasBootstrap(tiger, "raPounce"), title(nameOf(tiger)));
```

A definition is a read-only reference. `definitionValue` can supply a numeric
expression and `hasBootstrap` can gate an effect. `forEachBootstrap` iterates the
directly linked things. `idOf`, `tagIds` and `nameOf` produce labels. Use
`appendDescription` to show a result on the adjustment.

Classic accepted [fixed lookups](https://hlkitwiki.wolflair.com/index.php?title=State_Context)
for [fields, tags and direct links](https://hlkitwiki.wolflair.com/index.php?title=Thing_Context).
It rejected a bootstrap loop directly over `state.thing[id]`. The compiler first
[locates the matching thing by component and ID](https://hlkitwiki.wolflair.com/index.php?title=Other_Language_Statements)
and then loops over that thing's bootstraps. The unfiltered `BaseRace` adjustment
menu offered only Human on Test. Filtering it to the five IDs gave an empty menu,
even with `pUsePicks` explicitly set to zero. Type20's existing profile menu
successfully selected all five references.

The linked things returned empty `wMain`, `Value` and `Maneuver` groups in this
test. The [Pathfinder authoring forum](https://forums.wolflair.com/threads/detecting-bootstraps-associated-with-a-choice.14133/)
also describes the distinction between direct links, inherited abilities and
values attached to a link.

For Beast Shape, keep eligibility and spell limits in the rule. Use native IDs
for lookups and validate them against the installed stock records. Retain a
source for attack dice and counts, secondary speeds, maneuverability, inherited
powers and default reach. Before replacing the production catalog, check all
IDs against supported installations and compare evaluation time with the
current generated profiles.
