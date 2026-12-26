import { adjustmentTag } from "./placement";
import { modify } from "./macros";
import {
  allowEdits,assignTag,assignText,cases,choose,declare,decrease,forEachThing,increase,removeTag,set,stop,stopIf,when,type Effects,
} from "../compiler/effects";
import { left,length,mid,position,range,right,same } from "../compiler/collections";
import {
  absent,child,compareText,eachThing,eq,format,hero,isRoot,loading,local,lt,matchAll,offset,ne,numberField,present,recordId,
  root,self,sum,tagged,textField,uppercase,
} from "./expressions";
import { drawPlan } from "../patterns/draw";
import type { Plan } from "../patterns/plan";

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

export function scripts(d: Plan) {
  const { n,layout,checks,mods,slots: rows } = d;
  const codes = checks.map(c => d.targetCode(c.key)).join("");
  const flags = local("flags","string"),alive = local("alive"),showAll = local("showall");
  const buf = local("buf","string"),i = local("i"),which = local("which"),nm = local("nm","string");
  const nleft = local("nleft"),hist = local("hist","string"),val = local("valstr","string"),mode = local("md","string");
  const flag = local("flag","string"),amount = local("amount","string"),cur = local("cur","string");
  const prev = local("prev","string"),armed = local("armed"),now = local("onnow");
  const bonus = local("bonus"),enabled = local("enabled"),gone = local("gone"),status = local("status","string");
  const writes = mods.map(m => when(same(amount,d.modifierCode(m.key)),[
    ...(m.operation === "maximum" ? [set(bonus,m.delta)] : []),
    ...checks.flatMap((check,k) => {
      if (!d.pairs.has(d.pairKey(check.key,m.key))) return [];
      const changes = m.operation === "program" ? m.run(1) : check.apply ? check.apply(m,1) : check.picks.map(id => m.operation === "maximum"
        ? modify("bonus",m.field,child(id),bonus,true)
        : (m.delta < 0 ? decrease : increase)(numberField(m.field,child(id)),Math.abs(m.delta)));
      return [when(eq(which,k),changes)];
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
  const overview = [
    ...[flags,buf,i,which,nm,nleft,hist,val,mode,flag,amount].map(declare),
    set(flags,left(duration,n)),set(buf,right(duration,2*n)),
    when(ne(length(duration),3*n),[set(name,d.source.name+" - "+d.prompt),stop]),
    set(nleft,0),set(hist,"Used: "),
    range(i,1,n,[
      set(flag,mid(flags,offset(i,1,-1),1)),
      cases([[same(flag,"X"),[
        set(which,position(codes,mid(buf,offset(i,2,-2),1))),
        set(amount,mid(buf,offset(i,2,-1),1)),...lookup,
        set(hist,format(hist,"#",i," ",nm," ",val,"  ")),
      ]],[present(compareText(flag,"P")),[increase(nleft,1)]]]),
    ]),
    set(mode,"Live"),when(present(history),[set(mode,"History")]),
    set(name,format(d.source.name+" - ",nleft," left - ",mode)),
    ...(d.endWhen === "allConsumed" ? [when(absent(nleft),[
      when(ne(position(flags,"X"),-1),[set(name,format(d.source.name+" - Ended - ",mode))],
        [set(name,format(d.source.name+" - Ongoing - ",mode))]),
    ])] : []),
    set(description,hist),
  ];
  const transition = (row: number) => [
    stopIf(absent(isRoot)),...[flags,prev,cur,armed,now].map(declare),
    set(flags,left(saved,n)),stopIf(ne(length(saved),3*n)),set(prev,mid(flags,row-1,1)),set(cur,prev),
    set(armed,position(flags,"A")),set(now,on),allowEdits,
    cases([[same(prev,"N"),[set(cur,"R")]],[absent(loading),[
      when(present(parent),[cases([
        [same(prev,"A"),[when(absent(now),[set(cur,"X")])]],
        [same(prev,"R"),[when(present(now),[when(lt(armed,0),[set(cur,"A")])])]],
      ])]),
    ]]]),
    when(present(compareText(prev,cur)),[
      set(saved,format(...(row > 1 ? [left(flags,row-1)] : []),cur,...(row < n ? [right(flags,n-row)] : []),right(saved,2*n))),
    ]),choose(on,same(cur,"A"),1,0),
  ];
  const read = (row: number) => [
    stopIf(absent(isRoot)),...[flags,buf,cur,which,amount,alive].map(declare),
    set(flags,left(saved,n)),stopIf(ne(length(saved),3*n)),set(buf,right(saved,2*n)),
    set(cur,mid(flags,row-1,1)),set(which,position(codes,mid(buf,2*row-2,1))),set(amount,mid(buf,2*row-1,1)),...life,
  ];
  const apply = (row: number) => [
    ...read(row),...[bonus,enabled,gone].map(declare),set(enabled,parent),set(gone,0),
    when(same(cur,"X"),[set(gone,1)]),...(expires ? [when(absent(alive),[set(gone,1)])] : []),allowEdits,
    when(present(gone),[set(on,0),when(absent(numberField("pAdjust",root)),[removeTag(self,"Helper",adjustmentTag(d.placement))]),stop]),
    when(same(cur,"P"),[set(on,enabled)]),stopIf(absent(enabled)),
    when(present(compareText(cur,"P")),[stopIf(present(compareText(cur,"A")))]),...writes,
  ];
  const pause = [absent(parent),[set(status,"PAUSED")]] as const;
  const label = (row: number) => [
    ...read(row),...[nm,status,val].map(declare),...lookup,set(status,"READY"),
    cases([[same(cur,"X"),[set(status,"USED")]],
      [same(cur,"P"),[set(status,"ONGOING"),expires ? cases([[absent(alive),[set(status,"ENDED")]],pause]) : when(...pause)]],
      [same(cur,"A"),[set(status,"ACTIVE"),when(...pause)]]]),
    set(name,format(layout.labelPrefix+row+" ",status," ",val," ",nm)),set(description,name),
  ];
  return { init: initialize(d),reference: spellReference(d),show,overview,transition,apply,label };
}
