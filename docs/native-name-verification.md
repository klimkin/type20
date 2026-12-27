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

The resistance, morale, insight, dodge and luck bonus macro names also
need a native source. They were not found as literal calls in native
scripts, installed `.user` files or the installed Authoring Kit HTML.
These five names and the damage tags have no name-table assertions yet.
