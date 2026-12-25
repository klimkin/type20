import {
  adjustment, appendDescription, chooseRaceActor, forEach, hero, join, nameOf, numberText, raceActor,
} from "type20/pf1";

function inspect(id: string, name: string, actor: ReturnType<typeof raceActor>) {
  return adjustment({
    id, name, placement: "spell", minion: actor.minion,
    inputs: actor.inputs,
    help: "Adds a visible dashboard character even while unchecked. " +
      (actor.inputs.length ? "Choose the race here on Adjust. " : "For Choose, set its race on Background. ") +
      "Check this probe to read the results.",
    effects: [
      forEach(actor.races, race => [appendDescription(join("Actor race - ", nameOf(race)))]),
      forEach(actor.naturalAttacks, attack => [appendDescription(join("Actor weapon - ", attack.summary))]),
      ...actor.forEachMovement((mode, speed) => [
        appendDescription(join("Movement - ", mode, " ", numberText(speed), " ft.")),
      ]),
      forEach(actor.racialAbilities, ability => [appendDescription(join("Racial ability - ", nameOf(ability)))]),
      forEach(hero.naturalAttacks, attack => [appendDescription(join("Caster weapon - ", attack.summary))]),
    ],
  });
}

export const outputName = "Race-Actor-DSL";
export default [
  inspect("pT20Actor", "Race Actor - Leopard", raceActor("mT20Leo", "rmLeopard")),
  inspect("pT20Free", "Race Actor - Choose", raceActor("mT20Free")),
  inspect("pT20Pick", "Race Actor - Picker",
    chooseRaceActor("mT20Pick", ["rmLeopard", "rmDiTiger", "rmEagle"], ["climb", "fly"])),
];
