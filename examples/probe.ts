import { checks, luck, penalty, spellAdjustment, toggleAdjustment } from "type20/pf1";
import training from "./training";
import harrowing from "../rules/harrowing";

// Keep the original probe first so its file and saved portfolio ID stay stable.
const check = { ...toggleAdjustment({ id: "pT20Check", name: "Type20 Check" }), trace: true };
const fixed = { ...training, id: "pT20Fix", source: { name: "Type20 Fixed" } };
const conferred = {
  ...spellAdjustment({
    id: "pT20Gift",
    source: { name: "Type20 Conferred" },
    onAdd: [
      { target: checks.attack, effect: penalty(1).persistent() },
      { target: checks.attack, effect: penalty(1).persistent() },
      { target: checks.anyD20, effect: luck(2).consumable() },
      { target: checks.attack, effect: luck(1).consumable() },
    ],
    endWhen: "allConsumed",
  }),
  placement: "conferred" as const,
};
const draw = {
  ...harrowing,
  id: "pT20Draw",
  layout: { childPrefix: "pT20Card", tagPrefix: "T20Draw", labelPrefix: "D" },
  source: {
    ...harrowing.source,
    name: "Type20 Draw",
    reference: { ...harrowing.source.reference!, name: harrowing.source.name },
  },
};

export default [check, fixed, conferred, draw] as const;
