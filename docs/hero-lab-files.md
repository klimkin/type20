# Hero Lab files

What the files around a Pathfinder installation hold, whether they can be read, and what Type20 can use them for.

These findings come from one installation of Hero Lab Classic (64-bit) with Pathfinder 14.19, examined on 22 December 2026. The game data lives in `C:\ProgramData\Hero Lab\data\pathfinder`. Treat that folder as read-only, apart from installing your own `.user` and `.aug` files.

Each finding is one of these:

- **Confirmed:** seen in the file itself, in Hero Lab, or in the Authoring Kit where stated.
- **Estimate:** counted by searching text, so the number depends on the search pattern.
- **Guess:** the most likely explanation, not verified.

## Summary

| File | Holds | Readable | Use for Type20 |
| --- | --- | --- | --- |
| `.user`, `.aug` | Added records and structures | Yes, XML | The output format, and examples of real rules |
| `.stock` | Ready-made characters and monsters | Yes, ZIP | Reference stat blocks |
| `.por` | A saved portfolio | Yes, ZIP | Checking what a rule saves |
| `data.hlz` | Compiled data, including script source | Mostly, as text | Looking up fields, tags and native behavior |
| `core.hlz` to `core19.hlz` | Other compiled data | No | None |
| `.pkg` | Packaged game content | No | None |
| `timing.xml` | Script names and execution order | Yes, XML | Choosing a phase and priority, finding some IDs |
| Report Thing Details | Record IDs and descriptions | Yes, HTML | Checking whether an ID exists |
| `HeroLab.log` | Hero Lab's internal errors | Yes, text | None so far |
| `output/herolab.log` | Type20 Check readings | Yes, JSON lines | Verifying a live reload |

No file found so far gives a complete schema: which fields each kind of record has, with their types and allowed values.

## Files you can write

### `.user` and `.aug`

Confirmed. Both are plain XML. A `.user` file holds data such as things and their scripts. An `.aug` file holds structures such as entities. Type20 generates both. See [how the DSL works](dsl.md).

The 15 `.user` files here are user and community additions. One of the three `.aug` files, `styles_ui.aug`, defines interface styles, and its origin was not checked. The Authoring Kit lists `.1st`, `.core`, `.str` and `.dat` as source files for a game system, but none are installed for Pathfinder.

### `.por`

Confirmed on one portfolio. It is a ZIP archive with this layout:

| Entry | Content |
| --- | --- |
| `index.xml` | Game version, characters and paths to their stat blocks |
| `herolab/portfolio.xml` | Portfolio settings |
| `herolab/lead1.xml` | The first hero's saved picks and field values |
| `statblocks_html`, `statblocks_text`, `statblocks_xml` | The finished stat block in three formats |

A portfolio stores the choices and saved values of a hero. It does not contain the rules behind them. Work on a copy, and keep portfolios out of the repository.

## Files that ship with the game data

### `.stock`

Confirmed. The folder has 304 `.stock` files. They are ZIP archives laid out much like portfolios and hold 6,682 XML stat blocks for ready-made characters and monsters, plus images. They contain no rule definitions or scripts.

`herolab/portfolio.xml` pairs some record IDs with names. Coverage is thin: it named 71 of the 674 IDs in the Thing Details export that look like weapons by prefix.

