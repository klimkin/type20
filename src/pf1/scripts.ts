import { adjustmentTag } from "./placement";
import { applyOutcome } from "./modifiers";
import {
  allowEdits,assignTag,assignText,cases,choose,declare,forEachThing,increase,removeTag,repeatWhile,set,stop,stopIf,when,type Effects,
} from "../compiler/effects";
import { left,length,mid,position,right,same } from "../compiler/collections";
import {
  absent,compareText,eachThing,eq,format,hero,isRoot,le,loading,local,lt,matchAll,offset,ne,numberField,present,recordId,
  root,self,subtract,sum,tagged,textField,uppercase,type Numeric,
} from "./expressions";
import { drawPlan } from "../patterns/draw";
import type { Plan, RowPlan } from "../patterns/plan";

const duration = textField("pDuration"),saved = textField("pDuration",root);
const on = numberField("pIsOn"),parent = numberField("pIsOn",root);
const history = numberField("pAdjust"),name = textField("livename"),description = textField("abText");

function initialize(plan: Plan) {
  const { declarations,input,matches,resolve,draw,result } = drawPlan(plan);
  return [
    ...declarations,set(input,uppercase(duration)),stopIf(eq(length(input),plan.n*3)),stopIf(present(loading)),
    ...resolve,stopIf(ne(matches,1)),...draw,allowEdits,set(duration,result),set(on,1),set(history,0),
  ];
}

export function spellReference({ source }: Plan): Effects {
  const ref = source.reference;
  if (!ref) return [];
  const found = local("found"),id = local("sref","string");
  return [
    declare(found),declare(id),set(found,0),
    forEachThing("BaseSpell",[
      when(same(textField("name",eachThing),ref.name ?? source.name),[
        increase(found,1),set(id,recordId(eachThing)),
      ]),
    ],matchAll(tagged("sLevel",ref.level),tagged("sSchool",ref.school))),
    when(eq(found,1),[assignText(self,format("SpInfo.",id))]),
  ];
}

