import {
  ability, activation, add, adjustment, any, hasRecord, checks,
  prerequisite, skills, resource, skillBonus, pickOf,
} from "type20/pf1";

const alert = prerequisite("Requires Perception or Survival.",
  any(hasRecord(skills.perception), hasRecord(skills.survival)));

const awareness = ability({
  id: "aT20Aware", name: "Awareness", help: "Gain +1 on Perception checks.",
  effects: [add(skillBonus(pickOf(skills.perception)), 1)],
});
const focus = activation({
  id: "aT20Focus", name: "Focus", help: "Spend a focus use manually for +2 initiative.",
  effects: [add(checks.initiative, 2)],
});
const uses = resource({ id: "tT20Focus", name: "Focus uses", daily: 3 });

export const outputName = "Shared-Abilities";
export default [
  adjustment({ id: "pT20Scout", name: "Type20 Scout", requirements: [alert], grants: [awareness, focus, uses] }),
  adjustment({ id: "pT20Watch", name: "Type20 Watch", requirements: [alert], grants: [focus, uses] }),
];
