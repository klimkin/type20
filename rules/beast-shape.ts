import { adjustment, appendDescription, beastShape, forEach, join, nameOf } from "type20/pf1";

export const outputName = "Beast-Shape";
const ranks = { 1: "I", 2: "II", 3: "III", 4: "IV" };

export default ([1, 2, 3, 4] as const).map(rank => {
  const form = beastShape(rank);
  return adjustment({
    id: `pT20Beast${rank}`, name: `Type20 Beast Shape ${ranks[rank]}`, placement: "spell",
    help: "Disable other polymorphs first. Choose a new form with the wrench. Check the spell DC and equipment there. Attacks below show base dice.",
    polyForm: form.polyForm,
    effects: [
      forEach(form.races, race => [appendDescription(join("Form - ", nameOf(race)))]),
      forEach(form.naturalAttacks, attack => [appendDescription(attack.summary)]),
    ],
  });
});
