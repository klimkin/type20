import { renderEditor } from "./owner-form";
import type { PoolPlan } from "./pool-plan";
import { dim, standardTracker,type TrackerView } from "../patterns/pool-form";
import {
  absent,eq,format,labelText,local,lt,multiply,ne,numberField,parens,present,subtract,sum,textField,type Numeric,type Text,
} from "./expressions";
import { cases,declare,procedure,set,stop,stopIf,when,type Effects } from "../compiler/effects";
import { compileProcedure } from "../compiler/program";
import { sharedStepper } from "../compiler/editor";
import { character,indexed,length,same } from "../compiler/collections";
import { state as fields } from "./state";
import type { Control } from "../compiler/form";

type Pool = PoolPlan["pools"][number];
const label = (id: string,body: Effects): Control => ({ kind: "label",id,body });

type Row = { rowName:Text; rowIndex:Numeric; rowSlot:Numeric };
type Lasting = { rowPrefix:Text; perDraw:Numeric; fixedBonus:Numeric };
function lastingValues({mod,ambiguous,target}: Pool) {
  const fixed = mod.operation === "maximum";
  const sign = mod.operation === "program" ? "" : mod.delta < 0 ? "-" : "+";
  return {
    rowPrefix: fixed && ambiguous ? "" : target+"    "+sign,
    perDraw: mod.operation === "program" ? 1 : fixed ? 0 : Math.abs(mod.delta),
    fixedBonus: fixed ? Math.abs(mod.delta) : 0,
  };
}

function rowBody(plan: PoolPlan,{rowName:name,rowIndex:index,rowSlot:slot}: Row,persistent?: Lasting) {
  const { state } = plan;
  const count = state.codec.decode(indexed(state.layout.backing,state.counts.count,1,state.counts.start).at(index));
  const active = () => same(indexed(state.layout.backing,plan.size,1,state.status.start).at(slot),"A");
  const used = () => state.readSpent(state.layout.backing,slot);
  const amount = local("amount"),spent = local("spent"),remain = local("remain");
  const style = local("style","string"),mark = local("mark","string");
  if (plan.tracking?.editor === "counters") return [
    set(labelText,format(dim,name)),stopIf(lt(fields.value(),0)),stopIf(absent(length(state.layout.backing))),
    declare(amount),set(amount,count),stopIf(absent(amount)),stopIf(absent(numberField("pIsOn"))),
    ...(plan.size ? [when(lt(slot,0),[stopIf(present(fields.value(3)))],[
      when(active(),[set(labelText,format("{text 005a50}{b}",name," ",character(149))),stop]),
      declare(spent),set(spent,used()),stopIf(eq(amount,spent)),
    ])] : []),
    set(labelText,name),
  ];
  function lasting({rowPrefix,perDraw,fixedBonus}: Lasting) {
    return [
      ...(plan.endWhen === "allConsumed" ? [when(present(fields.value(3)),[set(style,dim)])] : []),
      when(absent(length(rowPrefix)),[set(labelText,format(style,name)),stop]),
      set(remain,sum(fixedBonus,multiply(amount,perDraw))),
      set(labelText,format(style,rowPrefix,remain)),
    ];
  }
  return [
    ...[amount,spent,remain,style,mark].map(declare),
    set(style,""),...(persistent ? [] : [set(mark,"")]),
    set(labelText,format(name,"    0")),stopIf(ne(length(state.layout.backing),state.layout.empty.length)),
    set(amount,count),set(labelText,format(name,"    ",amount)),
    stopIf(present(fields.adjustment)),
    when(absent(numberField("pIsOn")),[set(style,dim)]),
    ...(persistent ? lasting(persistent) : [
      set(spent,used()),set(remain,subtract(amount,spent)),
      cases([
        [lt(remain,0),[set(labelText,format(name,"    Min ",spent)),stop]],
        ...(!plan.policy.prepaid ? [[plan.policy.cost === 1 ? absent(remain) : lt(remain,plan.policy.cost),[set(style,dim)]] as const] : []),
        [active(),[set(style,"{text 005a50}{b}"),set(mark,format("  ",character(149)))]],
        ...(plan.policy.prepaid ? [[lt(remain,plan.policy.cost),[set(style,dim)]] as const] : []),
      ]),
      set(labelText,format(style,name,"    ",remain," / ",amount,mark)),
    ]),
  ];
}

