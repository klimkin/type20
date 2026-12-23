import { compilePrograms, scheduled } from "../compiler/program";
import { initializeOrReset } from "../compiler/lifecycle";
import {
  absent,atLeast,eq,expr,format,gt,local,lt,ne,numberField,parens,present,read,subtract,sum,textField,
} from "../compiler/expressions";
import { length } from "../compiler/collections";
import { allowEdits,cases,declare,increase,set,stop,stopIf,when } from "../compiler/effects";
import { groupDraw } from "./group-draw";
import { apply } from "./pool-apply";
import { drawPlan,guard } from "../patterns/draw";
import type { Thing } from "../compiler/document";
import { expiry } from "./pool-expiry";
import type { PoolPlan } from "./pool-plan";
import { prepare,activation } from "./pool-lifecycle";
import { state as fields } from "./state";

const mode = fields.value(),request = numberField("pMode"),choice = numberField("abUserVal");
const hint = fields.text(2),pending = fields.text(),duration = textField("pDuration");

function choiceDisplay(plan: PoolPlan) {
  return [
    set(mode,0),
    ...plan.cases.map(({ tags,input }) => when(guard(tags),[
      input === "DRAW" ? set(mode,1) : when(ne(mode,3),[
        set(mode,2),when(eq(choice,plan.choices.indexOf(input)+1),[set(mode,3)]),
      ]),
    ])),
    ...(plan.reroll ? [] : [when(present(length(plan.state.layout.backing)),[set(mode,0)])]),
  ];
}

function initialize(plan: PoolPlan) {
  const { n,state,choices,reroll } = plan;
  const { input,matches,declarations,resolve,draw,result } = drawPlan(plan);
  const old = local("old","string");
  const fresh = absent(length(state.layout.backing));
  const choose = choices.map((name,i) => when(eq(choice,i+1),[set(input,name)]));
  const selection = plan.poolView === "effects"
    ? (choices.length ? [...choiceDisplay(plan),when(atLeast(mode,2),choose)] : [])
    : [when(present(length(duration)),[set(input,expr<string>(s => `uppercase(${read(duration,s)})`))])];
  const validate = plan.poolView === "effects" ? [
    when(ne(matches,1),[when(fresh,[set(fields.adjustment,1)]),stop]),set(fields.adjustment,0),
  ] : [stopIf(ne(matches,1))];
  return [
    ...declarations,declare(old),allowEdits,set(pending,""),
    ...initializeOrReset({
      fresh,
      restore: state.legacy ? [set(old,duration),when(eq(length(old),3*n),[set(pending,old),stop])] : [],
      ...(reroll && { reset: { skipWhen: ne(request,1),validate: [state.layout.header,state.counts.verify] } }),
      initialize: [
        set(input,"DRAW"),...selection,...resolve,...validate,...draw,set(pending,result),
        ...(reroll ? [when(eq(request,1),[set(request,2),...(plan.tracking?.onReset ?? [])])] : []),
      ],
    }),
  ];
}

function ability(plan: PoolPlan): Thing {
  const { abilityId,source: { name } } = plan;
  const { toggle,title } = activation(plan);
  return ["thing", { id: abilityId, name: name + " bonus", compset: "Ability",
    description: plan.tracking?.activation ?? plan.instructions },
    ["tag", { group: "Helper", tag: "ShowSpec" }],
    ["tag", { group: "Helper", tag: "SpecUp" }],
    ["tag", { group: "Hide", tag: "Statblock" }],
    ["tag", { group: "User", tag: "Activation" }],
    ["tag", { group: "User", tag: "NoAutoName" }],
    ...compilePrograms([scheduled("PreLevel",9950,toggle,1),scheduled("Render",150001,title,2)]),
  ];
}

function display(plan: PoolPlan) {
  const { n,consumables,ongoing,source: { name },state } = plan;
  const penalties = ongoing.every(p => p.mod.operation !== "program" && p.mod.delta < 0);
  const uses = local("uses","string"),spent = local("spent"),remain = local("remain"),granted = local("granted");
  const total = local("total"),left = local("nleft"),lasting = local("nperm"),warn = local("warn","string");
  const count = (i: number) => parens(state.counts.at(i));
  const title = fields.name;
  const expires = plan.endWhen === "allConsumed" ? expiry(plan) : undefined;
  return [
    ...[uses,spent,remain,granted,total,left,lasting,warn].map(declare),
    ...choiceDisplay(plan),set(title,name+" - Set up"),set(hint,plan.hints?.missing ?? plan.prompt),
    when(eq(mode,2),[set(hint,"Choose an option below or enter the effects manually.")]),
    stopIf(absent(length(state.layout.backing))),set(hint,"Check saved data before editing."),
    state.layout.header,state.counts.verify,set(uses,state.readUses(state.layout.backing)),
    ...consumables.flatMap(({ slot,index,label }) => [
      set(spent,state.read(uses,slot)),set(remain,subtract(count(index),spent)),
      increase(left,remain),increase(granted,count(index)),
      when(lt(remain,0),[set(warn,format(label+" needs at least ",spent,"."))]),
    ]),
    ...ongoing.map(p => increase(lasting,count(p.index))),
    set(total,sum(granted,lasting)),set(title,format(name+" (",left,"/",granted,")")),
    ...(expires ? [...expires.effects,when(present(expires.ended),[set(title,format(name+" (",left,"/",granted,") - Ended"))])] : []),
    ...(ongoing.length ? [
      when(plan.endWhen === "manual" ? absent(left) : absent(granted),[cases([
        [eq(lasting,1),[set(title,name+(penalties ? " (1 penalty)" : " (1 effect)"))]],
        [gt(lasting,1),[set(title,format(name+" (",lasting,penalties ? " penalties)" : " effects)"))]],
      ])]),
    ] : []),
    when(absent(length(warn)),[cases([
      [gt(total,n),[set(remain,subtract(total,n)),set(warn,format("Remove ",remain," to reach "+n+"."))]],
      [lt(total,n),[set(remain,subtract(n,total)),set(warn,format("Add ",remain," to reach "+n+"."))]],
    ])]),
    when(present(length(warn)),[set(title,format(name+" - Edit ",total,"/"+n))]),
    set(hint,warn),
  ];
}

export function poolScripts(plan: PoolPlan) {
  return {
    init: initialize(plan), groupDraw: groupDraw(plan), prepare: prepare(plan),
    abilities: plan.size ? [ability(plan)] : [], apply: apply(plan), display: display(plan),
  };
}
