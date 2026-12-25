import assert from "node:assert/strict";
import { test } from "bun:test";
import * as fc from "fast-check";
import { hero } from "../test/simulation/expressions";
import { companion, compile } from "type20/herolab";
import { program as p } from "type20/core";
import { adjustment, checks, draw, effectPools, luck, spellAdjustment } from "type20/pf1";
import { parseXml } from "../tools/xml";
import { script } from "../test/simulation/script";
import { property } from "./property";

function emitted(body: p.Effects) {
  const xml = compile(adjustment({ id:"pGenerated",name:"Generated",programs:[p.on("checks",body)] }));
  return parseXml(xml).one("thing").one("eval").text;
}

function evaluation(body: p.Effects) {
  return script(emitted(body));
}

test("macro arguments preserve numeric bonuses and formatted notes across the cap", () => {
  assert.throws(() => script("#applybonus[BonLuck,hero.child[svFort],minimum(8,5)]"),/Unsupported statement/);
  const value = p.limit("minimum",p.state.adjustment,5);
  const apply = evaluation([
    p.modify("bonus","BonLuck",p.child("svFort"),value,true),
    p.situational(p.find("svFort"),p.format("Ward ",p.signed(value)),p.textField("thingname")),
  ]);
  for (const level of [1,5,8]) {
    const h = hero(), notes: { target: string; text: string; source: string }[] = [];
    apply({pIsOn:1,pAdjust:level,thingname:"Shield"},{hero:h,notes});
    const expected = Math.min(level,5);
    assert.equal(h.bonuses.svFort?.BonLuck,expected);
    assert.deepEqual(notes,[{target:"svFort",text:"Ward +"+expected,source:"Shield"}]);
  }
});

const previousPenalty = script(`
  doneif (field[pIsOn].value = 0)
  var unused as string
  var amount as number
  amount = field[pAdjust].value + 0
  if (amount > 0) then
    field[abValue].value -= amount * 1
  endif
  field[abValue2].value = (field[abValue].value - 0) / 1
`);
const amount = p.local("amount");
const optimizedPenalty = evaluation([
  p.declare(p.local("unused","string")),p.declare(amount),
  p.set(amount,p.sum(p.state.adjustment,0)),
  p.when(p.gt(amount,0),[p.decrease(p.state.value(),p.multiply(amount,1))]),
  p.set(p.state.value(2),p.divide(p.subtract(p.state.value(),0),1)),
]);

property("pruning locals and identity operations preserves conditional field updates",fc.record({
  pIsOn:fc.integer({min:0,max:1}),pAdjust:fc.integer({min:-100,max:100}),
  abValue:fc.integer({min:-100,max:100}),abValue2:fc.integer({min:-100,max:100}),
}),fields => {
  const before = {...fields}, after = {...fields};
  previousPenalty(before);
  optimizedPenalty(after);
  assert.deepEqual(after,before);
});

const counter = fc.constantFrom(10,16,36).chain(radix => {
  const digit = fc.integer({min:0,max:radix-1});
  return fc.record({
    radix:fc.constant(radix), before:fc.array(digit,{maxLength:28}), after:fc.array(digit,{maxLength:28}),
    old:digit, value:digit, flag:fc.constantFrom("A","B"),
  });
});
property("packed writes preserve the version and neighboring slots",counter,({radix,before,after,old,value,flag}) => {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".slice(0,radix);
  const layout = p.allocate("G1",{
    mode:p.flags("AB"), counts:p.counterCodec(alphabet).segment(before.length+after.length+1),
  });
  const counts = layout.fields.counts;
  const evaluate = evaluation([
    ...layout.verify, counts.put(before.length,p.state.adjustment), p.set(p.state.value(),counts.at(before.length)),
  ]);
  const saved = (n: number) => "G1"+flag+[...before,n,...after].map(i => alphabet[i]).join("");
  const fields = { pIsOn:1, Notes:saved(old), pAdjust:value, abValue:-1 };
  evaluate(fields);
  assert.equal(fields.Notes,saved(value));
  assert.equal(fields.abValue,value);
});

