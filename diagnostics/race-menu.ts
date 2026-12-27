import {
  adjustment, appendDescription, creatureTypes, chooseRace, definitionCount, forEach, hero, join, numberText, title, when,
} from "type20/pf1";

const race = chooseRace({
  types: [creatureTypes.animal, creatureTypes.magicalBeast],
  sizes: ["small", "medium", "large"],
});

export default adjustment({
  id: "pT20Browse", name: "Race Browser", placement: "spell",
  help: "Select a Small, Medium or Large animal or magical beast. Empty brackets mean missing link data. Hero attacks belong to the current character. This probe grants nothing.",
  inputs: [race.input],
  effects: [
    title(join("Race ", race.id)),
    appendDescription(join(race.name, " (", race.id, ")")),
    appendDescription(join(race.size, " ", race.type, "   Speed ", numberText(race.speed), " ft.")),
    appendDescription(join("Matching definitions ", definitionCount(race.input))),
    when(race.hasPounce, appendDescription("Direct pounce")),
    race.forEachAttackLink(link => [
      appendDescription(join("Linked ", link.name, "   dice [", link.diceTags, "]   count [", link.countTags, "]")),
    ]),
    forEach(hero.naturalAttacks, attack => [appendDescription(join("Hero attack - ", attack.summary))]),
    race.forEachLink(link => [appendDescription(join(link.name, " (", link.id, ")"))]),
  ],
});
