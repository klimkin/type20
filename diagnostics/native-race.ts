import {
  adjustment, appendDescription, forEach, hero, join, numberText, raceDefinition,
  sequenceOf, title, when, type Profile,
} from "type20/pf1";

function inspect(key: string, id: string, name: string): Profile {
  const race = raceDefinition(id);
  return {
    id: "t20R" + key, name,
    effects: [
      sequenceOf(
        title(join("Race ", race.id)),
        when(race.hasPounce, title(join("Pounce ", race.id))),
      ),
      forEach(hero.naturalAttacks, attack => [
        appendDescription(join("Hero attack - ", attack.summary)),
      ]),
      appendDescription(join("Selected race - ", race.name, " (", race.id, ")")),
      appendDescription(join(race.size, " ", race.type, "   Speed ", numberText(race.speed), " ft.")),
      when(race.hasExplicitReach, appendDescription(join("Reach ", numberText(race.reach), " ft."))),
      when(race.hasExplicitSpace, appendDescription(join("Space ", numberText(race.space), " ft."))),
      when(race.hasLowLightVision, appendDescription("Direct low-light vision")),
      race.forEachLink(link => [appendDescription(join(link.name, " (", link.id, ")"))]),
    ],
  };
}

export default adjustment({
  id: "pT20Native", name: "Native Race Probe", placement: "spell",
  help: "Choose a race to inspect its direct links. Hero attacks belong to the current character. Selecting a race grants nothing.",
  profiles: [
    inspect("Tiger", "rmDiTiger", "Dire Tiger"),
    inspect("Drake", "rDragonne", "Dragonne"),
    inspect("Eagle", "rmEagle", "Eagle"),
    inspect("Cat", "rmLeopard", "Leopard"),
    inspect("Shark", "rmSharkLg", "Shark"),
  ],
});
