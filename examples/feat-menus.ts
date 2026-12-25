import { add, catalog, choose, feat, hero, skillBonus, weaponBonus } from "type20/pf1";

export const outputName = "Feat-Menus";
const weapon = choose(hero.weapons);
const skill = choose(hero.skills);

export default catalog({
  name: "Feat menus",
  records: [
    feat({
      id: "fT20WTrain", name: "Type20 Weapon Training",
      description: "Gain +1 on attack and damage rolls with the chosen weapon.",
      inputs: [weapon],
      effects: [add(weaponBonus(weapon), 1)],
    }),
    feat({
      id: "fT20STrain", name: "Type20 Skill Training",
      description: "Gain +2 on checks with the chosen skill.",
      inputs: [skill],
      effects: [add(skillBonus(skill), 2)],
    }),
  ],
});
