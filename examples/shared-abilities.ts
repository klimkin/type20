import {
  ability, activation, add, adjustment, any, hasRecord, initiativeBonus,
  prerequisite, records, resource, skillBonus, pickOf,
} from "type20/pf1";

const alert = prerequisite("Requires Perception or Survival.",
  any(hasRecord(records.perception), hasRecord(records.survival)));

const awareness = ability({
  id: "aT20Aware", name: "Awareness", help: "Gain +1 on Perception checks.",
  effects: [add(skillBonus(pickOf(records.perception)), 1)],
});
const focus = activation({
  id: "aT20Focus", name: "Focus", help: "Spend a focus use manually for +2 initiative.",
  effects: [add(initiativeBonus, 2)],
});
const uses = resource({ id: "tT20Focus", name: "Focus uses", daily: 3 });

export const outputName = "Shared-Abilities";
export default [
  adjustment({ id: "pT20Scout", name: "Type20 Scout", prerequisites: [alert], grants: [awareness, focus, uses] }),
  adjustment({ id: "pT20Watch", name: "Type20 Watch", prerequisites: [alert], grants: [focus, uses] }),
];
