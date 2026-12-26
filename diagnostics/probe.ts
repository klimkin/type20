import { program as p } from "type20/core";
import { dataFile, type DataEntry } from "type20/herolab";

const id = "pT20Check",name = "Type20 Check";
const first = "thingid."+id+"1",second = "thingid."+id+"2",both = first+" | "+second;
const { set,when,eq,ne,present,absent,compareText,same,format,position,left,right,mid,stopIf,declare,cases } = p;
const buf = p.local("buf","string"),key = p.local("statekey","string");
const at = (i: p.Numeric) => mid(buf,i,1);
const validBuffer = [
  stopIf(ne(p.length(buf),11)),stopIf(present(compareText(left(buf,1),"T"))),
  stopIf(eq(position("012",at(1)),-1)),
  ...[2,5].flatMap(i => [
    stopIf(present(compareText(at(i)," "))),stopIf(eq(position("01",at(i+1)),-1)),stopIf(eq(position("12",at(i+2)),-1)),
  ]),
  stopIf(present(compareText(at(8)," "))),declare(key),set(key,format("|",right(buf,2),"|")),
  stopIf(eq(position("|RR|AR|RA|XR|RX|XA|AX|XX|",key),-1)),
];

function editCards() {
  const slot = p.local("slot"),pair = p.local("pair","string"),idx = p.local("idx");
  const mode = p.numberField("pMode"),amount = p.numberField("pAdjust"),duration = p.textField("pDuration");
  const card = p.selection("pChosen"),chosen = p.recordId(card.chosen);
  const restore = [set(mode,p.digit(at(idx))),set(amount,p.digit(at(p.sum(idx,1))))];
  return [
    declare(buf),declare(slot),declare(pair),declare(idx),
    set(p.numberField("pUsePicks"),1),set(p.textField("pCandExpr"),both),
    ...["Hammer","Key"].map((v,i) => set(p.tableText(p.self,"pModeTable",i),v)),
    set(buf,duration),when(absent(p.length(buf)),[set(buf,"T0 01 12 RR")]),...validBuffer,
    set(slot,0),when(present(card.selected),[cases([[same(chosen,id+"1"),[set(slot,1)]],[same(chosen,id+"2"),[set(slot,2)]]])]),
    p.allowEdits,when(present(slot),[
      set(idx,p.multiply(slot,3)),cases([
        [present(p.loading),restore],
        [ne(p.code(at(1)),p.sum(slot,48)),[...restore,set(buf,format("T",slot,right(buf,9)))]],
      ],[
        set(pair,format(p.character(p.sum(48,mode)),p.character(p.sum(48,amount)))),
        set(buf,format(left(buf,idx),pair,right(buf,p.subtract(9,idx)))),
      ]),
    ]),stopIf(present(p.loading)),
    when(absent(p.numberField("pIsOn")),[set(buf,format(left(buf,9),"RR"))]),
    when(present(compareText(buf,duration)),[set(duration,buf)]),
  ];
}

function ability() {
  const flags = p.local("flags","string"),cardNo = p.local("cardno");
  const active = p.numberField("abilActive"),title = p.textField("livename"),choices = p.textField("usrCandid1");
  const duration = p.textField("pDuration",p.root),card = p.selection("usrChosen1"),chosen = p.recordId(card.chosen);
  const a = left(flags,1),b = right(flags,1),armed = position(flags,"A");
  const add = (text: p.Text) => set(title,format(title,text));
  return [
    declare(flags),declare(buf),set(buf,duration),set(title,name+" - clear Duration"),...validBuffer,
    set(flags,right(buf,2)),p.allowEdits,
    when(absent(p.loading),[
      cases([[absent(active),[cases([
        [same(a,"A"),[set(flags,format("X",b))]],[same(b,"A"),[set(flags,format(a,"X"))]],
      ])]],[eq(armed,-1),[when(present(card.selected),[cases([
        [same(chosen,id+"1"),[when(same(a,"R"),[set(flags,format("A",b))])]],
        [same(chosen,id+"2"),[when(same(b,"R"),[set(flags,format(a,"A"))])]],
      ])])]]]),
      when(present(compareText(right(buf,2),flags)),[set(duration,format(left(buf,9),flags))]),
    ]),
    p.choose(active,eq(armed,-1),0,1),
    cases([
      [same(flags,"XX"),[set(choices,first+"&"+second),set(title,"Type20 ON - 2 USED"),p.stop]],
      [ne(position(flags,"X"),-1),[p.choose(choices,same(a,"X"),second,first),set(title,"Type20 ON - 1 used")]],
    ],[set(choices,both),set(title,"Type20 ON - 0 used")]),
    declare(cardNo),cases([[ne(armed,-1),[set(cardNo,p.sum(armed,1))]],
      [present(card.selected),[p.choose(cardNo,same(chosen,id+"1"),1,2)]]]),
    when(present(cardNo),[
      cases([[same(mid(flags,p.subtract(cardNo,1),1),"X"),[add(" - USED ")]],[present(active),[add(" - ACTIVE ")]]],[add(" - READY ")]),
      when(same(at(p.multiply(cardNo,3)),"0"),[add("Attack +")],[add("Reflex +")]),
      add(at(p.sum(p.multiply(cardNo,3),1))),
    ]),
  ];
}

