# Hero Lab files

Type20 builds files without an installed game. To use them in Hero Lab
Classic for Pathfinder, follow the [installation guide](install.md).
The observations below come from Pathfinder 14.19 on Windows.

## Rules and portfolios

| File | Purpose | How to use it |
| --- | --- | --- |
| `.user` | XML records, evaluations and procedures | Compile a rule or [round-trip your own file](import.md). |
| `.aug` | XML structures such as custom editor entities | Keep the generated companion with its matching data file. |
| `.por` | A saved portfolio with hero choices, settings and stat blocks | Test changes on a copy. Keep the original outside Git. |
| `.stock` | Ready-made characters and creatures | Treat the stat blocks as historical results. The installed game may have changed since they were saved. |
| `.hlz`, `.pkg` | Compiled data and game packages maintained by Hero Lab | Leave these files in place. Neither building nor testing Type20 requires them. |

Portfolios preserve selected records and values. To reopen one reliably,
keep the associated rule files and their IDs stable. A saved stat block
alone cannot reconstruct a rule. See the [saved layout check](commands.md)
and [limits of stock character comparisons](property-testing.md#extending-coverage).

## Inspect an installed record

Use **Develop → Report Thing Details** to check a record ID. The HTML
report contains IDs and descriptions. An ID prefix alone cannot establish
a record's kind. Confirm the component set in the [Editor](editor-inventory.md).

Use **Develop → View Timing Report** to inspect `timing.xml`. The report
shows script names, phases, priorities and declared ordering. It includes
installed custom records and can omit records without named scripts.
Check a rule on a disposable hero when timing affects its behavior.
For example, the [Keen trial](property-testing.md#live-calibration) shows
why the compiler can leave threat-range calculation to Hero Lab.

## Debug a reload

Use **Develop → Floating Info Windows → Show Debug Output** for script
messages. Hero Lab's own `HeroLab.log` records internal errors separately.
The [Type20 reload diagnostic](probe.md#verify-a-live-reload) writes
only the probe's load flags and checkbox state to `output/herolab.log`.

Keep reports in the ignored `dist/` directory. Share a minimal rule and
the observed values instead of a portfolio, report or installed game file.
