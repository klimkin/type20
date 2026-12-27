# Native Pathfinder name sources

The name-table tests use IDs from the installed Pathfinder data and its
Editor Thing export, checked on December 27, 2026. The installation is
Hero Lab Classic 8.9h with Pathfinder 14.19. No extracted records,
descriptions or script bodies are committed.

| Tests | Independent local source |
| --- | --- |
| Fourteen fighter weapon groups | Literal `wFtrGroup.*` references in `C:/ProgramData/Hero Lab/data/pathfinder/data.hlz` |
| Seventeen natural attacks | `dist/Type20-Editor-Things.htm` and `Type20-Thing-IDs.txt` |
| Enhancement and competence bonus macros | Literal native calls in `data.hlz` |
| Resistance, morale, insight, dodge and luck program bonuses | The live macro parsing trial below, with field IDs shared by ordinary DSL additions |
| Five energy resistance IDs | The Editor Thing export and ID list |
| Three ability types, eight kinds and two display styles | Literal `AbilType.*`, `SpecType.*` and `LvNameApp.*` references in `data.hlz` |
| Four movement modes, four ranged senses and ten maneuvers | The Editor Thing export and ID list |

The [tests](../test/native-names.test.ts) retain only the expected IDs and
exercise the DSL builders or compiler output that uses each mapping.

## Pending sources

The seventeen damage-die tags still need an independent native source.
Their IDs were not present literally in the readable `data.hlz`, installed
`.user` files or Editor Thing export. The installed `.stock` portfolios
contained saved fields and references, but no tag elements.

## Macro parsing trial

On December 27, 2026, Hero Lab Classic 8.9h with Pathfinder 14.19 rejected
temporary program-bonus scripts using `resistancebonus`, `moralebonus`,
`insightbonus`, `dodgebonus` and `luckbonus` on `svWill`. Each produced
“Unspecified error parsing script”. The `enhancementbonus` and
`competencebonus` forms compiled successfully.

The five rejected names have been removed from generated programs.
Resistance now uses `svResist`, morale `BonMorale`, insight `BonInsight`
and luck `BonLuck` through `applybonus`. Dodge adds to `tACDodge` on
Armor Class. These fields share their definitions with ordinary DSL
bonuses. Ability and skill bonus-item presets reject resistance and
dodge unless the author supplies an explicit application callback to
the appropriate target. The simulator continues to reject the nonexistent
macro names.

The follow-up AAA Fixed spell adjustment used all seven program bonuses
at PreLevel/11000 on a blank, unsaved hero with every score at 10.
Enhancement, competence, resistance, morale, insight and luck added
1, 2, 3, 4, 5 and 7 to Will respectively. Dodge added 6 to Armor Class.
Classic displayed Will +22, AC 16, touch 16 and flat-footed AC 10.
Switching the adjustment off restored Will +0 and AC/touch/flat-footed
10/10/10. The [program tests](../test/program.test.ts) replay these totals.
