import assert from "node:assert/strict";
import { data, rows, zero } from "./reading";
import { script } from "./script";
import type { Fields } from "./expressions";

export function checkProbe(path: string) {
  const doc = data(path);
  const master = doc.one("thing",{ compset: "InPlay" }), ability = doc.one("thing",{ compset: "Ability" });
  assert.equal(doc.children.length,4);
  assert.equal(master.attr("id"),"pT20Check");
  assert.equal(master.attr("name"),"Type20 Check");
  const order = ["fieldval","tag","bootstrap","eval"];
  for (const thing of doc.children) {
    const ranks = thing.children.map(n => order.indexOf(n.tag));
    assert(ranks.every((n,i) => n >= 0 && (!i || n >= ranks[i-1]!)));
  }
  const cards = doc.children.filter(t => t.attr("compset") === "SelectHelp");
  assert.deepEqual(cards.map(t => t.attr("name")),["Card 1","Card 2"]);
  const a = cards[0]!.attr("id"), b = cards[1]!.attr("id");
  const boots = master.all("bootstrap");
  assert.equal(boots[0]!.one("containerreq").text,"fieldval:pIsOn");
  assert.deepEqual(boots.map(t => t.attr("thing")),[ability.attr("id"),a,b]);
  ability.one("tag",{ tag: "Activation" });
  ability.one("tag",{ group: "ChooseSrc1", tag: "Thing" });
  assert.equal(master.one("fieldval",{field:"pCandExpr"}).attr("value"),`thingid.${a} | thingid.${b}`);
  const {fresh,run} = rows([master],true);
  const state = fresh(), root = state[0]!;
  const prefix = master.one("eval",{ phase: "First" }).text.match(/T20 [0-9a-f]{8} pT20Check /)![0];
  for (const [load,on] of [[0,0],[1,0],[0,1],[0,0],[1,1]] as const) {
    root.pIsOn = on;
    const before = {...root}, trace: string[] = [];
    assert.deepEqual(run(state,{ loading: !!load,existing:3,trace }),[zero,zero.map(() => 3)]);
    const status = on ? "ON" : "OFF", livename = "Type20 Check - " + status;
    const snapshot = "T20:" + prefix.split(" ")[1] + `:${load}${on}`.repeat(3) + ":" + status;
    assert.deepEqual(root,{ ...before,shown: 1,livename,abText:snapshot,pSource:snapshot,
      "pModeTable[0]":"Hammer","pModeTable[1]":"Key" });
    const flags = ` load=${load} on=${on}`;
    assert.deepEqual(trace,[prefix+"First/50"+flags,prefix+"Pre-levels/9900"+flags,prefix+"Render/150000"+flags+" label="+livename]);
  }
  root.pSource = "Personal note";
  run(state);
  assert.equal(root.pSource,"Personal note");
  const picks = fresh(""), editor = picks[0]!;
  function select(id: string, mode: number, amount: number) {
    editor.pChosen = id;
    run(picks);
    assert.deepEqual([editor.pMode,editor.pAdjust],[mode,amount]);
  }
  select(a,0,1);
  assert.deepEqual([editor["pModeTable[0]"],editor["pModeTable[1]"]],["Hammer","Key"]);
  editor.pMode = 1;
  run(picks);
  select(b,1,2);
  editor.pMode = 0;
  run(picks);
  for (const id of [a,b,a]) {
    select(id,id === a ? 1 : 0,id === a ? 1 : 2);
    run(picks,{ loading:true });
    assert.deepEqual([editor.pMode,editor.pAdjust],id === a ? [1,1] : [0,2]);
  }
  const evaluate = script(ability.one("eval").text,"Pre-levels/10000");
  for (const [first,second] of [[a,b],[b,a]] as const) {
    const parent: Fields = {...editor,pIsOn:1};
    function choose(usrChosen1: string,abilActive: number,loading = false) {
      const f: Fields = {usrChosen1,abilActive};
      evaluate(f,{parent,loading,component:ability.attr("compset"),parentComponent:master.attr("compset")});
      return f;
    }
    assert.equal(choose("",1).abilActive,0);
    const effect = first === a ? "Reflex +1" : "Attack +2";
    assert.equal(choose(first,0).livename,"Type20 ON - 0 used - READY "+effect);
    const active = choose(first,1);
    assert.equal(active.abilActive,1);
    assert.equal(active.livename,"Type20 ON - 0 used - ACTIVE "+effect);
    assert.equal(choose(first,0,true).abilActive,1);
    assert.equal(choose(second,0).usrCandid1,"thingid."+second);
    assert.equal(choose(first,1).abilActive,0);
    assert.equal(choose(first,0).livename,"Type20 ON - 1 used - USED "+effect);
    assert.equal(choose(second,1).abilActive,1);
    assert.equal(choose(second,0).livename,"Type20 ON - 2 USED");
    assert(String(parent.pDuration).endsWith("XX"));
    assert.equal(choose(second,1).abilActive,0);
    const reset = fresh(String(parent.pDuration));
    run(reset);
    assert.equal(reset[0]!.pDuration,editor.pDuration);
    parent.pDuration = "Personal note";
    choose(first,1);
    assert.equal(parent.pDuration,"Personal note");
  }
}

if (import.meta.main) {
  checkProbe("output/Type20-Check-DSL.user");
  console.log("Verified Type20 Check timing, card choices, spending and reload.");
}
