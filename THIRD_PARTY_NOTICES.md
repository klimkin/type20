# Third-party notices

The [ISC license](LICENSE) covers the software contributed to Type20.
It grants no rights to third-party game books, software, trademarks,
installed data or content that users import.

## Compatibility

Type20 is an independent project for [Hero Lab Classic](https://www.wolflair.com/hero-lab-classic/)
by Lone Wolf Development and Pathfinder First Edition by Paizo.
Neither company sponsors or endorses this project. Product names,
record identifiers, tags and field names identify the systems and
interfaces the compiler works with.

The [rules](rules/) and [examples](examples/) demonstrate game mechanics.
They require the relevant Pathfinder data in Hero Lab for play. Availability
of individual records depends on the installed packages. Consult the game
rules for the complete descriptions.

## Community references

ShadowChemosh's [Pathfinder Community Pack](https://github.com/shadowchemosh/HL-Pack-Pathfinder/tree/3fa54ed44906e08fd0559cedc85a0ef0e6ccf26e)
informed the [adjustment examples](examples/adjustments.ts),
[flanking modifier](examples/flanking.ts) and [Beast Shape](rules/beast-shape.ts).
These TypeScript implementations use Type20's own records. The pack is
neither bundled nor required. See the [adjustment guide](docs/adjustments.md)
for the specific reference and differences.

## Development dependencies

[Bun](https://bun.sh/), [fast-check](https://github.com/dubzzz/fast-check)
and [saxes](https://github.com/lddubeau/saxes) are distributed separately
under their own licenses. The [manifest](package.json) and [lockfile](bun.lock)
identify the packages used to build and test Type20.
