// ShadowChemosh's Community Pack, Combat: Flanking Bonus (pS2FlankBo).
import { add, adjustment, appendDescription, counter, flankingBonus, join, signed, text } from "type20/pf1";

const amount = counter();
const source = text();

export default adjustment({
  id: "pT20Flank", name: "Combat: Flanking Bonus", placement: "conferred",
  help: "Enter the change to your normal flanking bonus and its source. Turn on Flanking on the Condition tab to apply it.",
  inputs: [amount, source],
  effects: [
    add(flankingBonus, amount),
    appendDescription(join("Flanking bonus ", signed(amount), " ", source), flankingBonus.target),
  ],
});
