import { adjustment, appendDescription, beastShape, forEach, join, nameOf } from "type20/pf1";

export const outputName = "PolyForm-Probe";
export default ([1, 2, 3, 4] as const).map(rank => {
  const form = beastShape(rank);
  return adjustment({
    id: `pT20Poly${rank}`, name: `Type20 PolyForm - Beast Shape ${rank}`, placement: "spell",
    help: "Select a native form in the wrench. Disable all other polymorph effects first.",
    polyForm: form.polyForm,
    effects: [
      forEach(form.races, race => [appendDescription(join("Form - ", nameOf(race)))]),
      forEach(form.naturalAttacks, attack => [appendDescription(attack.summary)]),
    ],
  });
});
