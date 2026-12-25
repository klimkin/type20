import assert from "node:assert/strict";
import { cards, firstNine, penalties, readings, saved, zero } from "./reading";
import { pools } from "./pools";

const attack = [1,0,0,0,0,0], penalty = [-1,0,0,0,0,0];

export function checkHarrowing(path: string) {
  const { fresh,run,cells,press } = pools(path);
  assert.equal(cells.length,18);
  assert.equal(fresh().actions.length,12);

  let tested = 0;
  for (const {alignment,opposite,draw,counts,penalty} of readings()) {
    const f = fresh("3 days");
    if (alignment === "N") {
      run(f, { alignment });
      press(f, opposite);
    }
    const result = run(f,{alignment,draw});
    assert.deepEqual([...String(f.root.Notes).slice(2,20)].map(Number),counts);
    assert.deepEqual(f.actions.map(a => !!a.shown),counts.filter((_,i) => i%3 !== 2).map(Boolean));
    assert.deepEqual(result,[penalty,zero]);
    assert.equal(f.root.info,"SpInfo.mockID");
    assert.equal(f.root.pDuration,"3 days");
    assert.deepEqual(run(structuredClone(f),{alignment,loading:true}),result);
    assert.deepEqual(run(f,{alignment}),result);
    tested++;
  }
  assert.equal(tested,648);
  const neutral = fresh();
  assert.deepEqual(run(neutral,{alignment:"N"}),[zero,zero]);
  assert.equal(neutral.root.pAdjust,1);
  assert.match(String(neutral.root.abText2),/Choose an option below/);
  assert.equal(neutral.root.pDuration,"");
  assert.equal(neutral.root.abValue,2);
  press(neutral,"LG");
  run(neutral,{alignment:"N",draw:firstNine});
  assert.equal(String(neutral.root.Notes).slice(2,5),"711");
}