test("every precomputed pool gives the same full draw as the runtime fill loop", () => {
  for (let size = 1; size <= 79; size++) {
    const code = emitted(p.sample({size,count:size,replacement:false},i => [p.debug(p.format("",i))]));
    assert.doesNotMatch(code,/for idx = 0/);
    const original = code.replace(/^poolstr = ".+$/m,[
      'poolstr = ""', "for idx = 0 to "+(size-1), "  poolstr = poolstr & chr(48+idx)", "next",
    ].join("\n"));
    assert.notEqual(original,code);
    function run(source: string) {
      const trace: string[] = [], limits: number[] = [];
      script(source)({pIsOn:1},{trace,random(limit) {
        limits.push(limit);
        return (limits.length * 17) % limit;
      }});
      return {trace,limits};
    }
    const actual = run(code);
    assert.equal(actual.trace.length,size);
    assert.deepEqual(actual,run(original));
  }
});

for (const replacement of [false,true]) {
  const samples = fc.integer({min:1,max:90}).chain(size => {
    const max = replacement ? size+5 : size;
    return fc.record({
      size:fc.constant(size), count:fc.oneof(fc.constant(max),fc.integer({min:1,max})),
      choices:fc.array(fc.nat(),{minLength:1,maxLength:12}),
    });
  });
  property("sampling "+(replacement ? "with" : "without")+" replacement follows the generated choices",samples,
    ({size,count,choices}) => {
      const sample = evaluation(p.sample({size,count,replacement},index => [p.debug(p.format("",index))]));
      const remaining = Array.from({length:size},(_,i) => i);
      const trace: string[] = [], expected: string[] = [];
      sample({pIsOn:1},{trace,random(limit) {
        assert.equal(limit,remaining.length);
        const position = choices[expected.length%choices.length]! % limit;
        expected.push(String(remaining[position]));
        if (!replacement) remaining.splice(position,1);
        return position;
      }});
      assert.equal(expected.length,count);
      assert.deepEqual(trace,expected);
    });
}

const drawWeapons = evaluation(p.sampleNative({
  source: "BaseWep", from: "picks", count: 3, replacement: true,
}, pick => [p.debug(p.textField("name",pick))]));

property("native draws with replacement stop at the chosen pick and resume the next draw",
  fc.array(fc.integer({min:0,max:9}),{minLength:3,maxLength:3}), positions => {
    const h = hero();
    h.weapons = Array.from({length:10},(_,i) => ({ fields:{ name:"Weapon "+i },tags:[] }));
    const trace: string[] = [];
    let visits = 0, draws = 0;
    drawWeapons({pIsOn:1},{hero:h,trace,onVisit:() => visits++,random(limit) {
      assert.equal(limit,h.weapons.length);
      return positions[draws++]!;
    }});
    assert.deepEqual(trace,positions.map(i => "Weapon "+i));
    assert.equal(visits,h.weapons.length + positions.reduce((n,i) => n+i+1,0));
  });

property("rule bundles and companion files compile deterministically",fc.record({
  amounts:fc.array(fc.integer({min:1,max:4}),{minLength:1,maxLength:8}),
  replacement:fc.boolean(), bundled:fc.boolean(),
}),({amounts,replacement,bundled}) => {
  const rule = spellAdjustment({
    id:"pRoll",source:{name:"Roll"},layout:effectPools("Roll",{title:"Rolls"}),endWhen:"manual",
    onAdd:draw(amounts,amounts.length,{replacement}).map(n => ({target:checks.attack,effect:luck(n).consumable()})),
  });
  const input = bundled ? [rule,adjustment({id:"pTwo",name:"Two",programs:[p.on("checks",[p.set(p.state.value(),1)])]})] : rule;
  const build = () => [compile(input),compile(companion(input)!)];
  assert.deepEqual(build(),build());
});
