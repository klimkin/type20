# Fey-Touched verification

The [First World Caller](https://www.aonprd.com/ArchetypeDisplay.aspx?FixedName=Wizard+First+World+Caller)
gets the Fey-Touched template through Fey Familiar, which alters arcane
bond (*Heroes from the Fringe*, p. 17). That familiar qualifies at first
level without Improved Familiar. The caster level and feat checks still
apply to familiars acquiring the template through Improved Familiar.

On December 28, 2026, two temporary adjustments on a new, unsaved
hero granted the same low-light vision record as Fey-Touched. Two
grants showed one Low-Light Vision entry in Specials. Turning off
that adjustment removed the entry. A single grant restored it once.
The Type20 template now grants it once.

On December 27, 2026, Hero Lab Classic 8.9h and Pathfinder 14.19 loaded
a fresh, unsaved Fighter 5 with no race and every ability score at 10.
The temporary AAA Fey 27 record copied Fey-Touched without its source
or replacement binding. After adding it once, the Templates picker
lost that entry and its count fell from 324 to 323. A second addition
was unavailable. The creature had one template, Will +3, DR 5/cold iron,
CR 6 and SR 11, with one entry for each. Hero Lab warned that an inherited
template was being added after class levels. The hero was not saved.

The [Fey-Touched tests](../test/fey-touched.test.ts) check the native
single-addition contract and replay the defense tiers and familiar
prerequisites. Familiar resistance is delegated to the installed MinionSR
procedure with a +5 argument.

## Familiar timing

In the same versions, a fresh wizard 3 with Arcane Bond chose a cat.
Applying the same temporary template changed the cat's Will from +4 to
+6 and gave it SR 8. The master's improved familiar flag was present
at First 900 and at display. Hero Lab reported the missing Improved
Familiar feat. After removing one wizard level, the cat had SR 7 and
both warnings appeared, one for the feat and one for caster level 3.
The template kept its effects while invalid.

The simulator uses a test double for the observed familiar cases.
It does not model the full native procedure for other minions.
