# Adjustment storage trials

## 1. Persistence

On Classic 8.9h with Pathfinder 14.19, **Show Debug Fields** on Harrowing
showed 100 fields. The list ended in prerequisite fields. There were no
`usrChosen*`, `usrIndex` or `usrArray` fields like those on other component
sets. The label **User Value** mapped to `abUserVal`.

Run `bun run install --rule examples/storage.ts`. In a disposable portfolio
add **Other Adjustments → Type20 Storage**. Enable it, then disable it
before saving a copy and pressing Ctrl+R. Classic enabled the new pick on
add even with a zero default. The probe does not write while off or loading.
The title reports string lengths followed by numeric values.

| Field | Enabled | Disabled | Disabled after reload |
| --- | ---: | ---: | ---: |
| Notes | 64 | 64 | 64 |
| CustDesc | 48 | 0 | 0 |
| abText2 | 24 | 0 | 0 |
| abUserVal | 7 | 7 | 7 |
| pAdjust | 5 | 5 | 5 |
| pMode | 3 | 3 | 3 |

These are observed values, not upper bounds. Reserve storage only on a
pick owned by the rule. Keep Source and Duration available to the user.
Do not overwrite unrelated Notes. Keep calculated labels in transient fields.

## 2. Parent-bound controls

