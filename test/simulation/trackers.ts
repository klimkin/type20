import type { Input } from "type20/herolab";
import assert from "node:assert/strict";
import { zero } from "./reading";
import { pools } from "./pools";

export function checkTraining(drillPath: string | Input, repeatPath: string | Input) {
  const drill = pools(drillPath), f = drill.fresh();
  const morale = [0,0,0,0,0,3];
  assert.deepEqual(drill.run(f),[zero,morale]);
  assert.equal(f.actions.length,1);
  const action = f.actions[0]!;
  assert.equal(action.livename,"Training drill - Attack -2 (2/2)");
  assert.match(f.labels.row0!,/\+3$/);
  for (let i = 0; i < 2; i++) {
    action.abilActive = 1;
    assert.deepEqual(drill.run(f),[[-2,0,0,0,0,0],morale]);
    action.abilActive = 0;
    assert.deepEqual(drill.run(f),[zero,morale]);
  }
  assert(!action.shown);
  assert.equal(f.root.livename,"Training drill (1 effect)");

  const repeat = pools(repeatPath), choices = repeat.fresh();
  const indices = [1,0,1,1];
  assert.deepEqual(repeat.run(choices,{random: limit => {
    assert.equal(limit,2);
    return indices.shift()!;
  }}),[zero,zero]);
  assert.equal(indices.length,0);
  assert.match(String(choices.actions[0]!.livename),/Attack \+1 \(1\/1\)$/);
  assert.match(String(choices.actions[1]!.livename),/Reflex \+1 \(3\/3\)$/);
  assert.deepEqual(repeat.run(choices,{loading:true}),[zero,zero]);
}

export function checkWards(wardsPath: string | Input, expirePath: string | Input) {
  const {fresh,run} = pools(wardsPath,{prepaid:true});
  const f = fresh(), both = [0,2,2,0,0,0];
  assert.deepEqual(run(f),[zero,zero]);
  for (const action of f.actions) {
    action.abilActive = 1;
    run(f);
  }
  assert.equal(f.root.Notes,"P144AA22");
  assert.deepEqual(run(f)[1],both);
  assert.deepEqual(run(f,{loading:true})[1],both);
  f.root.pIsOn = 0;
  assert.deepEqual(run(f),[zero,zero]);
  assert.equal(f.root.Notes,"P144PP22");
  f.root.pIsOn = 1;
  assert.deepEqual(run(f)[1],both);
  assert.equal(f.root.Notes,"P144AA22");
  for (const action of f.actions) action.abilActive = 0;
  assert.deepEqual(run(f),[zero,zero]);
  assert.equal(f.root.Notes,"P144RR22");
  f.actions[0]!.abilActive = 1;
  assert.equal(run(f)[1][2],2);
  assert.equal(f.root.Notes,"P144AR42");
  f.actions[0]!.abilActive = 0;
  assert.deepEqual(run(f),[zero,zero]);
  assert(!f.actions[0]!.shown && f.actions[1]!.shown);

  const expire = pools(expirePath,{prepaid:true}), state = expire.fresh();
  assert.equal(expire.run(state)[0].at(-1),-1);
  for (const [i,action] of state.actions.entries()) {
    action.abilActive = 1;
    assert.equal(expire.run(state)[0].at(-1),-1);
    action.abilActive = 0;
    const result = expire.run(state);
    if (i === 0) assert.equal(result[0].at(-1),-1);
    else assert.deepEqual(result,[zero,zero]);
  }
  assert.equal(state.root.Notes,"P1331RR22");
  assert(state.actions.every(a => !a.shown));
}

export function checkReserve(path: string | Input) {
  const {fresh,run} = pools(path,{version:"W1",radix:36});
  const f = fresh(), action = f.actions[0]!;
  assert.deepEqual(run(f),[zero,zero]);
  assert.equal(f.root.Notes,"W1CR0");
  for (const count of "123456789ABC") {
    action.abilActive = 1;
    assert.equal(run(f)[1].at(-1),1);
    action.abilActive = 0;
    assert.deepEqual(run(f),[zero,zero]);
    assert.equal(f.root.Notes,"W1CR"+count);
    assert.deepEqual(run(f,{loading:true}),[zero,zero]);
  }
  assert(!action.shown);
}

export function checkNativeDraw(path: string | Input) {
  const { fresh, run, press } = pools(path);
  const hero = fresh();
  const catalog = Array.from({length:101},(_,i) => ({
    fields: { name:String(i),id:"race"+i },tags:[i%2 ? "HasType.tpAnimal" : "HasType.tpMagBeast"],
  }));
  const trace: string[] = [], limits: number[] = [], positions = [1,99,0];
  const random = (limit: number) => {
    limits.push(limit);
    const index = positions.shift();
    assert(index !== undefined && index < limit);
    return index;
  };
  run(hero,{ catalog: catalog.slice(0,2), random, trace });
  assert(!hero.actions.some(a => a.shown));
  assert.deepEqual(limits,[]);
  let visits = 0;
  assert.deepEqual(run(hero,{ catalog, random, trace, onVisit: () => visits++ }),[zero,zero]);
  assert.deepEqual(limits,[101,100,99]);
  assert.deepEqual(trace,["Wild watch 0 race1 1","Wild watch 1 race100 100","Wild watch 2 race0 0"]);
  // docs/simulator.md, Loop exits. One count and at most one scan per draw.
  assert(visits <= 4 * catalog.length, "A draw should need only one pass");
  const [reflex,will] = hero.actions;
  assert.match(String(reflex!.livename),/Reflex.*1\/1/);
  assert.match(String(will!.livename),/Will.*2\/2/);
  will!.abilActive = 1;
  assert.deepEqual(run(hero),[zero,[0,0,0,0,1,0]]);
  will!.abilActive = 0;
  assert.deepEqual(run(hero),[zero,zero]);
  run(hero,{ loading: true, random });
  assert.match(String(will!.livename),/Will.*1\/2/);
  // An undersized catalog must not replace an existing, partially spent draw.
  hero.root.pAdjust = 1;
  press(hero,"Reroll");
  run(hero,{ catalog: catalog.slice(0,2), random });
  assert.equal(hero.root.pAdjust,1);
  assert.match(String(will!.livename),/Will.*1\/2/);
}
