import {
  adjustment, appendDescription, definition, definitionValue, forEach, forEachBootstrap,
  hasBootstrap, hero, idOf, join, nameOf, signed, tagIds, tagMax, title, when, where, type Profile,
} from "type20/pf1";

// Only identifiers and menu labels come from the stock portfolios. Classic
// supplies the data shown under Additional Info on the running hero.
function inspect(key: string, id: string, name: string): Profile {
  const race = definition(id, "BaseRace");
  return {
    id: "t20R" + key, name,
    effects: [
      title(join("Race ", idOf(race))),
      when(hasBootstrap(race, "raPounce"), title(join("Pounce ", idOf(race)))),
      appendDescription(join("Selected race - ", nameOf(race), " (", idOf(race), ")")),
      appendDescription(join(tagIds(race, "RaceSize"), " ", tagIds(race, "HasType"))),
      appendDescription(join("Speed ", signed(definitionValue(race, "rSpeed")), "  Reach ", signed(definitionValue(race, "rReach")),
        "  Space ", signed(definitionValue(race, "rSpace")))),
      when(hasBootstrap(race, "raLowLight"), appendDescription("Direct low-light vision")),
      forEachBootstrap(race, child => [
        appendDescription(join(idOf(child), "  dice=", tagIds(child, "wMain"), "  value=", tagIds(child, "Value"),
          "  flight=", tagIds(child, "Maneuver"))),
      ]),
    ],
  };
}

export default adjustment({
  id: "pT20Native", name: "Native Race Probe", placement: "spell",
  help: "Choose a race and enable the probe. Hero claw rows come from weapons on the current character. Selecting a race grants nothing.",
  effects: [
    forEach(where(hero.weapons, { type: "weapon", group: "thingid", tag: "wClaw" }), claw => [
      appendDescription(join("Hero claw - ", tagIds(claw, "wMain"), "  ", tagIds(claw, "Value"),
        "  numeric value ", signed(tagMax(claw, "Value")))),
    ]),
  ],
  profiles: [
    inspect("Tiger", "rmDiTiger", "Dire Tiger"),
    inspect("Drake", "rDragonne", "Dragonne"),
    inspect("Eagle", "rmEagle", "Eagle"),
    inspect("Cat", "rmLeopard", "Leopard"),
    inspect("Shark", "rmSharkLg", "Shark"),
  ],
});
