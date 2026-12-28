import { compilePrograms, scheduled } from "../compiler/program";
import { initializeOrReset } from "../compiler/lifecycle";
import {
  absent,atLeast,eq,format,gt,local,lt,ne,numberField,present,subtract,
} from "./expressions";
import { length } from "../compiler/collections";
import { allowEdits,cases,declare,procedure,set,stop,stopIf,when,type Effects } from "../compiler/effects";
import { groupDraw } from "./group-draw";
import { apply } from "./pool-apply";
import { guardedCases } from "../patterns/draw";
import type { Thing } from "../compiler/document";
import type { PoolPlan } from "./pool-plan";
import { prepare,activation } from "./pool-lifecycle";
import { state as fields } from "./state";

const mode = fields.value(),request = numberField("pMode"),choice = numberField("abUserVal");
const hint = fields.text(2);

function choiceDisplay(plan: PoolPlan) {
  return [
    set(mode,0),
    ...guardedCases(plan, choices => choices[0].input === "DRAW" ? [set(mode,1)] : [
      when(ne(mode,3),[
        set(mode,2),
        cases(choices.map(({ input }) => [eq(choice,plan.choices.indexOf(input)+1),[set(mode,3)]])),
      ]),
    ]),
    ...(plan.reroll ? [] : [when(present(length(plan.state.layout.backing)),[set(mode,0)])]),
  ];
}

function initialize(plan: PoolPlan,readMode: Effects) {
  const { state,choices,reroll } = plan;
  const { input,matches,declarations,resolve,draw,result } = groupDraw(plan);
  const fresh = absent(length(state.layout.backing));
  const choose = choices.map((name,i) => when(eq(choice,i+1),[set(input,name)]));
  const selection = choices.length ? [...readMode,when(atLeast(mode,2),choose)] : [];
  const counters = plan.tracking?.editor === "counters";
  const validate = when(ne(matches,1),[...(!counters ? [when(fresh,[set(fields.adjustment,1)])] : []),stop]);
  return [
    ...declarations,
    ...initializeOrReset({
      fresh,
      ...(reroll && { reset: { skipWhen: ne(request,1),validate: state.verify } }),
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

function display(plan: PoolPlan,readMode: Effects) {
  const { n,ongoing,source: { name },state } = plan;
  const penalties = ongoing.every(p => p.mod.operation !== "program" && p.mod.delta < 0);
  const { allocated:total,granted,left,ended } = state;
  const lasting = local("nperm");
  const title = fields.name;
  const selectionMode = local("pickmode");
  const grid = plan.tracking?.editor === "counters";
  return [
    declare(lasting),set(fields.value(3),0),
    ...readMode,set(title,name+" - Set up"),
    ...(grid ? [set(hint,"0 / 0 remaining")] : [
      set(hint,plan.hints?.missing ?? plan.prompt),
      when(eq(mode,2),[set(hint,"Choose an option below or enter the effects manually.")]),
    ]),
    stopIf(absent(length(state.layout.backing))),
    grid ? set(title,name+" - Check saved data") : set(hint,"Check saved data before editing."),
    // A failed verification exits the script. Leave the editor locked
    // until all three segments have passed, even in an open edit session.
    declare(selectionMode),set(selectionMode,mode),set(mode,-1),
    ...state.summarize,set(mode,selectionMode),set(fields.value(3),ended),
    set(title,format(name+" (",left,"/",granted,")")),
    ...(plan.endWhen === "allConsumed" ? [when(present(ended),[set(title,format(title," - Ended"))])] : []),
    ...(ongoing.length ? [
      set(lasting,subtract(total,granted)),
      when(plan.endWhen === "manual" ? absent(left) : absent(granted),[cases([
        [eq(lasting,1),[set(title,name+(penalties ? " (1 penalty)" : " (1 effect)"))]],
        [gt(lasting,1),[set(title,format(name+" (",lasting,penalties ? " penalties)" : " effects)"))]],
      ])]),
    ] : []),
    ...(grid ? [
      set(hint,format(left," / ",granted," remaining")),
      when(ne(total,n),[set(title,format(name+" (",total,"/"+n+" assigned)"))]),
    ] : [
      set(hint,""),
      when(lt(total,n),[set(hint,format("Add ",subtract(n,total)," to reach "+n+".")),
        set(title,format(name+" - Edit ",total,"/"+n))]),
    ]),
  ];
}

export function poolScripts(plan: PoolPlan) {
  // Only a tracker with choices needs the selector both at draw time
  // and when rendering. Re-evaluate against the current pick each time.
  const selector = plan.choices.length ? procedure(plan.prefix+"Mode",{},() => choiceDisplay(plan)) : undefined;
  const readMode = selector ? [selector.invoke()] : choiceDisplay(plan);
  return {
    procedures: selector ? [selector.definition] : [],
    init: initialize(plan,readMode), prepare: prepare(plan),
    abilities: plan.size ? [ability(plan)] : [], apply: apply(plan), display: display(plan,readMode),
  };
}