export function scripts(d: RowPlan) {
  const { n,layout,checks,mods,slots: rows } = d;
  const codes = checks.map(c => d.targetCode(c.key)).join("");
  const flags = local("flags","string"),alive = local("alive"),showAll = local("showall");
  const buf = local("buf","string"),i = local("i"),which = local("which"),nm = local("nm","string");
  const nleft = local("nleft"),hist = local("hist","string"),val = local("valstr","string"),mode = local("md","string");
  const amount = local("amount","string"),cur = local("cur","string");
  const prev = local("prev","string"),armed = local("armed"),now = local("onnow");
  const enabled = local("enabled"),gone = local("gone"),status = local("status","string");
  const writes = mods.map(m => when(same(amount,d.modifierCode(m.key)),[
    ...checks.flatMap((check,k) => {
      if (!d.pairs.has(d.pairKey(check.key,m.key))) return [];
      return [when(eq(which,k),applyOutcome(check,m,1))];
    }),stop,
  ]));
  const expires = d.endWhen === "allConsumed";
  // Only a spent row proves that this reading ever had a use.
  const life = !expires ? [] : [
    set(alive,1),
    when(ne(position(flags,"X"),-1),["R","A","N"].map((code,index) =>
      (index ? increase : set)(alive,sum(position(flags,code),1)))),
  ];
  const lookup = [
    cases(checks.map((c,k) => [eq(which,k),[set(nm,c.label)]])),
    cases(mods.map(m => [same(amount,d.modifierCode(m.key)),[set(val,m.label)]])),
  ];
  const show = [
    ...[flags,showAll,alive].map(declare),set(flags,left(duration,n)),set(showAll,history),
    when(ne(length(duration),3*n),[set(showAll,1)]),...(expires ? [
      ...life,when(present(showAll),[set(alive,1)]),stopIf(absent(alive)),
    ] : []),
    ...rows.map(row => {
      const mark = [assignTag(hero,"Custom",layout.tagPrefix+row)];
      return cases([[present(compareText(mid(flags,row-1,1),"X")),mark],[present(showAll),mark]]);
    }),
  ];
  const transition = (row: Numeric) => [
    stopIf(absent(isRoot)),...[flags,prev,cur,armed,now].map(declare),
    set(flags,left(saved,n)),stopIf(ne(length(saved),3*n)),set(prev,mid(flags,subtract(row,1),1)),set(cur,prev),
    set(armed,position(flags,"A")),set(now,on),allowEdits,
    cases([[same(prev,"N"),[set(cur,"R")]],[absent(loading),[
      when(present(parent),[cases([
        [same(prev,"A"),[when(absent(now),[set(cur,"X")])]],
        [same(prev,"R"),[when(present(now),[when(lt(armed,0),[set(cur,"A")])])]],
      ])]),
    ]]]),
    when(present(compareText(prev,cur)),[
      set(saved,format(left(flags,subtract(row,1)),cur,right(saved,subtract(3*n,row)))),
    ]),choose(on,same(cur,"A"),1,0),
  ];
  const read = (row: Numeric) => [
    stopIf(absent(isRoot)),...[flags,buf,cur,which,amount,alive].map(declare),
    set(flags,left(saved,n)),stopIf(ne(length(saved),3*n)),set(buf,right(saved,2*n)),
    set(cur,mid(flags,subtract(row,1),1)),set(which,position(codes,mid(buf,offset(row,2,-2),1))),set(amount,mid(buf,offset(row,2,-1),1)),...life,
  ];
  const apply = (row: Numeric) => [
    ...read(row),...[enabled,gone].map(declare),set(enabled,parent),set(gone,0),
    when(same(cur,"X"),[set(gone,1)]),...(expires ? [when(absent(alive),[set(gone,1)])] : []),allowEdits,
    when(present(gone),[set(on,0),when(absent(numberField("pAdjust",root)),[removeTag(self,"Helper",adjustmentTag(d.placement))]),stop]),
    when(same(cur,"P"),[set(on,enabled)]),stopIf(absent(enabled)),
    when(present(compareText(cur,"P")),[stopIf(present(compareText(cur,"A")))]),...writes,
  ];
  const pause = [absent(parent),[set(status,"PAUSED")]] as const;
  const label = [
    ...life,set(status,"READY"),
    cases([[same(cur,"X"),[set(status,"USED")]],
      [same(cur,"P"),[set(status,"ONGOING"),expires ? cases([[absent(alive),[set(status,"ENDED")]],pause]) : when(...pause)]],
      [same(cur,"A"),[set(status,"ACTIVE"),when(...pause)]]]),
    set(name,format(layout.labelPrefix,i," ",status," ",val," ",nm)),set(description,name),stop,
  ];
  // Slot zero formats the history. A child starts at its own slot and
  // returns after one label, sharing the same decoding and name tables.
  const describe = local("describe"),data = local("reading","string");
  const display = (slot: Numeric) => [
    ...[data,flags,buf,i,which,nm,nleft,hist,val,mode,cur,amount,describe,status,alive].map(declare),
    when(present(slot),[
      stopIf(absent(isRoot)),set(data,saved),stopIf(ne(length(data),3*n)),set(i,slot),
    ],[
      set(data,duration),when(ne(length(data),3*n),[set(name,d.source.name+" - "+d.prompt),stop]),set(i,1),
    ]),
    set(flags,left(data,n)),set(buf,right(data,2*n)),set(nleft,0),set(hist,"Used: "),
    repeatWhile(le(i,n),[
      set(cur,mid(flags,offset(i,1,-1),1)),
      choose(describe,same(cur,"X"),1,slot),
      when(present(describe),[
        set(which,position(codes,mid(buf,offset(i,2,-2),1))),
        set(amount,mid(buf,offset(i,2,-1),1)),set(nm,""),set(val,""),...lookup,
        when(present(slot),label),
        set(hist,format(hist,"#",i," ",nm," ",val,"  ")),
      ],[when(present(compareText(cur,"P")),[increase(nleft,1)])]),
      increase(i,1),
    ]),
    set(mode,"Live"),when(present(history),[set(mode,"History")]),
    set(name,format(d.source.name+" - ",nleft," left - ",mode)),
    ...(d.endWhen === "allConsumed" ? [when(absent(nleft),[
      when(ne(position(flags,"X"),-1),[set(name,format(d.source.name+" - Ended - ",mode))],
        [set(name,format(d.source.name+" - Ongoing - ",mode))]),
    ])] : []),
    set(description,hist),
  ];
  return { init: initialize(d),reference: spellReference(d),show,display,transition,apply };
}
