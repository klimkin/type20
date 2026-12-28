import * as pf from "type20/pf1";

// Checked by tsconfig.test.json. Each negative case must fail on its own.
// No intentionally invalid rule in this file runs during the unit suite.
const trial = { id: "pTrial", name: "Trial" };

// docs/adjustments.md: common check bonuses work without knowing the
// specific check. A save-only bonus still needs a narrower target.
export function boost(check: pf.CheckTarget) {
  pf.add(check, pf.luck(1));
  pf.add(check, pf.morale(-1));
  pf.capAt(check, 3);
  // @ts-expect-error A check could be a skill or an attack.
  pf.add(check, pf.resistance(1));
}
boost(pf.checks.will);
boost(pf.skillBonus(pf.choose(pf.hero.skills)));

// docs/semantics.md, Limits and ability scores. Check each operation
// separately so widening just one signature cannot go unnoticed.
export function targets(useSave: boolean) {
  const score = pf.abilityScore("STR");
  const skill = pf.skillBonus(pf.choose(pf.hero.skills));
  pf.add(score, pf.enhancement(2));
  pf.add(pf.checks.attack, score);
  pf.set(skill, 1);
  pf.multiply(skill, 2);
  pf.floorAt(skill, 1);
  pf.capAt(skill, 5);
  // @ts-expect-error Cannot assign the final score.
  pf.set(score, 18);
  // @ts-expect-error Cannot multiply the final score.
  pf.multiply(score, 2);
  // @ts-expect-error Cannot raise the minimum score.
  pf.floorAt(score, 10);
  // @ts-expect-error Cannot lower the maximum score.
  pf.capAt(score, 18);

  const save: pf.Stat = pf.checks.will;
  pf.add(save, 1);
  pf.add(pf.checks.attack, pf.bonusOf(pf.checks.will));
  // @ts-expect-error Widening a check to Stat cannot turn it into an amount.
  pf.add(pf.checks.attack, save);
  const target = useSave ? pf.checks.will : pf.checks.attack;
  pf.add(target, pf.morale(2));
  // @ts-expect-error Every possible target must support resistance.
  pf.add(target, pf.resistance(2));
}

// docs/adjustments.md, rage powers and stances use fixed or scaling dodge.
export function stances() {
  const power = { ...trial, toggle: "Act", display: ["Gain ", " AC"] as const };
  const timed = { ...power, class: pf.classes.barbarian, duration: 3 };
  pf.barbarianStance({ ...power, bonus: pf.add(pf.dodgeBonus, 1) });
  const dodge = pf.add(pf.dodgeBonus, pf.scaling({ base: 1, everyLevels: 6 }));
  pf.ragePower({ ...timed, bonus: pf.against("melee", dodge) });
  // @ts-expect-error A Will bonus is not a dodge bonus.
  pf.barbarianStance({ ...power, bonus: pf.add(pf.checks.will, 1) });
  // @ts-expect-error A note still has to describe dodge.
  pf.ragePower({ ...timed, bonus: pf.against("traps", pf.add(pf.checks.reflex, 1)) });
  // @ts-expect-error An arbitrary expression is not a stance progression.
  pf.ragePower({ ...timed, bonus: pf.add(pf.dodgeBonus, pf.characterLevel) });
  // @ts-expect-error Deflection applies to general AC only.
  pf.add(pf.dodgeBonus, pf.deflection(1));
}

// docs/adjustments.md, selection menus, counters and text slots.
export function controls() {
  const weapon = pf.choose(pf.hero.weapons);
  const skill = pf.choose(pf.hero.skills);
  const race = pf.chooseDefinition(pf.components.races);
  const menus = [weapon, skill] as const;
  // docs/dsl.md: picks and menus retain their original identity.
  // @ts-expect-error A fixed reference must come from pickOf.
  pf.skillBonus({ kind: "fixed", type: "skill", id: "skFly" });
  // @ts-expect-error A hand-written pick menu cannot claim a different kind.
  pf.feat({ ...trial, inputs: [{ kind: "choice", from: pf.hero.skills }] });
  // @ts-expect-error Definition menus must come from chooseDefinition.
  pf.adjustment({ ...trial, inputs: [{ kind: "definitionChoice", component: "BaseRace", recordType: "race" }] });
  const { ...copy } = skill;
  // @ts-expect-error A copy of a menu has no binding.
  pf.skillBonus(copy);
  // @ts-expect-error Host references belong to the property callback.
  pf.keen({ kind: "host", type: "weapon" });
  // @ts-expect-error A loop member cannot be made by hand.
  pf.weaponBonus({ kind: "member", from: pf.hero.weapons });
  const three = [...menus, pf.choose(pf.hero.armor)] as const;
  pf.feat({ ...trial, inputs: menus });
  // @ts-expect-error The two-menu limit applies to a variable too.
  pf.feat({ ...trial, inputs: three });
  pf.adjustment({ ...trial, inputs: [skill, pf.text(), pf.counter(), race, pf.text()] });
  // @ts-expect-error Both kinds of menu use the same two slots.
  pf.adjustment({ ...trial, inputs: [skill, pf.text(), race, weapon] });
  // @ts-expect-error Only one counter fits, regardless of order.
  pf.adjustment({ ...trial, inputs: [pf.counter(), skill, pf.counter()] });
  // @ts-expect-error Source and Duration are the only text slots.
  pf.adjustment({ ...trial, inputs: [pf.text(), weapon, pf.text(), pf.text()] });
  const profiles = [{ ...trial, effects: [pf.add(pf.checks.will, 1)] }];
  pf.adjustment({ ...trial, profiles, inputs: [pf.counter()] });
  // @ts-expect-error Profiles own the menu.
  pf.adjustment({ ...trial, profiles, inputs: [skill] });
  // @ts-expect-error A native polymorph owns its controls.
  pf.adjustment({ ...trial, polyForm: pf.beastShape(1).polyForm, inputs: [skill] });
}

// docs/dsl.md, public builders. These literals have valid shapes, so a
// structural type would accept them even though they bypass the builders.
export function expressions() {
  const action: pf.Action = pf.add(pf.checks.will, 1);
  const predicate: pf.Predicate = pf.above(pf.characterLevel, 2);
  const label: pf.Label = pf.signed(1);
  pf.when(predicate, action, pf.title(label));
  const { ...copy } = action;
  // @ts-expect-error A copied object loses the private type.
  pf.when(predicate, copy);
  // @ts-expect-error Actions have no public representation.
  pf.when(predicate, { kind: "title", label: "Trial" });
  // @ts-expect-error Predicates must come from builders.
  pf.when({ kind: "exists", id: "skFly" }, action);
  // @ts-expect-error Numeric expressions must come from builders.
  pf.add(pf.checks.will, { kind: "macro", name: "BAB" });
  // @ts-expect-error A label cannot be forged from an object.
  pf.title({ kind: "signed", value: 1 });
  // @ts-expect-error The target's native field is private.
  return pf.checks.will.field;
}
