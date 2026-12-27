import { compilePrograms, scheduled } from "../compiler/program";
import { initializeOrReset } from "../compiler/lifecycle";
import {
  absent,atLeast,eq,format,gt,local,lt,ne,numberField,parens,present,subtract,sum,
} from "./expressions";
import { length } from "../compiler/collections";
import { allowEdits,cases,declare,increase,set,stop,stopIf,when } from "../compiler/effects";
import { groupDraw } from "./group-draw";
import { apply } from "./pool-apply";
import { guard } from "../patterns/draw";
import type { Thing } from "../compiler/document";
import { expiry } from "./pool-expiry";
import type { PoolPlan } from "./pool-plan";
import { prepare,activation } from "./pool-lifecycle";
import { state as fields } from "./state";

const mode = fields.value(),request = numberField("pMode"),choice = numberField("abUserVal");
const hint = fields.text(2);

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
  const { state,choices,reroll } = plan;
  const { input,matches,declarations,resolve,draw,result } = groupDraw(plan);
  const fresh = absent(length(state.layout.backing));
  const choose = choices.map((name,i) => when(eq(choice,i+1),[set(input,name)]));
  const selection = choices.length ? [...choiceDisplay(plan),when(atLeast(mode,2),choose)] : [];
  const counters = plan.tracking?.editor === "counters";
  const validate = when(ne(matches,1),[...(!counters ? [when(fresh,[set(fields.adjustment,1)])] : []),stop]);
  return [
    ...declarations,
    ...initializeOrReset({
      fresh,
      ...(reroll && { reset: { skipWhen: ne(request,1),validate: state.layout.verify } }),
      initialize: [
        allowEdits,set(input,"DRAW"),...selection,...resolve,validate,...draw,
        ...(!counters ? [set(fields.adjustment,0)] : []),
        set(state.layout.backing,result),
        ...(reroll ? [when(eq(request,1),[set(request,2),...(plan.tracking?.onReset ?? [])])] : []),
      ],
    }),
  ];
}

function ability(plan: PoolPlan): Thing {
  const { abilityId,source: { name } } = plan;
  const { toggle,title,followUp } = activation(plan);
  return ["thing", { id: abilityId, name: name + " bonus", compset: "Ability",
    description: plan.tracking?.activation ?? plan.instructions },
    ["tag", { group: "Helper", tag: "ShowSpec" }],
    ["tag", { group: "Helper", tag: "SpecUp" }],
    ["tag", { group: "Hide", tag: "Statblock" }],
    ["tag", { group: "User", tag: "Activation" }],
    ["tag", { group: "User", tag: "NoAutoName" }],
    ...compilePrograms([scheduled("PreLevel",9950,toggle,1),
      ...(followUp.length ? [scheduled("PreLevel",9951,followUp,3)] : []),
      scheduled("Render",150001,title,2)]),
  ];
}

function display(plan: PoolPlan) {
  const { n,consumables,ongoing,source: { name },state } = plan;
  const penalties = ongoing.every(p => p.mod.operation !== "program" && p.mod.delta < 0);
  const uses = local("uses","string"),spent = local("spent"),remain = local("remain"),granted = local("granted");
  const total = local("total"),left = local("nleft"),lasting = local("nperm"),warn = local("warn","string");
  const count = (i: number) => parens(state.counts.at(i));
  const title = fields.name;
  const selectionMode = local("pickmode");
  // For one use paid on release the totals below already tell us if
  // every charge is spent. Other policies need the per-slot eligibility check.
  const grid = plan.tracking?.editor === "counters";
  const endedTitle = [set(title,format(name+" (",left,"/",granted,") - Ended")),
    ...(grid ? [set(fields.value(3),1)] : [])];
  function endStatus() {
    if (plan.endWhen !== "allConsumed") return [];
    if (!plan.policy.prepaid && plan.policy.cost === 1)
      return [when(present(granted),[when(absent(left),endedTitle)])];
    const expires = expiry(plan);
    return [...expires.effects,when(present(expires.ended),endedTitle)];
  }
  return [
    ...[uses,spent,remain,granted,total,left,lasting,...(grid ? [] : [warn])].map(declare),
    ...(grid ? [set(fields.value(3),0)] : []),
    ...choiceDisplay(plan),set(title,name+" - Set up"),
    ...(grid ? [] : [
      set(hint,plan.hints?.missing ?? plan.prompt),
      when(eq(mode,2),[set(hint,"Choose an option below or enter the effects manually.")]),
    ]),
    stopIf(absent(length(state.layout.backing))),
    grid ? set(title,name+" - Check saved data") : set(hint,"Check saved data before editing."),
    // A failed verification exits the script. Leave the editor locked
    // until all three segments have passed, even in an open edit session.
    declare(selectionMode),set(selectionMode,mode),set(mode,-1),
    ...state.layout.verify,set(mode,selectionMode),set(uses,state.readUses(state.layout.backing)),
    ...consumables.flatMap(({ slot,index,label }) => [
      set(spent,state.read(uses,slot)),set(remain,subtract(count(index),spent)),
      increase(left,remain),increase(granted,count(index)),
      ...(grid ? [] : [when(lt(remain,0),[set(warn,format(label+" needs at least ",spent,"."))])]),
    ]),
    ...ongoing.map(p => increase(lasting,count(p.index))),
    set(total,sum(granted,lasting)),set(title,format(name+" (",left,"/",granted,")")),
    ...endStatus(),
    ...(ongoing.length ? [
      when(plan.endWhen === "manual" ? absent(left) : absent(granted),[cases([
        [eq(lasting,1),[set(title,name+(penalties ? " (1 penalty)" : " (1 effect)"))]],
        [gt(lasting,1),[set(title,format(name+" (",lasting,penalties ? " penalties)" : " effects)"))]],
      ])]),
    ] : []),
    ...(grid ? [when(ne(total,n),[set(title,format(name+" (",total,"/"+n+" assigned)"))])] : [
      when(absent(length(warn)),[cases([
        [gt(total,n),[set(remain,subtract(total,n)),set(warn,format("Remove ",remain," to reach "+n+"."))]],
        [lt(total,n),[set(remain,subtract(n,total)),set(warn,format("Add ",remain," to reach "+n+"."))]],
      ])]),
      when(present(length(warn)),[set(title,format(name+" - Edit ",total,"/"+n))]),
      set(hint,warn),
    ]),
  ];
}

export function poolScripts(plan: PoolPlan) {
  return {
    init: initialize(plan), prepare: prepare(plan),
    abilities: plan.size ? [ability(plan)] : [], apply: apply(plan), display: display(plan),
  };
}
