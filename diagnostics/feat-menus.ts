import { add, catalog, choose, feat, hero, skillBonus, weaponBonus } from "type20/pf1";

export const outputName = "Feat-Menus-Probe";
const weapon = choose(hero.weapons);
const skill = choose(hero.skills);

export default catalog({
  name: "Type20 feat menu trial",
  records: [
    feat({
      id: "fT20Menus", name: "Type20 Menu Trial",
      description: "Choose a weapon and a skill. With both selected, gain +1 on attack and damage rolls with that weapon and +2 to that skill.",
      inputs: [weapon, skill],
      effects: [add(weaponBonus(weapon), 1), add(skillBonus(skill), 2)],
    }),
  ],
});
