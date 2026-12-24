import assert from "node:assert/strict";
import { cards, data, firstNine, penalties, readings, rows, saved, zero } from "./reading";

export function checkRows(legacyPath: string, rowsPath: string) {
  const doc = data(legacyPath), master = doc.children[0]!;
  assert.equal(master.attr("name"),"Harrowing");
  assert.equal(master.attr("uniqueness"),"useronce");
  assert.equal(doc.children.length,10);
  const ids = new Set(doc.children.map(t => t.attr("id")));
  assert.equal(ids.size,10);
  assert(doc.children.every(t => t.tag === "thing" && t.attr("compset") === "InPlay"));
  assert.equal(master.all("bootstrap").length,9);
  master.all("bootstrap").forEach((boot,i) => {
    assert.equal(boot.attr("thing"),doc.children[i+1]!.attr("id"));
    boot.one("autotag",{tag:"AdjSpell"});
    assert.equal(boot.one("containerreq",{phase:"First",priority:"99"}).text,"hero#Custom.TsHrow"+(i+1));
  });
  assert.equal(doc.children.flatMap(t => t.all("eval")).length,31);
  const {fresh,run} = rows(doc.children);
  let tested = 0;
  for (const {alignment,opposite,draw,rows: expected,penalty} of readings()) {
    const state = fresh(alignment === "N" ? opposite : "DRAW");
    assert.deepEqual(run(state,{alignment,draw}),[penalty,zero]);
    assert.equal(String(state[0]!.pDuration).slice(9),expected.join(""));
    assert.equal(state[0]!.info,"SpInfo.mockID");
    assert.deepEqual(state.slice(1).map(f => f.pIsOn),expected.map(s => Number(s.endsWith("-"))));
    const restored = structuredClone(state);
    assert.deepEqual(run(restored,{alignment,loading:true}),[penalty,zero]);
    assert.deepEqual(run(restored,{alignment}),[penalty,zero]);
    tested++;
  }
  assert.equal(tested,648);
  const neutral = fresh(), owner = neutral[0]!;
  run(neutral,{alignment:"N"});
  assert.equal(owner.pDuration,"DRAW");
  assert.match(String(owner.livename),/Duration/);
  for (const names of [[],["Other"],["Harrowing","Harrowing"]]) {
    const catalog = names.map((name,i) => ({ fields:{ name,id:String(i) },tags:[] }));
    run(neutral,{alignment:"N",catalog});
    assert.equal(owner.info,undefined);
  }
  owner.pDuration = "CE";
  run(neutral,{alignment:"N",draw:firstNine});
  assert.equal(String(owner.pDuration).slice(9),"A1A1A1A1A2A1A1A1A-");

  let state = fresh();
  const attack = [1,0,0,0,0,0];
  assert.deepEqual(run(state,{draw:cards}),[penalties,zero]);
  assert.equal(state[0]!.pDuration,"RRPRPPRPPA1A1A-R2R-F-C2C-S-");
  state[1]!.pIsOn = 1;
  assert.deepEqual(run(state),[penalties,attack]);
  assert.match(String(state[1]!.livename),/ACTIVE/);
  assert.match(String(state[2]!.livename),/READY/);
  state[2]!.pIsOn = 1;
  run(state);
  assert.equal(state[2]!.pIsOn,0);
  state[0]!.pIsOn = 0;
  assert.deepEqual(run(state),[zero,zero]);
  state[0]!.pIsOn = 1;
  assert.deepEqual(run(state),[penalties,attack]);
  state[1]!.pIsOn = 0;
  assert.deepEqual(run(state),[penalties,zero]);
  assert(!state[1]!.shown && state[2]!.shown);
  run(state);
  assert(!state[1]!.shown);
  state[0]!.pAdjust = 1;
  run(state);
  assert(state[1]!.shown);
  assert.match(String(state[1]!.livename),/USED/);
  assert.match(String(state[2]!.livename),/READY/);
  assert.match(String(state[0]!.abText),/#1 Attack \+1/);
  state[1]!.pIsOn = 1;
  state[3]!.pIsOn = 0;
  assert.deepEqual(run(state),[penalties,zero]);
  assert(state[3]!.pIsOn && !state[1]!.pIsOn);
  for (const [index,bonus] of [[2,attack],[4,[0,2,0,0,0,0]],[7,zero.map(() => 2)]] as const) {
    state[index]!.pIsOn = 1;
    assert.deepEqual(run(state),[penalties,bonus]);
    assert.deepEqual(run(state,{existing:3}),[penalties,zero.map(() => 3)]);
    state = structuredClone(state);
    assert.deepEqual(run(state,{loading:true}),[penalties,bonus]);
    state[index]!.pIsOn = 0;
    assert.deepEqual(run(state),[index === 7 ? zero : penalties,zero]);
  }
  assert.match(String(state[0]!.livename),/Ended/);
  assert(state.slice(1).every(f => /USED|ENDED/.test(String(f.livename))));
  state[0]!.pAdjust = 0;
  run(state);
  assert(state.slice(1).every(f => !f.shown));

  const legacy = fresh(saved);
  assert.deepEqual(run(legacy,{loading:true}),[penalties,attack]);
  assert(!legacy[1]!.shown && legacy[2]!.pIsOn);
  legacy[2]!.pIsOn = 0;
  run(legacy);
  assert.match(String(legacy[0]!.pDuration),/^XXP/);
  checkIndependentRows(ids, rowsPath);
}

function checkIndependentRows(legacy: Set<string>, path: string) {
  const doc = data(path);
  assert.equal(doc.children.length,9);
  const claimed = new Set<string>(), visibility = new Set<string>();
  function scenario(id: string, count: number, tag: string) {
    const parent = doc.one("thing",{id});
    parent.one("tag",{group:"Helper",tag});
    const parts = [parent];
    for (const boot of parent.all("bootstrap")) {
      boot.one("autotag",{group:"Helper",tag});
      const condition = boot.one("containerreq").text;
      assert(!visibility.has(condition));
      visibility.add(condition);
      const child = doc.one("thing",{id:boot.attr("thing")});
      assert(child.all("eval").some(e => e.text.includes(`delete[Helper.${tag}]`)));
      parts.push(child);
    }
    assert.equal(parts.length,count+1);
    for (const part of parts) {
      assert(!legacy.has(part.attr("id")) && !claimed.has(part.attr("id")));
      claimed.add(part.attr("id"));
    }
    return rows(parts);
  }
  const training = scenario("pT20Drill",3,"AdjSpell"), gift = scenario("pT20Gift",4,"AdjConfer");
  assert.equal(claimed.size,9);
  const drill = training.fresh(), morale = [0,0,0,0,0,3], stacked = [-2,0,0,0,0,0];
  assert.deepEqual(training.run(drill),[zero,morale]);
  assert.match(String(drill[1]!.livename),/ONGOING \+3 morale Initiative/);
  assert.equal(drill[0]!.pDuration,"PRRINABAB");
  for (const row of drill.slice(2)) {
    row.pIsOn = 1;
    assert.deepEqual(training.run(drill),[stacked,morale]);
    assert.match(String(row.livename),/ACTIVE -2 Attack/);
    row.pIsOn = 0;
    assert.deepEqual(training.run(drill),[zero,morale]);
    assert(!row.shown);
  }
  assert.match(String(drill[0]!.pDuration),/^PXX/);
  assert.doesNotMatch(String(drill[0]!.livename),/Ended/);
  drill[0]!.pAdjust = 1;
  assert.deepEqual(training.run(drill,{loading:true}),[zero,morale]);
  assert(drill.slice(2).every(f => String(f.livename).includes("USED")));

  const state = gift.fresh(), first = state[3]!, second = state[4]!;
  assert.deepEqual(gift.run(state),[stacked,zero]);
  first.pIsOn = 1;
  assert.deepEqual(gift.run(state),[stacked,zero.map(() => 2)]);
  assert.deepEqual(gift.run(state,{existing:3}),[stacked,zero.map(() => 3)]);
  second.pIsOn = 1;
  gift.run(state);
  assert(!second.pIsOn);
  first.pIsOn = 0;
  assert.deepEqual(gift.run(state),[stacked,zero]);
  assert(!first.shown);
  second.pIsOn = 1;
  assert.deepEqual(gift.run(state),[stacked,[1,0,0,0,0,0]]);
  second.pIsOn = 0;
  assert.deepEqual(gift.run(state),[zero,zero]);
  assert(state.slice(1).every(row => !row.shown));
  state[0]!.pAdjust = 1;
  gift.run(state,{loading:true});
  assert(state.slice(1).every(row => row.shown));
  assert.match(String(state[0]!.livename),/Ended/);
}
