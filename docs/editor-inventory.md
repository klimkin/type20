# Pathfinder Editor inventory

I counted 105 authoring tabs across six sections in the live Pathfinder
Editor, including four directives on General. The installed authoring
guide lists only part of this UI. Labels below use expanded spacing for
readability. The build under test was Hero Lab Classic 8.9h with Pathfinder
14.19, including the locally installed user files.

## What each inventory counts

- An **Editor tab** is an authoring surface. Adjustment is one tab.
- A **thing** is a reusable record. The native Beast Shape I adjustment
  is `pBeasShap1`. Developing with this installation, **Develop → Report
  Thing Details** exported 51,222 distinct thing IDs, including custom
  content and the four new probes. This is a snapshot of this installation.
  Some records have no user-facing editor tab.
- A **component set** describes the fields and behavior of a thing.
  Adjustment uses `InPlay`. A **component** such as `BaseInPlay` can
  be shared across sets. For example, a form weapon can be a `NaturalWep`
  pick queried through `BaseNatWep`.
- A **pick** is an instance. **Develop → Report Resource Usage** reported
  1,113 picks across 71 component sets on the disposable Test character
  with the three inspected adjustments present and disabled. Those counts
  describe one character.
- An **entity** in Hero Lab XML defines a container. Attaching the
  existing `PolyForm` entity to a thing creates a gizmo with its own
  race and weapon picks. Harrowing defines its own entity in a companion
  structure file. The Editor's Gizmo field takes an entity ID. The reports
  above do not enumerate all internal entity IDs. Procedures such as
  `Pha1BeaSh1` are also outside the thing-ID report.

## Confirmed container IDs

| Entity | Evidence on this installation | Type20 use |
| --- | --- | --- |
| `PolyForm` | Native Beast Shape I and IV, Editor → Gizmo | Bind the built-in editor and evaluate a race locally. |
| `T20HaEnt` | `Type20-Harrowing-DSL.aug` → `T20HaForm` | Type20's own editor for pools and ongoing effects. |

The Pathfinder timing report also referenced 186 distinct component IDs.
These are useful starting points for filtered queries. Components without
named or scheduled work may be absent. Treat the four entity IDs above
as a verified subset of the installed containers.

## How this guides Type20

| Authoring task | Native building blocks | Current coverage and next useful step |
| --- | --- | --- |
| Adjustments and activated effects | InPlay, Ability, Tracker, SelectHelp | Typed adjustments, choices, conditions, activation, resources and profiles exist. Keep explicit choices for custom data. |
| Polymorph and race data | PolyForm, PolymoHelp, BaseRace, BaseNatWep, RaceSpec | Use the [native form adapter](poly-form.md) for spells with built-in procedures. Read definitions for discovery and evaluated gizmo picks for dice. |
| Spells | Spell, BaseSpell, Spell School, Metamagic | Type20 can refer to existing spells. Authoring a spellbook entry needs distinct caster-list, level and school support. Creating an adjustment alone does not teach a spell. |
| Equipment | Armor, Weapon, Gear, Item Power | Define [gear, wondrous items and custom magic items](catalogs.md) or [weapon and armor properties](adjustments.md#write-a-weapon-or-armor-property). |
| Feats, traits and classes | Feat, Trait, Class, Class Level, Class Special | [Feats](adjustments.md#put-effects-on-a-feat-or-an-item) support two menus. Feats and class abilities share requirements, grants and daily uses. A full class also needs progression and related records. |
| Custom dialogs | Entity, panel, layout, template, portal | Use existing entities when their controls fit. The Harrowing editor demonstrates a custom one. |
| Campaign systems | Army, kingdom, rooms and teams | Treat these as distinct containers and relationships. Verify the owning context before reusing character effects. |
| Changes to existing content | Hidden, Preclude, Extend Thing, Procedure | A reusable procedure call differs from defining a new procedure. Keep changes to native records explicit and scoped. |

The document writer can serialize arbitrary thing component-set names.
That alone does not establish semantic coverage. For each new family,
inspect an example with **New (Copy)**, record the IDs, ownership and
timing, then test a generated example on a disposable portfolio. A local
ID index can check spelling and collisions. It cannot tell whether a
record is enabled for a given hero, whether an attack is allowed, or
which fields an instance will populate.

## Reproduce the inventory

1. In **Tools → Show Editor → File → New Data File**, walk the six sections.
   Include both rows of subtabs. Discard the blank file afterward.
2. Export **Develop → Report Thing Details** to a local scratch directory.
   Each table row starts with the thing ID. Count unique first-column IDs.
   Re-export after changes to loaded packages. Keep the raw report local.
3. Use **Develop → Report Resource Usage** for the current portfolio's
   component sets. Use the timing report to identify named helpers and
   script order. Neither report is a build input.

## All authoring tabs

### General (31)

- `Ability`
- `Adjustment`
- `Affliction`
- `Animal Trick`
- `Attack`
- `Combat State`
- `Condition`
- `Configurable`
- `Corruption`
- `Creation Method`
- `Deity`
- `Drawback`
- `Faction`
- `Feat`
- `Flaw`
- `Language`
- `Maneuver Type`
- `Mechanics`
- `Minion/Hireling`
- `Simple`
- `Skill`
- `Skill Trick`
- `Summoned Ability`
- `Temp HP Pool`
- `Tracker`
- `Trait`
- `Vanity / Prestige Award`
- `*Hidden`
- `*Preclude`
- `*Procedure`
- `*Extend Thing`

### Campaign (23)

- `Army Ability`
- `Army Commander Boon`
- `Army Resource`
- `Army Tactic`
- `Background`
- `Building, Specific`
- `Contact`
- `Honor Code`
- `Investment`
- `Kingdom Diplomatic Agreement`
- `Kingdom Edict`
- `Kingdom Government`
- `Kingdom Hex`
- `Kingdom Hex Improvements/Buildings`
- `Kingdom Roles`
- `Kingdom Settlement Quality/Government`
- `Kingdom Trade Route`
- `Kingdom, Other Countries`
- `Organization, Specific`
- `Relationship`
- `Room`
- `Room Augmentation`
- `Team`

### Class (12)

- `Archetype`
- `Class`
- `Class Level`
- `Class Special`
- `Class, Monster`
- `Cleric Domain`
- `Companion Class Helper`
- `Companion Type`
- `Custom Ability`
- `Favored Class Optn`
- `Mythic Path`
- `Secondary Class`

### Equipment (19)

- `Armor`
- `Armor, Magic`
- `Dyn Item Trait`
- `Gear`
- `Int Item Dedicated Power`
- `Int Item Power`
- `Int Item Purpose`
- `Item Power`
- `Legendary Item Abil`
- `Material`
- `Potion`
- `Ring`
- `Rod`
- `Spellbook`
- `Staff`
- `Wand`
- `Weapon`
- `Weapon, Magic`
- `Wondrous`

### Magic (9)

- `Metamagic`
- `Power`
- `Power Discipline`
- `Power Subdiscipline`
- `Spell`
- `Spell School`
- `Word, Effect`
- `Word, Meta`
- `Word, Target`

### Race (11)

- `Alt. Racial Trt`
- `Custom Race Quality`
- `Custom Race Trait`
- `Hazards`
- `Race`
- `Race, Anim Comp`
- `Racial Cust Special`
- `Racial Special`
- `Subtype`
- `Template`
- `Type`
