import assert from "node:assert/strict";
import * as fc from "fast-check";
import harrowing from "../rules/harrowing";
import wards from "../examples/wards";
import { pools } from "../test/simulation/pools";
import { zero } from "../test/simulation/reading";
import { property } from "./property";

const readings = pools(harrowing);
const draw = fc.uniqueArray(fc.integer({min:0,max:53}),{minLength:9,maxLength:9});
const action = fc.record({
  op:fc.constantFrom("activate","spend","toggle","reload","reroll","restore"),
  choice:fc.nat(),
});
function reading(cards: number[]) {
  const grants = Array<number>(12).fill(0), penalties = [...zero], lasting = [...zero];
  for (const card of cards) {
    const suit = Math.floor(card/9);
    // The fixture hero is lawful good. Each Crown affects all six checks.
    if (card%9 === 8) {
      lasting[suit]!++;
      for (let i = 0; i < 6; i++) if (suit === 5 || i === suit) penalties[i]!--;
    } else grants[suit*2 + Number(card%9 === 0)]!++;
  }
  return {grants,lasting,penalties,spent:grants.map(() => 0),active:-1};
}

property("Harrowing preserves the reading across player actions",fc.record({
  initial:draw, next:draw, steps:fc.array(action,{minLength:2,maxLength:18}),
}),({initial,next,steps}) => {
  let state = readings.fresh(), model = reading(initial), enabled = true;
  function check({loading = false,draw}: { loading?: boolean; draw?: number[] } = {}) {
    const result = readings.run(state,draw ? {draw} : {loading});
    const {active,grants,spent,penalties,lasting} = model;
    // Read the saved P1 counts even when the corresponding controls are hidden.
    const saved = String(state.root.Notes);
    const counts = lasting.flatMap((n,i) => [grants[2*i],grants[2*i+1],n]);
    assert.equal(saved.slice(0,20),"P1"+counts.join(""));
    assert.equal(saved.slice(32),spent.join(""));
    const remaining = grants.map((n,i) => n-spent[i]!);
    assert(remaining.every((n,i) => n >= 0 && n <= grants[i]!));
    const luck = zero.map((_,i) => enabled && active >= 0 && (active >= 10 || Math.floor(active/2) === i) ? active%2+1 : 0);
    assert.deepEqual(result,[enabled && remaining.some(n => n > 0) ? penalties : zero,luck]);
    assert.equal(state.root.pIsOn,Number(enabled));
    assert.deepEqual(state.actions.map(a => !!a.abilActive),grants.map((_,i) => enabled && active === i));
    assert.deepEqual(state.actions.map(a => !!a.shown),remaining.map(n => enabled && n > 0));
    for (const [i,n] of remaining.entries()) {
      if (enabled && n > 0) assert(String(state.actions[i]!.livename).endsWith(`(${n}/${grants[i]})`));
    }
  }
  check({draw:initial});
  let checkpoint = structuredClone({state,model,enabled});
  for (const {op,choice} of steps) {
    switch (op) {
      case "activate": {
        const available = model.grants.flatMap((n,i) => n > model.spent[i]! ? [i] : []);
        if (enabled && available.length) {
          const i = available[choice%available.length]!;
          state.actions[i]!.abilActive = 1;
          if (model.active < 0) model.active = i;
        }
        break;
      }
      case "spend":
        if (enabled && model.active >= 0) {
          checkpoint = structuredClone({state,model,enabled});
          state.actions[model.active]!.abilActive = 0;
          model.spent[model.active]!++;
          model.active = -1;
        }
        break;
      case "toggle":
        enabled = !enabled;
        state.root.pIsOn = Number(enabled);
        break;
      case "restore":
        ({state,model,enabled} = structuredClone(checkpoint));
        break;
      case "reload":
        state = structuredClone(state);
        for (const a of state.actions) a.abilActive = 0;
        break;
      case "reroll":
        readings.press(state,"Reroll");
        model = reading(next);
        check({draw:next});
        continue;
    }
    check({loading:op === "reload" || op === "restore"});
  }
}, 100); // One case can run the whole pool and all twelve actions 19 times.

const prepaid = pools(wards,{prepaid:true});
property("independent prepaid wards charge only on activation",
  fc.array(fc.constantFrom("first","second","toggle","reload"),{minLength:2,maxLength:20}),steps => {
    const state = prepaid.fresh(), remaining = [4,4], active = new Set<number>();
    let enabled = true;
    prepaid.run(state);
    for (const step of steps) {
      if (step === "toggle") {
        enabled = !enabled;
        state.root.pIsOn = Number(enabled);
      } else if (step === "reload") {
        for (const a of state.actions) a.abilActive = 0;
      } else if (enabled) {
        const i = step === "first" ? 0 : 1;
        state.actions[i]!.abilActive = Number(!active.has(i));
        if (!active.delete(i) && remaining[i]! >= 2) {
          active.add(i);
          remaining[i]! -= 2;
        }
      }
      const result = prepaid.run(state,{loading:step === "reload"});
      assert.equal(String(state.root.Notes).slice(6),remaining.map(n => 4-n).join(""));
      const value = (i: number) => enabled && active.has(i) ? 2 : 0;
      assert.deepEqual(result,[zero,[0,value(1),value(0),0,0,0]]);
      state.actions.forEach((a,i) => {
        assert.equal(!!a.abilActive,enabled && active.has(i));
        assert.equal(!!a.shown,enabled && (active.has(i) || remaining[i]! > 0));
        if (a.shown) assert(String(a.livename).endsWith(`(${remaining[i]}/4)`));
      });
    }
  });