Hero Lab computed each stat block when the character was saved. The first Bestiary archive was saved with Pathfinder 14.11, not the installed 14.19, so a difference from current results is not automatically an error. [Property testing](property-testing.md#extending-coverage) explains why stock characters are not test fixtures yet.

### `data.hlz`

Confirmed. The Authoring Kit describes `.hlz` files as compiled files that Hero Lab uses at run time. `data.hlz` is a 79 MB binary file, but about 95% of a sample from its middle is printable text. Any text search over its bytes can read it.

It includes script source with the original comments, descriptions, field names, tags and names of shared procedures.

| Content | Amount | Basis |
| --- | --- | --- |
| Labels for `eval` scripts | About 29,700 | Estimate |
| Labels for `evalrule` scripts | About 1,300 | Estimate |
| Distinct fields named in scripts | About 2,300 | Estimate |
| Distinct tags | 5,300 to 7,700, in 520 to 680 groups | Estimate, from two search patterns |
| Fields with a `finalize` script | 391 | Confirmed count of labels |

Three limits matter:

- **It is not purely official.** Hero Lab rebuilds it when the data is compiled, and it includes installed `.user` files. Type20's own `pT20Check` appears in it. Check where a record comes from before calling it native.
- **It has no explicit schema.** We found no table linking ID, name and kind, or listing the fields of each kind. Usage in scripts gives hints only.
- **Absence proves little.** Some valid tags never occur in a script.

Use it to check whether Hero Lab already implements a mechanic before writing one. Keen is the example: the script for `wCrit` reads `Helper.Keen` and doubles the range itself, so a rule only assigns the tag. A [live trial](property-testing.md#live-calibration) confirmed that. The [field checks](property-testing.md#compiler-checks) cover fields whose text is finalized late.

### `core.hlz` to `core19.hlz`

There are 19 of these files: `core.hlz` and `core2.hlz` to `core19.hlz`. Only 9% to 14% of a sample from each is printable, and no useful text was found in the two examined closely, `core.hlz` and `core10.hlz`.

Guess: the content is encoded on purpose, because one filler byte repeats throughout those two. What they hold is unknown. They were left closed.

### `.pkg`

There are 192 `.pkg` files, all starting with the bytes `KPWL`. The Authoring Kit calls them package files.

Guess: they are encrypted. The larger ones sampled look like random data, and a search of two, `AdvClass.pkg` and `AdventurersGuide.pkg`, found no ordinary compressed stream. By their names, they hold official books and adventure paths. Another 37 are only 192 bytes long and are probably placeholders. They were left closed.

## Reports that Hero Lab generates

### `timing.xml`

Confirmed. Hero Lab writes this report to the game data folder whenever it compiles the data files. **Develop → View Timing Report** opens it. It has the names of scripts, their phase and priority, and their declared order, but no script code.

Many entries have the form `Thing <id>: <script name>`, which makes the report a readable source of record IDs. For example, `ioCiPers` appears as `Thing ioCiPers: Circlet of persuasion`. That text is the script's name, not necessarily the record's. The report omits records without a named script and includes scripts from installed `.user` files.

`unused.xml`, next to it, lists unused styles and resources.

### Report Thing Details

Confirmed. **Develop → Report Thing Details** saves an HTML table for every loaded record. The export used here had 50,418 unique IDs and took about 54 MB. Its three columns are the ID, the raw description and the formatted description.

It has no name, kind, source, tags or fields, and 6,338 records had an empty description. Use it to check that an ID exists. A prefix such as `w` or `sk` only suggests the kind.

Save exports under `dist/`, which Git ignores.

## Logs

### `HeroLab.log`

Confirmed. Hero Lab's own log is `C:\ProgramData\Hero Lab\HeroLab.log`. It lists internal errors with source file and line numbers. Output from the `debug` statement did not appear in it. The log is replaced at some point, probably when Hero Lab starts.

The Authoring Kit documents only the Debug Output window for `debug`. Open it with **Develop → Floating Info Windows → Show Debug Output**. Right-click to copy its text. It keeps a limited amount: one long listing left about 21,000 characters, with both ends missing.

### `output/herolab.log`

Confirmed. This is Type20's log, not Hero Lab's. The Type20 Check probe writes its state to the **Source** field on the character sheet. [`tools/herolab-log.mjs`](../tools/herolab-log.mjs) reads that field and appends each change as a line of JSON. See [verify a live reload](../README.md#verify-a-live-reload) for how to run it.

It records only this probe's load flags and checkbox state. It is not a general trace of a rule.

## What stays out of the repository

Do not commit or upload Hero Lab's own scripts, descriptions, stock characters or exports. Short names and IDs are fine. Do not try to decode the `core` files or `.pkg` files.
