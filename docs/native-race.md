# Reading native Hero Lab race definitions

## Browse installed races

The [Race Browser](../diagnostics/race-menu.ts) uses Hero Lab's own definitions.
A new race can appear after Pathfinder reloads if it matches the query and
Hero Lab makes it available. The menu needs no Type20 catalog entry.

```ts
import { chooseRace, creatureTypes } from "type20/pf1";

const race = chooseRace({
  types: [creatureTypes.animal, creatureTypes.magicalBeast],
  sizes: ["small", "medium", "large"],
});
```

Put `race.input` in the adjustment's `inputs`. Use `race.name`, `race.speed`,
`race.hasPounce` and `race.forEachLink` just as with a fixed `raceDefinition`.
Use `race.is("rmCheetah")` or pass a race reference from
`record(components.races, "rmCheetah")`. The string comparison works even
when the race is absent. The underlying `chooseDefinition`
works for other components. Its query accepts any tag within each group,
requires every supplied group, and rejects any excluded tag.

1. Run `bun run install --rule diagnostics/race-menu.ts` to install the native probe.
2. Save before pressing Ctrl+R. On a disposable human add **Adjust → Spell
   Adjustments → Race Browser**. Pick a creature while the adjustment is off.
3. Enable it and click **?**. **Matching definitions** counts a separate traversal
   of the same query. Source settings can further restrict menu availability.
   The probe does not determine Beast Shape eligibility.
4. Compare **Linked** rows with any **Hero attack** rows. Empty brackets mean
   the linked definition didn't expose that value. A human with no natural
   weapons should have no **Hero attack** rows.

On Test, Classic counted 296 definitions for this query. Excluding companions
removed Small Cheetah (`anCheetah`) while retaining Medium Cat, Cheetah
(`rmCheetah`, 50 ft.). Hero Lab listed Cat, Firepelt Cougar as a Medium animal
with a speed of 30 ft., pounce, grab, climb, bite, claw and rake.

Type20 uses Hero Lab's runtime contexts for creature data. The probe never
opens portfolio or stock archives, and missing values stay unknown.

## Read an evaluated creature