export function poolControls(plan: PoolPlan) {
  const grid = plan.tracking?.editor === "counters";
  const {state} = plan;
  const {layout} = state;
  const steps = grid ? undefined : sharedStepper(plan.prefix+"Step",{
    field:layout.backing,length:layout.empty.length,max:plan.n,codec:state.codec,
  },[]);
  const shared = (grid ? plan.pools : plan.consumables).length > 1 ?
    procedure(plan.prefix+"Label",{rowName:"string",rowIndex:"number",rowSlot:"number"},args => rowBody(plan,args),"label") : undefined;
  const lasting = !grid && plan.ongoing.length > 1 ? procedure(plan.prefix+"Last",{
    rowName:"string",rowIndex:"number",rowPrefix:"string",perDraw:"number",fixedBonus:"number",
  },args => rowBody(plan,{...args,rowSlot:-1},args),"label") : undefined;
  return {
    procedures: [shared,lasting,steps].flatMap(p => p ? [compileProcedure(p.definition)] : []),
    buttons(pool: Pool) {
      return steps?.buttons(String(pool.index),state.counts.start+pool.index,[layout.init,...state.verify],{
        minimum: pool.consumable ? state.spent.at(pool.slot) : 0,canIncrease: lt(state.allocated,plan.n),
      }) ?? [];
    },
    caption(pool: Pool) {
      const id = "row"+pool.index;
      const identity = {rowName:pool.label,rowIndex:pool.index};
      const args = {...identity,rowSlot:pool.slot};
      if (!grid && !pool.consumable) {
        const values = lastingValues(pool);
        return label(id,lasting ? [lasting.invoke({...identity,...values})] : rowBody(plan,args,values));
      }
      return label(id,shared ? [shared.invoke(args)] : rowBody(plan,args));
    },
  };
}

export function bindings(plan: PoolPlan,controls: ReturnType<typeof poolControls>): TrackerView {
  const { source: { name },n,pools,choices,reroll,state } = plan;
  const initialized = eq(length(state.layout.backing),state.layout.empty.length);
  const total = local("total");
  const totals = indexed(state.counts.text,pools.length).total(total,entry => state.codec.decode(entry));
  const choice = numberField("abUserVal");
  const rows = pools.map(pool => ({
    label: pool.label,index: pool.index,consumable: pool.consumable,
    count: parens(state.counts.at(pool.index)),
    spent: pool.consumable ? state.spent.at(pool.slot) : 0,
    caption: controls.caption(pool),buttons: controls.buttons(pool),
  }));
  return {
    name,title: plan.tracking?.title ?? name,limit: n,initialized,total,totals,rows,
    mode: fields.value(),editing: fields.adjustment,
    heading: { id: "heading",kind: "caption",text: "{size 44}{b}"+name } as const,
    edit: { id: "edit",kind: "toggle",bind: fields.adjustment,label: "Edit effects" } as const,
    hint: label("hint",[set(labelText,textField("abText2"))]),
    summary: label("summary",[declare(total),when(initialized,totals),set(labelText,format(total," / "+n+" assigned"))]),
    reroll: reroll ? {
      id: "reroll",kind: "button",label: "Reroll",actions: [...state.verify,set(numberField("pMode"),1)],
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

export function poolForm(plan: PoolPlan,controls: ReturnType<typeof poolControls>) {
  const build = typeof plan.tracking?.editor === "function" ? plan.tracking.editor : standardTracker;
  return renderEditor({ ...build(bindings(plan,controls)),prefix: plan.prefix });
}
