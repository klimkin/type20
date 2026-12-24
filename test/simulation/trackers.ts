import assert from "node:assert/strict";
import { data, zero } from "./reading";
import { pools } from "./pools";
import { script } from "./script";

export function checkTraining(drillPath: string, repeatPath: string) {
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

export function checkWards(wardsPath: string, expirePath: string) {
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

export function checkReserve(path: string) {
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

export function checkNativeDraw(path: string) {
  const code = data(path).all("thing")[0]!.all("eval")[0]!.text;
  const draw = script(code,"PreLevel");
  const fullScan = script(code.replace(/^ *break *$/gm,""),"PreLevel");
  function sample(size: number, positions: number[], evaluate = draw) {
    const catalog = Array.from({length:size},(_,i) => ({
      fields: { name:String(i),id:"race"+i },tags:[i%2 ? "HasType.tpAnimal" : "HasType.tpMagBeast"],
    }));
    const trace: string[] = [], limits: number[] = [];
    const f = {Notes:"",pMode:0,pDuration:"",pAdjust:0,abText:""};
    let visits = 0;
    evaluate(f,{ catalog,trace,onVisit: () => visits++,random: limit => {
      limits.push(limit);
      const index = positions.shift();
      assert(index !== undefined && index < limit);
      return index;
    }});
    return {result:f.abText,trace,limits,visits};
  }
  assert.deepEqual(sample(2,[]),{result:"",trace:[],limits:[],visits:2});
  const before = sample(101,[1,99,0],fullScan);
  assert.equal(before.visits,404);
  assert.deepEqual(sample(101,[1,99,0]),{...before, visits:101+2+101+1});
  assert.deepEqual(sample(101,[1,99,0]),{
    result:"NNNR1W1W1",visits:205,limits:[101,100,99],trace:["Wild watch 0 race1 1","Wild watch 1 race100 100","Wild watch 2 race0 0"],
  });
}
