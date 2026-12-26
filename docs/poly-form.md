# Native PolyForm adjustments

Use [the PolyForm probe](../diagnostics/poly-form.ts) to attach Pathfinder's
existing transformation editor to a Type20 adjustment. Its race choice,
allowed abilities, spell bonuses and weapon dice come from the installed
Pathfinder data. The probe adds no dashboard character and needs no
companion structure file. It never opens stock, portfolio or report files.

```ts
import { adjustment, appendDescription, beastShape, forEach } from "type20/pf1";

const form = beastShape(3);
export default adjustment({
  id: "pCatForm", name: "Cat form test", placement: "spell",
  polyForm: form.polyForm,
  effects: [
    forEach(form.naturalAttacks, attack => [appendDescription(attack.summary)]),
  ],
});
```

`beastShape(1 | 2 | 3 | 4)` supplies a binding for one tier. Passing
`polyForm` alone gives the native behavior. The optional effects above
display the base dice on **?**. `form.races` reads the selected native race.
`form.naturalAttacks.ofKind("claws")` narrows the allowed weapon list.
Use collections from the same binding as the parent adjustment.
The compiler rejects mixing the native wrench with a profile catalog,
minion or separate input controls.

## Live regression check

1. Run `bun run install --rule diagnostics/poly-form.ts`. Save work and use
   **Ctrl+R** to reload Pathfinder. This installs **Type20-PolyForm-Probe.user**
   separately from [the production rule](beast-shape.md). Both use the same
   native adapter. The probe has separate IDs for side-by-side comparisons.
2. On a disposable human, disable other polymorph effects. Add **Adjust →
   Spell Adjustments → Type20 PolyForm - Beast Shape 1**. Choose **Cat,
   Leopard** under **New Form**. Inspect the spell effects, greyed abilities,
   equipment and DC controls. Click **Add**, then **?** on the adjustment.
3. Turn it off between comparisons. Add the other ranks the same way.
   The wrench changes the selected race. **?** lists base dice. Armory
   includes the character's modifiers.
4. Save a scratch portfolio with I and III set to Leopard and only III
   enabled. Reload, inspect III, then disable III and enable I. Check
   that only III lists rake. Disable all probes to verify restoration.

| Tier | Live check on Test | Result |
| --- | --- | --- |
| I | Leopard, applied | +2 Strength and +2 natural armor. Climb enabled, grab and pounce greyed. One 1d6 bite and two 1d3 claws. |
| II | Leopard, wrench preview | Grab and pounce enabled. Bite gained grab. No rake in the Armory. |
| III | Leopard, applied and reloaded | Bite and claws plus two 1d3 rakes. The saved selection survived Ctrl+R. |
| IV | Ankheg, applied | Large, Strength 16, Dexterity 8, Constitution 12, HP 22. One 2d6 bite with grab. Burrowing enabled and Spit Acid greyed. |

The starting human had physical scores of 10, 20 HP and AC 14. Disabling
the transformations restored those values and removed the form weapons.
The matrix samples the live behavior. It does not establish full Bestiary
coverage or prove that every native ability follows the tabletop rules.
Availability depends on the local data and sources. A form attack such as
rake still requires its combat conditions.

## How the binding works

The source is a typed adjustment record. The three named procedure references
keep their roles explicit. The compiler handles their scheduling and attaches
the native gizmo. For example, the tier I binding can be expressed as follows.

```ts
import { components, polyForm, procedure, record } from "type20/pf1";

const form = polyForm({
  source: record(components.adjustments, "pBeasShap1"),
  duration: "1 min./level",
  procedures: {
    abilities: procedure("Pha1BeaSh1"),
    modifiers: procedure("Pha2BeaSh1"),
    eligibility: procedure("Pha3BeaSh1"),
  },
});
```

For other existing entities, `gizmo(entityId, ...records)` creates a child
with optional native bootstraps. Pass native definitions directly, without
`grant(...)`. The child entity determines which components it accepts.
Type20 checks that each definition has a component and an ID, but cannot
check the rules of a custom entity. Pass it as the adjustment's `gizmo` and
use `inGizmo(owner, components.weapons)` to query its picks. Queries must
use the same owner object. A generic `call(procedure(id), "checks")`
is a normal guarded effect. Use the PolyForm binding for the native
transformation lifecycle, including setup while switched off.

The [Pathfinder adapter](../src/pf1/forms.ts) pairs a native spell adjustment
ID with three existing procedures. For a different spell family, inspect
**General → Adjustment → New (Copy)**, **Tags**, **Gizmo** and **Eval Scripts**
before configuring `polyForm(...)`. Confirm that the source uses the same
three phases, a `PolyForm` child and `PolyAllow` permissions. This adapter
does not implement arbitrary procedure families or copy extra custom logic.

| First priority | Operation for Beast Shape III |
| ---: | --- |
| 100 | Read the native `pBeasShap3` definition's allowed tag IDs and assign them to this adjustment. |
| 200 | `Pha1BeaSh3` applies allowances and limits before the native helper disables other abilities. |
| 250 | `Pha2BeaSh3` computes modifiers and handles activation. |
| 10000 | `Pha3BeaSh3` supplies the race query. The shared helper adds exclusions afterward. |

Classic rejected `pulltags` on the [uninstantiated definition](https://hlkitwiki.wolflair.com/index.php?title=Thing_Context).
The compiler reads its tag IDs and uses [dynamic assignment](https://hlkitwiki.wolflair.com/index.php?title=Pick_Context)
on the adjustment. The three procedures run even while disabled so
Pathfinder can manage the inactive wrench. Additional DSL effects keep
the adjustment's normal activation guard.

A raw hero weapon loop still reported a disabled Leopard rake at I.
The new view [iterates the gizmo's picks](https://hlkitwiki.wolflair.com/index.php?title=Other_Language_Statements)
and filters on [Helper.AllwFormAb](https://forums.wolflair.com/threads/version-10-15-of-the-pathfinder-files-for-hero-lab-is-now-available.52343/).
This produced the correct distinction between I and III without a separate
attack catalog. The [Editor inventory](editor-inventory.md) explains how
definitions, picks and containers fit together.
