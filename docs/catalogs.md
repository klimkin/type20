# Pathfinder catalogs

```powershell
bun run build:catalogs
```

| Generated file | Contents |
| --- | --- |

## Author a record

```ts
import { catalog, records, wondrousItem } from "type20/pf1";

export default catalog({
  name: "Field gear",
  records: [
    wondrousItem({
      id: "ioTrail", name: "Trail gloves", slot: "hands", cost: 400,
      equipped: [{ skill: records.survival, bonus: "competence", amount: 2 }],
    }),
  ],
});
```

A catalog groups definitions with different component sets in one file. An item can reference installed picks through typed records. The compiler supplies the equipment check and evaluation timing. Use `sources` for book restrictions and `replaces` to supersede a native record.

## Catalog programs

Import `program` from `type20/pf1` or `type20/core`. A program describes what Hero Lab should do during an evaluation. TypeScript builds it once. Hero Lab reads the current values every time the character changes.

```ts
import { adjustment, catalog, feat, program as p } from "type20/pf1";

const amount = p.select(p.atLeast(p.totalLevels, 8), 2, 1);
const ward = p.modify("bonus", "BonResist", p.child("svFort"), amount);
const programs = [p.on("checks", [ward])];

const training = feat({
  id: "fTraining", name: "Training", requirements: [], programs,
});
export default [
  catalog({ name: "Training", records: [training] }),
  adjustment({ id: "pWard", name: "Ward", programs }),
];
```

An adjustment inherits its activation and input guards. A feat or race can run the same program directly. Put the effect in a wondrous item's `equipped` array to apply it only while worn.

| Building block | How to use it |
| --- | --- |
| Expressions | Combine `sum`, `multiply`, `divide`, `select` and comparisons. Use `format` and `signed` for text. |
| Effects | Compose `set`, `increase`, `modify`, `when`, `cases` and `forEachPick`. Schedule them with `on`. |
| State | Bind the saved `state.index`, `state.notes`, `state.choice(i)` or `state.skill(i)` to controls. Recompute `state.value()` and `state.text()` during evaluation. |
| Forms | Supply an `editor` with rows of controls. Use `repeat` for one-based slots, anchor a row to an earlier control and reuse a predicate in `visibility`. |
| Validation | Each `requireThat` is mandatory. Any passing test satisfies one `prerequisite` or `validate`. Use `required` with exemptions for dependent picks and `distinct` for pairwise checks. |
| Procedures | Use `procedure` for a shared calculation and include its `definition` in the catalog. Use `callable` for a procedure already supplied by Hero Lab. |

```ts
const price = p.procedure("priceUnits", { units: "number", cost: "number" },
  ({ units, cost }) => [p.set(cost, p.multiply(units, 250))]);

const pricing = p.on("level", [
  price.invoke({ units: p.state.index }),
  p.set(p.state.cost, price.parameters.cost),
]);
```

Hero Lab shares parameters by variable name. The compiler declares them in the procedure and caller, reuses declarations on repeated calls and allocates scratch names per script. Assign inputs on each call and write outputs on every return path. The compiler checks field types and slot ranges. The author still needs to select fields and components supported by the target record in Hero Lab.

The [program tests](../test/program.test.ts) include a two-choice item with linear pricing, a form with a dependent picker and a procedure called twice with different inputs.

## Reference catalogs

### Record builders

| Declaration | What the compiler handles |
| --- | --- |
| `wondrousItem`, `deity`, `animalTrick` | Gear slots, equipped bonuses, channel dice, domains, weapon proficiencies and feat requirements |
| `creatureSubtype`, `monster`, `innate` | Shared racial abilities, repeated tags on one attack, spell-like abilities and progression by hit dice |
| `animalCompanion`, `feat` | Level tables, conditional grants, master prerequisites and skill situations before companion level calculation |
| `inheritedTemplate` | Damage reduction thresholds, saves, familiar and master updates, prerequisite exceptions |
| `thrownAttack`, `casterLevelManeuvers` | A spell-granted attack, attribute and weapon menus, maneuver adjustments and selected weapon damage |
| `conferredChecks` | Signed modifiers, concentration checks, situational notes and spell resistance checks after class initialization |
| `equipmentOccupancy`, `stance` | Stale equipment tags, level progression, duration and mutually exclusive activations |

The builders cover the patterns exercised here. A deity accepts the verified LE and CE aliases or an explicit native alignment tag ID. A creature size accepts `"medium"` or a native size tag such as `{ id: "Medium0" }`. Type20 checks the format of references used in scripts. Hero Lab resolves records from installed data.

### Custom item editors

`bonusItems` groups editors that share slot names, weights, ring handling and warning text. Each editor specifies its target, bonus choices or range, pricing, caster level, naming and preferred slots. Using the same check procedure ID with the same slot policy shares the procedure. Conflicting policies fail the build.

The bonus-item preset supports one to three targets. It reserves the fourth saved choice for the item slot. The example specifies the bonus kind, pricing formula, naming groups and an optional rank policy that grants one skill selection per two points of Intelligence enhancement. The editor and validation share the rank thresholds. The preset accepts a custom target, effect, price formula and layout. The form ID determines its template, layout, panel and companion entity.

