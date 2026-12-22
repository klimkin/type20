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

The supported editors have up to three choices. Ability enhancement also grants one skill selection per two points of Intelligence enhancement. The editor, cost calculation, validation and equipped bonuses use the same indexed fields. The form ID determines its template, layout, panel and companion entity.

