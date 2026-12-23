import { program as p, type TrackerEditor } from "type20/core";
import { effectPools } from "type20/pf1";
import reserve from "./reserve";

const compact: TrackerEditor = view => ({
  title: view.title,
  width: 340, height: 86+view.rows.length*34,
  content: [
    p.place(view.heading,8,6,175),
    p.place(view.summary,186,9,144),
    ...view.rows.flatMap((row,i) => [
      p.place(row.caption,12,42+34*i,214),
      ...row.buttons.map((button,j) => p.place(button,235+j*46,40+34*i,42)),
    ]),
    p.place(view.hint,10,47+view.rows.length*34,320),
  ],
});

export default {
  ...reserve, id: "pT20Shift",source: { name: "Watch shift" },
  layout: effectPools("Shift",{
    title: "Shift supplies",editor: compact,
    instructions: "Enter a dozen charges for the watch. Check Initiative for one roll and uncheck to spend.",
  }),
};
