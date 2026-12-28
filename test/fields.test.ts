import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { program as p } from "type20/core";
import { adjustment } from "type20/pf1";
import { input } from "../src/compiler/form";
import { compileProcedure } from "../src/compiler/program";

const build = (...programs: p.Program[]) => compile(adjustment({ id:"pField", name:"Field check", programs }));

test("finalized text follows the emitted script kind, including both validation contexts", () => {
  const target = p.child("wTest"), crit = p.textField("wCrit",target);
  const check = p.present(p.length(crit));
  expect(() => build(p.on("display",[p.append(p.state.name,crit)]))).toThrow("wCrit.text in eval:");
  expect(() => build(p.validate("Check",[check]))).toThrow("wCrit.text in evalrule");
  expect(build(p.prerequisite("Check",check))).toContain("hero.child[wTest].field[wCrit].text");
  expect(build(p.on("checkModifiers",[p.set(p.state.value(),p.numberField("wCrit",target))]))).toContain("field[wCrit].value");
  const body = [p.set(p.labelText,crit)];
  expect(JSON.stringify(input({ kind:"label", id:"range", body }))).toContain("field[wCrit].text");
  expect(JSON.stringify(input({ kind:"button", label:"Read", id:"read", actions:[p.set(p.state.name,crit)] }))).toContain("field[wCrit].text");
  expect(() => input({ kind:"button",label:"Write",id:"write",actions:[p.set(crit,"x")] })).toThrow("write wCrit.text");
  expect(() => compileProcedure({id:"sub",context:"pick",body})).toThrow("in procedure");
  expect(JSON.stringify(compileProcedure({id:"sub",context:"label",body}))).toContain("field[wCrit].text");
});

test("field types apply to nested reads, writes, filters and indexed fields", () => {
  const run = (action: p.Effect) => build(p.on("checkModifiers",[p.allowEdits, action]));
  expect(() => run(p.increase(p.numberField("Notes"),1))).toThrow("write Notes.value");
  expect(() => run(p.append(p.textField("pAdjust"),"1"))).toThrow("write pAdjust.text");
  expect(() => run(p.set(p.state.name,p.format("x",p.textField("BONUS"))))).toThrow("BONUS.text");
  expect(() => run(p.set(p.textField("name"),"New"))).toThrow("read-only");
  expect(() => run(p.set(p.state.value(),p.tableNumber(p.self,"pModeTable",0)))).toThrow("arrayvalue");
  expect(() => p.fieldTest("abText",p.present)).toThrow("abText.value");
  expect(() => run(p.set(p.state.name,p.textField("unlisted")))).toThrow("Declare");
  expect(() => p.state.savedText("wCrit")).toThrow("write wCrit.text");
  const custom = p.state.savedText("usrData");
  const numeric = p.numberField("usrData");
  expect(() => run(p.set(custom,p.format("",numeric)))).toThrow("Conflicting storage");
  expect(() => run(p.set(numeric,p.length(custom)))).toThrow("Conflicting storage");
  expect(run(p.set(custom,p.format("",p.numberField("usrData",p.root))))).toContain("root.field[usrData].value");
  expect(run(p.append(custom,custom))).toContain("field[usrData].text &= field[usrData].text");
  expect(() => run(p.set(p.state.name,p.textField("usrData")))).toThrow("Declare");
});

test("registered numeric expression fields reject text reads on direct builds (docs/property-testing.md Compiler checks)", () => {
  const fields = [
    "abDuration", "abilActive", "abilAct2", "abDC", "abImprove", "abUserVal", "abValue", "abValue2", "abValue3", "abValue5", "actUser",
    "Bonus", "Penalty", "ModCirc", "CompLevBas", "cOverSplRs", "cTotalLev", "gCost", "gIsEquip", "gWeight", "iCL",
    "pAdjust", "pIsOn", "pMode", "pUsePicks", "pUsePicks2", "rAC", "rHitDice", "rSpCastLev", "sCL",
    "skItem", "tACDodge", "tAtkBase", "tManSize", "trkUsed", "usrIndex", "wRanAtk", "wSizeMod",
    "xEffectLev", "xExtraLev", "xTotalLev",
  ];
  for (const id of fields) {
    expect(() => build(p.on("checkModifiers", [p.set(p.state.value(), p.numberField(id))]))).not.toThrow();
    expect(() => build(p.on("checkModifiers", [p.set(p.state.name, p.textField(id))])))
      .toThrow(new RegExp(id + "\\.text.*value"));
  }
});
