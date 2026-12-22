# Beast Shape

This page describes the catalog rule. The separate [native PolyForm probe](poly-form.md) uses the installed Pathfinder race picker and spell procedures.

## Use it in Hero Lab Classic

Run `bun run install --rule rules/beast-shape.ts` from the project root to install
just this rule. The default `bun run build` also generates
`output/Type20-Beast-Shape.user`. All four adjustments share that file. It replaces
the earlier sample and keeps its saved choices. No companion `.aug` is required.

1. Save the portfolio before reloading Pathfinder with **Ctrl+R**.
2. Under **Adjust → Spell Adjustments**, add **Beast Shape I**, **II**, **III** or **IV**.
   Each tier can be added once. Use the menu on the adjustment to choose the form.
3. Turn off other polymorphs, then check the adjustment. The four Type20 adjustments
   share an exclusion group. If several are checked, only one applies. Other packages
   may handle their own polymorphs separately.
4. Inspect attacks on **Weapons** and read granted powers on **Special**. Switch the
   menu to change forms. Uncheck the adjustment when the spell ends.

| Spell | Animals | Magical beasts | Menu choices |
| --- | --- | --- | ---: |
| I | Small to Medium | None | 50 |
| II | Tiny to Large | None | 128 |
| III | Diminutive to Huge | Small to Medium | 199 |
| IV | Diminutive to Huge | Tiny to Large | 263 |

The menus are cumulative. Spell level also controls what a form grants. For example,
Leopard gains pounce at II and rake at III. Eagle flies 30 feet at I and 80 feet at III.
See the [spell text](https://legacy.aonprd.com/coreRuleBook/spells/beastShape.html)
and the [tier definitions](../rules/beast-shape.ts).

## What to track at the table

The adjustment applies physical modifiers, size, base movement, reach, natural armor,
Disguise, natural attacks and eligible senses, defenses and powers. It hides ordinary
weapon attacks and suppresses ordinary armor and shield benefits. Wild armor retains
its benefits. Equipment remains in inventory.

- Track duration (1 minute per caster level), recharge times and uses. Use the
  caster's spell DC for granted powers. Resolve conditions such as hitting with both
  claws for rend at the table. See the [power notes](../rules/catalog/powers.ts).
- Check unusual attack reach, spell components, item activation and abilities tied
  to the original body. Classic can retain racial senses and movement or apply class
  modifiers. On a barbarian, Fast Movement added 10 feet even to Shark and Giant
  Squid. These forms have zero base land speed. Ignore the extra land speed.
- Classic can still print an armored speed alongside the normal speed for Bat and
  Toad even when the chain shirt's AC bonus is suppressed.

## Verify a change

Run `bun run test`. The [Beast Shape tests](../test/beast-shape.test.ts) cover the
tier menus and compare the generated grants, counts and dice with each of the 640
tier and form combinations. This checks the compiler against the catalog. Check
source data separately using the references below.

For a live regression check, use a disposable human with physical scores of 10,
a chain shirt, a longbow and a longsword. Record the original AC and attacks.

1. Compare Leopard and Eagle across the tiers above. Check that prior powers disappear.
2. Switch Dire Tiger to Flying Fox at II. Expect Tiny size, 60-foot flight with
   average maneuverability and no tiger attacks or pounce.
3. At III choose Triceratops. Check 15-foot reach and trample for 1d8+4 with
   the spell DC. At IV choose Winter Wolf and check cold resistance 20,
   vulnerability to fire and the breath weapon.
4. Disable the spell. Check the original AC, size, equipment and attacks.

The live run used Hero Lab Classic 8.9h with Pathfinder 14.19. It covered 32 saved
cases plus the Flying Fox switch, sampling all six books and all four spell tiers.

## Catalog scope

[The catalog](../rules/catalog/bestiary.ts) contains **263** individual animal and magical beast statblocks.
The counts by Bestiary are 84, 43, 49, 29, 43 and 15. To audit them, intersect the
[monster index](https://aonprd.com/Monsters.aspx?Letter=All) with the monster links for
[Bestiary](https://aonprd.com/SourceDisplay.aspx?FixedSource=Pathfinder%20RPG%20Bestiary),
[2](https://aonprd.com/SourceDisplay.aspx?FixedSource=Bestiary%202),
[3](https://aonprd.com/SourceDisplay.aspx?FixedSource=Bestiary%203),
[4](https://aonprd.com/SourceDisplay.aspx?FixedSource=Bestiary%204),
[5](https://aonprd.com/SourceDisplay.aspx?FixedSource=Bestiary%205) and
[6](https://aonprd.com/SourceDisplay.aspx?FixedSource=Bestiary%206).
For each entry, look up `sourceName` or `name` in the monster index. For example,
[Dire Tiger](https://aonprd.com/MonsterDisplay.aspx?ItemName=Dire%20Tiger%20%28Smilodon%29)
uses the full name including its prehistoric alias. The [PF1 statblock dataset](https://github.com/johannes-z/pathfinder1-statblocks/tree/a2ed8d04846d61c03e53ea5a90a11c14e258167a/assets)
provided a second reference for the first four books.

Apply the [spell's type and size limits](https://legacy.aonprd.com/coreRuleBook/spells/beastShape.html)
to each base statblock. Follow the [polymorph rules](https://aonprd.com/Rules.aspx?ID=222)
for templates, advanced forms and unique individuals such as Bokrug. This catalog
interprets one creature as an individual, excluding swarms. It includes published
juvenile statblocks such as Juvenile Seps. Descriptive variants without their own
statblock and alternate names are not separate choices.

Each key identifies a saved selection. Keep it when correcting an entry or changing
its display name. Base damage omits the monster's ability modifiers. Conditional
attacks such as rake and rend carry their own dice and require a qualifying spell.
