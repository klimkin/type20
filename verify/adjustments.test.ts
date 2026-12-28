import assert from "node:assert/strict";
import * as fc from "fast-check";
import { compile } from "type20/herolab";
import { add, luck, adjustment, choose, counter, damageType, forEach, hero, keen, matches, sequenceOf, weaponBonus, when } from "type20/pf1";
import { keenWeapon, slashing } from "../examples/adjustments";
import { adjustments } from "../test/simulation/adjustments";
import { hero as makeHero, type Options } from "../test/simulation/expressions";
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

const tagged = adjustment({ id: "pTagOrder", name: "Tag order", effects: [
  forEach(hero.weapons, w => {
    const slashing = matches(w, { type: "weapon", group: "wType", tag: "S" });
    const sharp = matches(w, { type: "weapon", group: "Helper", tag: "Keen" });
    return [sequenceOf(
      when(slashing, add(weaponBonus(w), 1)),
      when(sharp, add(weaponBonus(w), 2)),
      keen(w), when(sharp, add(weaponBonus(w), 4)),
      ...damageType(w, "slashing", "replace"), when(slashing, add(weaponBonus(w), 8)),
    )];
  }),
] });
const applyTags = adjustments(compile(tagged));

property("weapon checks see the tags at their position in the rule", inputs, ({ weapons }) => {
  const h = makeHero();
  h.weapons = structuredClone(weapons);
  applyTags(tagged.id, { pIsOn: 1 }, { hero: h });
  assert.deepEqual(h.weapons.map(w => w.fields.Bonus), weapons.map(w =>
    w.fields.Bonus + (w.tags.includes("wType.S") ? 1 : 0) + (w.tags.includes("Helper.Keen") ? 2 : 0) + 4 + 8));
});

// docs/property-testing.md, Repeated tag assignment. A second assignment
// in the same evaluation adds another copy, including on a weapon.
for (const rule of [keenWeapon,addSlash,slashing,lucky]) {
  property(rule.source.name+" changes only the selected weapon as declared",inputs,input => {
    const {selected,enabled,amount} = input;
    const actual = structuredClone(input.weapons), expected = structuredClone(input.weapons);
    const hero = makeHero();
    hero.weapons = actual;
    const options: Options = {hero,bonuses:[],...(selected !== null && {chosen:actual[selected]})};
    const run = () => apply(rule.id,{pIsOn:Number(enabled),pAdjust:amount},options);
    const calls: Options["bonuses"] = [];
    if (enabled && selected !== null) {
      const target = expected[selected];
      if (rule === keenWeapon) target.tags.push("Helper.Keen");
      else if (rule === lucky) calls.push({field:"BonLuck",target:target.fields.id,amount});
      else {
        if (rule === slashing) target.tags = target.tags.filter(t => !t.startsWith("wType."));
        target.tags.push("wType.S");
      }
    }
    run();
    assert.deepEqual(hero.weapons,expected);
    assert.deepEqual(options.bonuses,calls);
    if (rule === keenWeapon) {
      run();
      if (enabled && selected !== null) expected[selected].tags.push("Helper.Keen");
      assert.deepEqual(hero.weapons,expected);
    }
  });
}
