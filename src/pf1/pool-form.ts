import { renderEditor } from "./owner-form";
import { expiry } from "./pool-expiry";
import type { PoolPlan } from "./pool-plan";
import { dim, standardTracker,type TrackerView } from "../patterns/pool-form";
import {
  absent,eq,format,labelText,local,lt,multiply,ne,numberField,parens,present,subtract,textField,
} from "./expressions";
import { cases,declare,increase,set,stop,stopIf,when,type Effects } from "../compiler/effects";
import { character,length,same } from "../compiler/collections";
import { state as fields } from "./state";
import type { Control } from "../compiler/form";

type Pool = PoolPlan["pools"][number];
const label = (id: string,body: Effects): Control => ({ kind: "label",id,body });

function caption(plan: PoolPlan,pool: Pool) {
  const { slot,label: name,target,mod,consumable,index } = pool;
  const { state } = plan;
  const amount = local("amount"),spent = local("spent"),remain = local("remain");
  const style = local("style","string"),mark = local("mark","string");
  const expires = plan.endWhen === "allConsumed" ? expiry(plan) : undefined;
  const magnitude = mod.operation === "program" ? amount : mod.operation === "maximum" ? Math.abs(mod.delta) : multiply(amount,Math.abs(mod.delta));
  return label("row"+index,[
    ...[amount,spent,remain,style,mark].map(declare),
    set(labelText,name+"    0"),stopIf(ne(length(state.layout.backing),state.layout.empty.length)),
    set(amount,parens(state.counts.at(index))),set(labelText,format(name+"    ",amount)),
    stopIf(present(fields.adjustment)),
    when(absent(numberField("pIsOn")),[set(style,dim)]),
    ...(!consumable && expires ? [...expires.effects,when(present(expires.ended),[set(style,dim)])] : []),
    ...(consumable ? [
      set(spent,state.spent.at(slot)),set(remain,subtract(amount,spent)),
      cases([
        [lt(remain,0),[set(labelText,format(name+"    Min ",spent)),stop]],
        ...(!plan.policy.prepaid ? [[plan.policy.cost === 1 ? absent(remain) : lt(remain,plan.policy.cost),[set(style,dim)]] as const] : []),
        [same(state.status.at(slot),"A"),[set(style,"{text 005a50}{b}"),set(mark,format("  ",character(149)))]],
        ...(plan.policy.prepaid ? [[lt(remain,plan.policy.cost),[set(style,dim)]] as const] : []),
      ]),
      set(labelText,format(style,name+"    ",remain," / ",amount,mark)),
    ] : [
      set(remain,magnitude),
      pool.ambiguous && mod.operation === "maximum" ? set(labelText,format(style,name)) :
        set(labelText,format(style,target+"    "+(mod.operation === "program" ? "" : mod.delta < 0 ? "-" : "+"),remain)),
    ]),
  ]);
}

export function bindings(plan: PoolPlan): TrackerView {
  const { source: { name },n,pools,choices,reroll,state } = plan;
  const initialized = eq(length(state.layout.backing),state.layout.empty.length);
  const total = local("total");
  const totals = pools.map(p => increase(total,parens(state.counts.at(p.index))));
  const choice = numberField("abUserVal");
  const rows = pools.map(pool => ({
    label: pool.label,index: pool.index,consumable: pool.consumable,
    count: parens(state.counts.at(pool.index)),
    spent: pool.consumable ? state.spent.at(pool.slot) : 0,
    caption: caption(plan,pool),
    buttons: state.layout.buttons("counts",pool.index,n,String(pool.index), {
      minimum: pool.consumable ? state.spent.at(pool.slot) : 0,
      canIncrease: lt(state.allocated, n),
    }),
  }));
  return {
    name,title: plan.tracking?.title ?? name,limit: n,initialized,total,totals,rows,
    mode: fields.value(),editing: fields.adjustment,
    heading: { id: "heading",kind: "caption",text: "{size 44}{b}"+name } as const,
    edit: { id: "edit",kind: "toggle",bind: fields.adjustment,label: "Edit effects" } as const,
    hint: label("hint",[set(labelText,textField("abText2"))]),
    summary: label("summary",[declare(total),when(initialized,totals),set(labelText,format(total," / "+n+" assigned"))]),
    reroll: reroll ? {
      id: "reroll",kind: "button",label: "Reroll",actions: [...state.layout.verify,set(numberField("pMode"),1)],
      confirm: "Replace all "+n+" results and reset spent uses? This cannot be undone.",
    } as const : undefined,
    selection: label("selection",[
      set(labelText,(plan.hints?.choice ?? "Choice")+(reroll ? " for next draw" : "")),
      ...choices.map((input,i) => when(eq(choice,i+1),[set(labelText,format(labelText,"   "+input))])),
    ]),
    choices: choices.map((input,i) => ({
      id: "pick"+i,kind: "button",label: input,actions: [set(choice,i+1)],
    } as const)),
    manual: plan.endWhen === "manual",
    cost: plan.policy.cost,
    positive: plan.consumables.every(p => p.mod.operation !== "program" && p.mod.delta > 0),
  };
}

export function poolForm(plan: PoolPlan) {
  const build = typeof plan.tracking?.editor === "function" ? plan.tracking.editor : standardTracker;
  return renderEditor({ ...build(bindings(plan)),prefix: plan.prefix });
}