function toggleScripts(revision: string) {
  const { numberField, textField, loading, timing, debug } = p;
  const active = numberField("pIsOn"), title = textField("livename");
  const scratch = textField("abText"), output = textField("pSource");
  const trace = ["T20 "+revision+" "+id+" ",timing," load=",loading," on=",active];
  const sample = (start: typeof scratch | string) => set(scratch,format(start,":",loading,active));
  return p.compilePrograms([
    p.on({ phase: "First", priority: 50 },[debug(format(...trace)),sample("T20:"+revision)],{ index: 1 }),
    p.on({ phase: "PreLevel", priority: 9900 },[debug(format(...trace)),sample(scratch)],{ index: 2 }),
    p.on({ phase: "Render", priority: 150000 },[
      p.choose(title,present(active),name+" - ON",name+" - OFF"),
      debug(format(...trace," label=",title)),sample(scratch),
      set(scratch,format(scratch,":",p.trimStart(title,name.length+3))),
      when(present(compareText(output,name)),[stopIf(present(compareText(left(output,4),"T20:")))]),
      stopIf(same(output,scratch)),p.allowEdits,set(output,scratch),
    ],{ index: 3 }),
  ]);
}

export default dataFile(name, (revision): DataEntry[] => {
  const description = "Choose a card, suit and bonus. Enable to try the cards on In-Play. Disable to reset uses. No character stats change.";
  return [
    ["thing", { id, name, compset: "InPlay", uniqueness: "useronce", description },
      ["fieldval", { field: "pSource", value: name }],
      ["fieldval", { field: "pIsOn", value: 0 }],
      ["fieldval", { field: "pMinimum", value: 1 }],
      ["fieldval", { field: "pMaximum", value: 2 }],
      ["fieldval", { field: "pAdjust", value: 1 }],
      ["fieldval", { field: "pUsePicks", value: 1 }],
      ["fieldval", { field: "pCandExpr", value: both }],
      ["tag", { group: "Adjustment", tag: "T20Card", name: "Card" }],
      ["tag", { group: "Helper", tag: "AdjSpell" }],
      ["tag", { group: "OthAdjCat", tag: "Spell" }],
      ["bootstrap", { thing: id + "A" }, ["containerreq", { phase: "First", priority: 500 }, "fieldval:pIsOn"]],
      ["bootstrap", { thing: id + "1" }],
      ["bootstrap", { thing: id + "2" }],
      ...p.compilePrograms([p.on({ phase: "PreLevel",priority: 9800 },editCards(),{ index: 4 })]),
      ...toggleScripts(revision),
    ],
    ["thing", { id: id + "1", name: "Card 1", compset: "SelectHelp" }],
    ["thing", { id: id + "2", name: "Card 2", compset: "SelectHelp" }],
    ["thing", { id: id + "A", name, compset: "Ability",
      description: "Select a mock bonus. Activate it, then turn it off to spend it. No stats change." },
      ["fieldval", { field: "usrCandid1", value: both }],
      ["fieldval", { field: "actName", value: "Activate" }],
      ["tag", { group: "ChooseSrc1", tag: "Thing" }],
      ["tag", { group: "Helper", tag: "ShowSpec" }],
      ["tag", { group: "Helper", tag: "SpecUp" }],
      ["tag", { group: "Hide", tag: "Statblock" }],
      ["tag", { group: "User", tag: "Activation" }],
      ["tag", { group: "User", tag: "NoAutoName" }],
      ...p.compilePrograms([p.on({ phase: "PreLevel",priority: 10000 },ability())]),
    ],
  ];
});
