import {
  addTyped, adjustment, categories, components, counter, damageType, equal, forEach, grant, hero, initiativeBonus, keen, record, when,
} from "type20/pf1";

const mode = counter({ min:0, max:6, initial:0 });
const luck = (n: number) => addTyped("luck",initiativeBonus,n);

export default adjustment({
  id:"pT20Cal", name:"Type20 Calibration", category:categories.equipment,
  help:"Disposable hero only. 0 baseline, 1 Keen, 2 add slashing, 3 replace with slashing, 4 luck 2 then 3, 5 luck 3 then 2, 6 luck 2 and morale 3.",
  inputs:[mode],
  grants:["wLongsword","wRapier","wMornStar"].map(id => grant(record(components.weapons,id))),
  effects:[
    when(equal(mode,1),forEach(hero.weapons,w => [keen(w)])),
    when(equal(mode,2),forEach(hero.weapons,w => damageType(w,"slashing","add"))),
    when(equal(mode,3),forEach(hero.weapons,w => damageType(w,"slashing","replace"))),
    when(equal(mode,4),luck(2),luck(3)),
    when(equal(mode,5),luck(3),luck(2)),
    when(equal(mode,6),luck(2),addTyped("morale",initiativeBonus,3)),
  ],
});
