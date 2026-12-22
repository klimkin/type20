import { adjustment, counter, counterForm, join, numberText, title } from "type20/pf1";

const uses = counter({ min: 0, max: 9, initial: 2 });
export default adjustment({
  id: "pT20Owner", name: "Type20 Owner", inputs: [uses], editor: counterForm("T20Ow", "Uses remaining", uses),
  effects: [title(join("Owner ", numberText(uses)))],
});
