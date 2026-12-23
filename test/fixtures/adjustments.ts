import { activation, add, adjustment, attackBonus, boostSkills, counter, damageBonus, join, signed, text, title } from "type20/pf1";

const rival = text("Rival");
const bonus = counter({ min: 2, max: 8 });
export const duel = adjustment({
  id: "pDuel", name: "Duel", placement: "conferred", inputs: [rival],
  grants: [activation({
    id: "aDuel", name: "Duel", amount: bonus,
    effects: [
      add(attackBonus, bonus), add(damageBonus, bonus), ...boostSkills(bonus, "bluff", "senseMotive"),
      title(join("Against ", rival, " ", signed(bonus))),
    ],
  })],
});
