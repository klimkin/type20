# Beast Shape I–IV

[The rule](../rules/beast-shape.ts) adds four spell adjustments to Hero Lab
Classic for Pathfinder 1e. Each uses Pathfinder's own [PolyForm editor](poly-form.md)
and native Beast Shape procedures. Your loaded game data and enabled sources
determine the menu. Type20 reads no stock files, portfolios or generated reports.

## Install and use

1. Save the current portfolio. Run `bun run install --rule rules/beast-shape.ts`
   from the project root. All four ranks share `Type20-Beast-Shape.user`.
   The native editor needs no Type20 companion file.
2. Reload Pathfinder with **Ctrl+R**. Disable other polymorph effects.
3. In **Adjust → Spell Adjustments**, search for **Type20 Beast Shape** and choose
   I, II, III or IV. The Type20 prefix distinguishes these entries from Pathfinder's
   built-in adjustments and the optional PolyForm probes.
4. Choose **New Form** in the wrench. Review retained abilities, equipment and
   the special ability DC. Greyed abilities are unavailable at that rank.
5. Enable the adjustment. **?** shows the selected form and the permitted natural
   attacks with their base dice. Use the Armory for modified damage. Check the
   combat conditions before using a special attack such as rake.
6. Uncheck the adjustment to revert. The wrench keeps the choice for later.

## Moving an existing portfolio to native forms

**Before installing**, note the old choices, switch the adjustments off and
save a backup. The filename and adjustment IDs `pT20Beast1` through
`pT20Beast4` are unchanged. The former `t20B…` menu selections cannot
populate the native editor. On first load Classic can report both new child
objects and missing menu selections. The existing adjustment rows remain.

Reselect each form in its wrench, review the resulting stats and save as a
new portfolio. Reload that copy to check the choices. If a form is missing,
check enabled sources and the native rank's eligibility. The old catalog
and its special power notes have been removed.

## Live verification

On a disposable human in Classic 8.9h with Pathfinder 14.19, all four
production rows survived conversion. Each rank was enabled separately.

| Rank | Form | Observed result |
| --- | --- | --- |
| I | Cat, Leopard | +2 Strength, +2 natural armor, one bite and two claws. Grab and pounce greyed out. |
| II | Cat, Leopard | Grab and pounce enabled. The bite showed grab and the Armory had no rake. |
| III | Cat, Leopard | The info panel showed bite ×1 (1d6), claws ×2 (1d3) and rake ×2 (1d3). The Armory included the rakes. |
| IV | Ankheg | Large, Strength 16, Dexterity 8, Constitution 12, 22 HP and a 2d6 bite with grab. Burrowing available, Spit Acid unavailable. |

After saving a copy and reloading with IV active, all four native selections
remained. Disabling IV restored Medium size, 10 in each physical score,
20 HP and AC 14. A second reload with all ranks off preserved the selections.
These checks sample two creatures. They do not certify every source or ability.

Run `bun run test` to check the four IDs, procedure calls, permission sources,
scoped queries and absence of generated creature records. Only the live
game can evaluate the installed procedures.