The [Race Actor probe](../diagnostics/race-actor.ts) adds a
[Hero Lab minion](https://hlkitwiki.wolflair.com/index.php?title=Minions_and_Masters).
This gives the creature its own race, weapons, abilities and evaluation cycle
while the caster keeps their own picks. The actor appears in the dashboard
when the adjustment is added. Unchecking the adjustment hides its readout.
The actor stays in the portfolio and keeps its race across save and reload.
It can also produce its own validation messages.

1. Run `bun run install --rule diagnostics/race-actor.ts`. The bundled examples
   require Leopard, Dire Tiger and Eagle. Save your work and reload Pathfinder.
2. On a disposable human add **Adjust → Spell Adjustments → Race Actor - Leopard**.
   Check it and click **?** to see the fixed actor's results.
3. Add **Race Actor - Choose**. Select its dashboard entry and use
   **Background → Race** to pick **Tiger, Dire**. Return to the human and
   inspect **?** on the checked adjustment.
4. Change the editable actor to **Thunderbird** and inspect the human's
   readout again. This change needs no Type20 build or Pathfinder reload.

```ts
import { adjustment, appendDescription, forEach, join, nameOf, numberText, raceActor } from "type20/pf1";

const actor = raceActor("mExample");
const probe = adjustment({
  id: "pExample", name: "Inspect a creature", minion: actor.minion,
  effects: [
    forEach(actor.naturalAttacks, attack => [appendDescription(attack.summary)]),
    forEach(actor.racialAbilities, ability => [appendDescription(nameOf(ability))]),
    ...actor.forEachMovement((mode, speed) => [
      appendDescription(join(mode, " ", numberText(speed), " ft.")),
    ]),
  ],
});
```

Pass a second argument such as `"rmLeopard"` to fix the race at build time.
The compiler puts the race bootstrap and `Hero.FixedRace` tag on the minion.
The installed Pathfinder guide documents this under Hirelings/Minions in
`authoring/pathfinderedittabs.htm`. For an editable actor the compiler omits
both. The actor's own race chooser is independent of `chooseRace` on the
caster. Hero Lab's [evaluation scripts cannot add arbitrary picks](https://forums.wolflair.com/threads/adding-usrchosen1-to-gear-cyberware.61577/).
[Conditional bootstraps](https://forums.wolflair.com/threads/looking-for-help-with-bootstrapping.63450/)
require the candidate IDs in advance.

### Results on the human Test

| Actor | Live natural weapons, base dice | Other movement | Examples of racial abilities |
| --- | --- | --- | --- |
| Fixed Leopard | Bite 1d6, two claws 1d3, two rakes 1d3 | Climb 20 ft. | Grab, low-light vision, pounce, scent |
| Editable Dire Tiger | Bite 2d6, two claws 2d4, two rakes 2d4 | None displayed | Grab, low-light vision, pounce, scent |
| Same actor changed to Thunderbird | Bite 2d8, two claws 2d6 | Fly 120 ft. | Storm Aura, Stormsight, Thunderbolt |

The two cats retained their results through Ctrl+R. Leopard's climb value was
zero at PreLevel and 20 at Final, so descriptions on adjustments with a minion
run at Final. The probe shows positive climb, fly, swim and burrow values.
With Beast Shape I active on Test, the caster's two 1d3 claws appeared separately
from Thunderbird's two 2d6 claws.

The list reports racial ability picks. Thunderbird had two Darkvision entries.
Thunderbolt appeared as a racial ability, outside the natural weapon list.
Treat these observations as input for spell rules. A listed ability or a
conditional attack such as rake still needs a separate eligibility check.

## Compare five fixed definitions

The [Native Race Probe](../diagnostics/native-race.ts) reads an installed race while
the test character stays human. Its menu stores a display name, a stable selection
key and a native race ID.

## Run the probe

1. Run `bun run install --rule diagnostics/native-race.ts`. The example uses Pathfinder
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

The probe hides default reach and space when Hero Lab supplies the marker -1.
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

## Compare the selected race with the active character

Add the probe to a disposable copy of a stock creature. **Hero attack** rows
show the active character's natural weapons. **Selected race** starts the
separate list of direct links from the race in the menu.

| Active character | Selected race | Hero attack rows observed in Classic |
| --- | --- | --- |
| Human Test | Dire Tiger | None |
| Test using Beast Shape I (Leopard) | Dire Tiger | Bite x1 (1d6), Claw x2 (1d3) |
| Stock Dire Tiger | Dire Tiger | Bite x1 (2d6), Claw x2 (2d4), Rake x2 (2d4) |
| Stock Leopard | Leopard | Bite x1 (1d6), Claw x2 (1d3), Rake x2 (1d3) |

Rake requires its own conditions. The rows describe the weapons that exist
on the character. They do not say which ones are legal in a particular round.

## How to use this in a rule

```ts
import { appendDescription, forEach, hero, raceDefinition, title, when } from "type20/pf1";

const tiger = raceDefinition("rmDiTiger");
const showPounce = when(tiger.hasPounce, title(tiger.name));
const hasClaws = tiger.hasNaturalAttack("claws");

const listAttacks = forEach(hero.naturalAttacks, attack => [
  appendDescription(attack.summary),
]);
```

A race definition can answer whether it links directly to claws. Read
[the hero's natural attacks](adjustments.md#natural-attacks) or an attached
actor's natural attacks for counts and base dice. Use `race.forEachLink`
to inspect the names and IDs of direct links without adding a creature.

## Switch an actor from Adjust

Add **Race Actor - Picker** from Spell Adjustments on the human. Choose a
race on that row, enable the adjustment and inspect **?**. Change the choice
without leaving Adjust. The same dashboard character changes race. Saving
and reloading the test portfolio preserved the Dire Tiger selection.

```ts
import { chooseRaceActor } from "type20/pf1";

const actor = chooseRaceActor("mT20Pick", ["rmLeopard", "rmDiTiger", "rmEagle"], ["climb", "fly"]);
```

Pass `actor.inputs` and `actor.minion` to the adjustment. The compiler uses
the same IDs for the native picker and the actor's conditional bootstraps.
A new race requires a rebuild here. The open-ended Race Browser above and
the editable actor's Background menu can discover new races without a build.

The live picker matched the two separate cat actors above. Eagle had one
1d4 bite, two 1d4 talons and 80 ft. flight. Test stayed human at 20 HP and
AC 14. Two caveats limit this approach to experiments.

- The actor remains visible. Setting its [combatant flag](https://hlkitwiki.wolflair.com/index.php?title=Hero_Context)
  to zero left its dashboard entry in place. The [minion element](https://hlkitwiki.wolflair.com/index.php?title=Thing_Element_%28Data%29)
  has no documented per-actor visibility option.
- Inactive races still contributed values to shared movement picks. Before
  cleanup even Dire Tiger could climb 20 ft. and fly 80 ft. The third argument
  lists movement modes to clear on the actor when the selected race has no
  direct link to them. This also corrected the actor's Special tab and skills.
  Use this only for direct links with one speed per mode across the choices.
  It cannot distinguish two different flight speeds or infer inherited modes.
  Other shared abilities may need separate checks.

## Hero Lab implementation

The Pathfinder library reads the weapon's [tag names](https://hlkitwiki.wolflair.com/index.php?title=Pick_Context)
for `wMain` to display dice and the numeric maximum of `Value` for count.
A single weapon without a multiplicity tag counts as one. This fallback
applies only inside the loop over the hero's existing natural weapons.

Classic accepted [fixed lookups](https://hlkitwiki.wolflair.com/index.php?title=State_Context)
for [fields, tags and direct links](https://hlkitwiki.wolflair.com/index.php?title=Thing_Context).
It rejected a bootstrap loop directly over `state.thing[id]`. The compiler first
[locates the matching thing by component and ID](https://hlkitwiki.wolflair.com/index.php?title=Other_Language_Statements)
and then loops over that thing's bootstraps. For a menu selection, Classic
accepts a bootstrap loop directly over the chosen thing. Static candidate
fields alone gave an empty filtered menu. An unguarded PreLevel evaluation
at priority 11000 setting `pUsePicks` to zero and `pCandExpr` to the query
made the picker work even while the adjustment was disabled.

The linked things returned empty `wMain`, `Value` and `Maneuver` groups in this
test. The [Pathfinder authoring forum](https://forums.wolflair.com/threads/detecting-bootstraps-associated-with-a-choice.14133/)
also describes the distinction between direct links, inherited abilities and
values attached to a link.

For example, the definition of Leopard linked to bite, claw and rake, all
with empty dice and counts. The [bootstrap's autotags](https://hlkitwiki.wolflair.com/index.php?title=Bootstrap_Element_%28Data%29)
are applied when Hero Lab adds the weapon to a character. We found no
definition-only accessor for these per-race values. Use the browser to
discover links. [Native PolyForm](poly-form.md) can evaluate the chosen race
inside an adjustment without a dashboard actor. The production
[Beast Shape rule](beast-shape.md) uses this approach at all four ranks.
