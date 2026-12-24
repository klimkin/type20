import assert from "node:assert/strict";
import * as fc from "fast-check";
import { compile } from "type20/herolab";
import { add, luck, adjustment, choose, counter, damageType, hero, weaponBonus } from "type20/pf1";
import { keenWeapon, slashing } from "../examples/adjustments";
import { adjustments } from "../test/simulation/adjustments";
import type { Options, PickState } from "../test/simulation/expressions";
import { property } from "./property";

const weapon = choose(hero.weapons), amount = counter({min:1,max:12});
const addSlash = adjustment({id:"pAddSlash",name:"Add slashing",inputs:[weapon],
  effects:damageType(weapon,"slashing","add")});
const lucky = adjustment({id:"pLuck",name:"Luck",inputs:[weapon,amount],
  effects:[add(weaponBonus(weapon), luck(amount))]});
const apply = adjustments(compile([keenWeapon,addSlash,slashing,lucky]));

const pick = (id: string) => fc.record({
  fields:fc.record({ id:fc.constant(id), Bonus:fc.integer({min:-5,max:8}), wCrit:fc.integer({min:15,max:20}) }),
  tags:fc.subarray(["wType.S","wType.B","wType.P","Helper.Keen","Helper.Other","wCategory.Melee"]),
});
const inputs = fc.record({
  weapons:fc.tuple(pick("left"),pick("right")),
  selected:fc.constantFrom(0,1,null), enabled:fc.boolean(), amount:fc.integer({min:1,max:12}),
});
function addTag(pick: PickState, tag: string) {
  if (!pick.tags.includes(tag)) pick.tags.push(tag);
}

for (const rule of [keenWeapon,addSlash,slashing,lucky]) {
  property(rule.source.name+" changes only the selected weapon as declared",inputs,input => {
    const {selected,enabled,amount} = input;
    const actual = structuredClone(input.weapons), expected = structuredClone(input.weapons);
    const options: Options = {bonuses:[],...(selected !== null && {chosen:actual[selected]})};
    const run = () => apply(rule.id,{pIsOn:Number(enabled),pAdjust:amount},options);
    const calls: Options["bonuses"] = [];
    if (enabled && selected !== null) {
      const target = expected[selected];
      if (rule === keenWeapon) addTag(target,"Helper.Keen");
      else if (rule === lucky) calls.push({field:"BonLuck",target:target.fields.id,amount});
      else {
        if (rule === slashing) target.tags = target.tags.filter(t => !t.startsWith("wType."));
        addTag(target,"wType.S");
      }
    }
    run();
    assert.deepEqual(actual,expected);
    assert.deepEqual(options.bonuses,calls);
    if (rule === keenWeapon) {
      run();
      assert.deepEqual(actual,expected);
    }
  });
}