export function checkSpending(path: string) {
  const { fresh,run,press } = pools(path);
  const f = fresh(), {root,actions,labels} = f;
  assert.deepEqual(run(f,{draw:cards}),[penalties,zero]);
  const first = actions[0]!, reflex = actions[3]!, crown = actions.at(-1)!;
  assert.match(labels.row0!,/2 \/ 2$/);
  assert.equal(root.livename,"Harrowing (4/4)");
  assert.equal(first.livename,"Harrowing - Attack +1 (2/2)");
  assert.match(labels.row2!,/Attack.*-1$/);
  const original = root.Notes;
  root.pAdjust = 1;
  assert.deepEqual(run(f),[penalties,zero]);
  assert.equal(labels.summary,"9 / 9 assigned");
  assert.match(labels.row2!,/Attack -1/);
  root.pAdjust = 0;
  assert.deepEqual(run(f),[penalties,zero]);
  assert.equal(root.Notes,original);
  first.abilActive = 1;
  assert.deepEqual(run(f),[penalties,attack]);
  assert.equal(root.abValue,1);
  assert.equal(root.abText2,"");
  assert.match(labels.row0!,/2 \/ 2  \x95$/);
  assert.equal(first.livename,"Harrowing - Attack +1 (2/2)");
  reflex.abilActive = 1;
  assert.deepEqual(run(f),[penalties,attack]);
  assert(!reflex.abilActive);
  root.pIsOn = 0;
  assert.deepEqual(run(f),[zero,zero]);
  assert.match(labels.row0!,/2 \/ 2$/);
  assert.doesNotMatch(labels.row0!,/\x95/);
  assert.match(labels.row2!,/\{text .*-1$/);
  root.pIsOn = 1;
  assert.deepEqual(run(f),[penalties,attack]);
  first.abilActive = 0;
  assert.deepEqual(run(f,{loading:true}),[penalties,attack]);
  assert(first.abilActive);
  first.abilActive = 0;
  assert.deepEqual(run(f),[penalties,zero]);
  assert.match(labels.row0!,/1 \/ 2$/);
  assert.equal(first.livename,"Harrowing - Attack +1 (1/2)");
  assert.equal(root.livename,"Harrowing (3/4)");
  assert.deepEqual(run(f),[penalties,zero]);
  for (const [action,bonus] of [[first,attack],[reflex,[0,2,0,0,0,0]],[crown,zero.map(() => 2)]] as const) {
    action.abilActive = 1;
    assert.deepEqual(run(f),[penalties,bonus]);
    assert.deepEqual(run(f,{existing:3}),[penalties,zero.map(() => 3)]);
    action.abilActive = 0;
    assert.deepEqual(run(f),[action === crown ? zero : penalties,zero]);
    assert(!action.shown);
    action.abilActive = 1;
    run(f);
    assert(!action.abilActive);
  }
  assert.match(labels.row0!,/\{text .*0 \/ 2$/);
  const spent = String(root.Notes);
  for (const on of [1,0,1]) {
    root.pIsOn = on;
    assert.deepEqual(run(f,{loading:!!on}),[zero,zero]);
    assert.equal(root.pIsOn,on);
    assert.equal(root.Notes,spent);
    assert.equal(root.livename,"Harrowing (0/4) - Ended");
    assert.match(labels.row2!,/\{text .*-1$/);
  }
  assert(actions.every(a => !a.shown));
  assert.equal(root.pDuration,"");
  assert.throws(() => press(f,"inc0"), /Hidden button/);
  assert(f.ui.edit_visible);
  root.pAdjust = 1;
  run(f);
  press(f,"inc0");
  assert.deepEqual(run(f),[penalties,zero]);
  assert.match(String(root.abText2),/Remove 1/);
  press(f,"dec0");
  assert.deepEqual(run(f),[zero,zero]);
  assert.equal(root.Notes,spent);
  const restored = structuredClone(f);
  // Reassign one Attack penalty to a use, keeping all nine cards assigned.
  press(restored, "dec2");
  run(restored);
  press(restored, "inc0");
  run(restored);
  assert.equal(restored.labels.summary, "9 / 9 assigned");
  restored.root.pAdjust = 0;
  assert.deepEqual(run(restored,{loading:true}),[[-1,...penalties.slice(1)],zero]);
  assert.equal(restored.root.livename,"Harrowing (1/5)");
  root.pAdjust = 0;
  run(f);
  assert(restored.actions[0]!.shown);
  assert.match(restored.labels.row0!, /1 \/ 3$/);

  root.pDuration = "8 days";
  root.pIsOn = 0;
  press(f,"Reroll");
  assert.deepEqual(run(f,{draw:firstNine}),[zero,zero]);
  assert.equal(root.pIsOn,0);
  assert.equal(root.pDuration,"8 days");
  assert.equal(root.livename,"Harrowing (8/8)");
  root.pIsOn = 1;
  assert.deepEqual(run(f),[penalty,zero]);
  first.abilActive = 1;
  assert.equal(run(f)[1][0],1);
  press(f,"Reroll");
  assert.deepEqual(run(f,{draw:[1,2,3,4,5,6,7,10,11]}),[zero,zero]);
  assert(!first.abilActive);
  assert.equal(root.livename,"Harrowing (9/9)");
  assert.deepEqual(run(f),[zero,zero]);
  assert.equal(root.pDuration,"8 days");
}

export function checkEditing(path: string) {
  const { fresh,run,press } = pools(path);
  const notes = fresh();
  notes.root.Notes = "Session notes";
  assert.deepEqual(run(notes),[zero,zero]);
  press(notes,"Reroll");
  assert.deepEqual(run(notes),[zero,zero]);
  assert.equal(notes.root.Notes,"Session notes");

  const f = fresh(), manual = {alignment:null}, first = f.actions[0]!;
  assert.deepEqual(run(f,manual),[zero,zero]);
  assert(f.ui.uses_visible && f.ui.lasting_visible && !f.ui.edit_visible && !f.ui.reroll_visible);
  assert(f.actions.every(a => !a.shown));
  press(f,"inc2");
  for (const alignment of [null,"N"]) {
    assert.deepEqual(run(f,{alignment}),[penalty,zero]);
    assert.match(String(f.root.abText2),/Add 8/);
  }
  for (let i = 0; i < 8; i++) press(f,"inc0");
  f.root.pAdjust = 0;
  assert.deepEqual(run(f,manual),[penalty,zero]);
  assert(first.shown);
  assert.equal(f.root.livename,"Harrowing (8/8)");
  for (let used = 1; used <= 8; used++) {
    first.abilActive = 1;
    assert.deepEqual(run(f,manual),[penalty,attack]);
    first.abilActive = 0;
    assert.deepEqual(run(f,manual),[used < 8 ? penalty : zero,zero]);
  }
  assert.equal(f.root.livename,"Harrowing (0/8) - Ended");

  const lasting = fresh();
  run(lasting,manual);
  for (const i of [2,5,8,11,14,17,2,2,2]) press(lasting,"inc"+i);
  lasting.root.pAdjust = 0;
  assert.deepEqual(run(lasting,manual),[[-5,-2,-2,-2,-2,-1],zero]);
  assert.equal(lasting.root.livename,"Harrowing (9 penalties)");
  lasting.root.pIsOn = 0;
  assert.deepEqual(run(lasting,manual),[zero,zero]);

  const legacy = fresh(saved);
  assert.deepEqual(run(legacy,{loading:true}),[penalties,attack]);
  assert.match(legacy.labels.row0!,/1 \/ 2  \x95$/);
  assert.equal(legacy.actions[0]!.livename,"Harrowing - Attack +1 (1/2)");
  legacy.root.pAdjust = 1;
  run(legacy);
  press(legacy,"dec0");
  assert.deepEqual(run(legacy),[penalties,zero]);
  press(legacy,"inc2");
  legacy.root.pAdjust = 0;
  assert.deepEqual(run(legacy),[[-3,...penalties.slice(1)],zero]);
  assert.match(legacy.labels.row2!,/-2$/);
  legacy.actions[3]!.abilActive = 1;
  assert.equal(run(legacy)[1][1],2);
}
