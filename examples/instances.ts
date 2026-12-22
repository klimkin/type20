import { activations, add, adjustment, initiativeBonus } from "type20/pf1";

export default adjustment({
  id: "pT20Multi", name: "Type20 Instances",
  grants: [activations({
    id: "aT20Multi", name: "Instance trial",
    instances: [1, 2, 4].map(value => ({ value, label: `Initiative +${value}` })),
    effects: value => [add(initiativeBonus, value)],
  })],
});
