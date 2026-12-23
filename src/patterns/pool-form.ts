import { renderEditor } from "../compiler/owner-form";
import type { PoolPlan } from "./pool-plan";
import { place, type Placement, type Editor } from "../compiler/editor";
import {
  absent,atLeast,eq,format,gt,labelText,local,lt,multiply,ne,numberField,parens,present,subtract,sum,textField,
} from "../compiler/expressions";
import { cases,declare,increase,set,stop,stopIf,when,type Effect,type Effects } from "../compiler/effects";
import { character,length,same } from "../compiler/collections";
import { state as fields } from "../compiler/state";
import type { Control } from "../compiler/form";

type Pool = PoolPlan["pools"][number];
const label = (id: string,body: Effects): Control => ({ kind: "label",id,body });
const dim = "{text 746c61}";

function caption(plan: PoolPlan,pool: Pool) {
  const { slot,label: name,target,mod,consumable,index } = pool;
  const { state } = plan;
  const amount = local("amount"),spent = local("spent"),remain = local("remain");
  const style = local("style","string"),mark = local("mark","string");
  const magnitude = mod.operation === "maximum" ? Math.abs(mod.delta) : multiply(amount,Math.abs(mod.delta));
  return label("row"+index,[
    ...[amount,spent,remain,style,mark].map(declare),
    set(labelText,name+"    0"),stopIf(ne(length(state.layout.backing),state.layout.empty.length)),
    set(amount,parens(state.counts.at(index))),set(labelText,format(name+"    ",amount)),
    ...(plan.poolView === "effects" ? [stopIf(present(fields.adjustment))] : []),
    when(absent(numberField("pIsOn")),[set(style,dim)]),
    ...(consumable ? [
      set(spent,state.spent.at(slot)),set(remain,subtract(amount,spent)),
      cases([
        [lt(remain,0),[set(labelText,format(name+"    Min ",spent)),stop]],
        ...(!plan.policy.prepaid ? [[absent(remain),[set(style,dim)]] as const] : []),
        [same(state.status.at(slot),"A"),[set(style,"{text 005a50}{b}"),set(mark,format("  ",character(149)))]],
        ...(plan.policy.prepaid ? [[lt(remain,plan.policy.cost),[set(style,dim)]] as const] : []),
      ]),
      set(labelText,format(style,name+"    ",remain," / ",amount,mark)),
    ] : [
      set(remain,magnitude),set(labelText,format(style,target+"    "+(mod.delta < 0 ? "-" : "+"),remain)),
    ]),
  ]);
}

function bindings(plan: PoolPlan) {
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
    buttons: state.layout.buttons("counts",pool.index,n,String(pool.index)),
  }));
  return {
    name,title: plan.tracking?.title ?? name+" reading",limit: n,initialized,total,totals,rows,
    editing: fields.adjustment,
    heading: { id: "heading",kind: "caption",text: "{size 44}{b}"+name } as const,
    edit: { id: "edit",kind: "toggle",bind: fields.adjustment,label: "Edit effects" } as const,
    hint: label("hint",[set(labelText,textField("abText2"))]),
    summary: label("summary",[declare(total),when(initialized,totals),set(labelText,format(total," / "+n+" assigned"))]),
    reroll: reroll ? {
      id: "reroll",kind: "button",label: "Reroll",actions: [set(numberField("pMode"),1)],
      confirm: "Replace all "+n+" results and reset spent uses? This cannot be undone.",
    } as const : undefined,
    selection: label("selection",[
      set(labelText,(plan.hints?.choice ?? "Choice")+(reroll ? " for next draw" : "")),
      ...choices.map((input,i) => when(eq(choice,i+1),[set(labelText,format(labelText,"   "+input))])),
    ]),
    choices: choices.map((input,i) => ({
      id: "pick"+i,kind: "button",label: input,actions: [set(choice,i+1)],
    } as const)),
    effects: plan.poolView === "effects",manual: plan.endWhen === "manual",
    positive: plan.consumables.every(p => p.mod.delta > 0),
  };
}

export type TrackerView = ReturnType<typeof bindings>;
export type TrackerEditor = (view: TrackerView) => Omit<Editor,"prefix">;

export function poolForm(plan: PoolPlan) {
  const build = plan.tracking?.editor ?? standardTracker;
  return renderEditor({ ...build(bindings(plan)),prefix: plan.prefix });
}

export function standardTracker(view: TrackerView) {
  const { title,limit: n,rows: pools,choices,reroll,effects,initialized,totals,total } = view;
  const consumables = pools.filter(p => p.consumable),ongoing = pools.filter(p => !p.consumable);
  const width = 536;
  const rows = Math.ceil(consumables.length / 2)+Math.ceil(ongoing.length / 2);
  const buttonWidth = Math.max(50,...choices.map(input => input.label.length*8+2));
  if (buttonWidth > width-28) throw Error("Choice label exceeds editor width");
  const stride = buttonWidth+30;
  const columns = Math.max(1,Math.floor((width-28)/stride));
  const choiceHeight = choices.length ? 26+32*Math.ceil(choices.length/columns) : 0;
  const height = 100+choiceHeight+(Math.max(rows,Math.min(pools.length,n)+1)+(ongoing.length ? 2 : 1))*32;
  const edit = local("editmode"),y = local("ypos"),x = local("xpos"),start = local("startrow");
  const step = local("stepwidth"),row = local("rowwidth"),show = local("showrow");
  const valid = local("valid"),choose = local("choose"),roll = local("roll");
  const mode = fields.value();
  const content: (Effect | Placement)[] = [
    ...[edit,y,x,start,step,total,row,show,valid,choose,roll].map(declare),
    set(edit,effects ? fields.adjustment : 1),when(initialized,[set(valid,1),...totals]),
    set(step,512),cases([[present(edit),[set(step,256)]],[gt(total,n),[set(step,256)]]]),
    set(row,subtract(step,12)),when(present(edit),[set(row,180)]),
    when(atLeast(mode,2),[set(choose,1)]),cases([[eq(mode,1),[set(roll,1)]],[eq(mode,3),[set(roll,1)]]]),
    set(y,70),
    place(view.heading,14,6,196),
  ];
  if (effects) content.push(place(view.edit,221,10,137,valid));
  content.push(place(view.hint,14,39,510),place(view.summary,360,height-33,165,edit));
  if (reroll) content.push(place(reroll,463,9,50,roll));
  if (effects && choices.length) {
    content.push(place(view.selection,14,66,500,choose));
    choices.forEach((button,i) => content.push(place(button,14+(i%columns)*stride,94+Math.floor(i/columns)*32,buttonWidth,choose)));
    content.push(when(present(choose),[increase(y,choiceHeight)]));
  }
  function section(id: string,title: string,items: typeof pools) {
    content.push(set(show,valid),when(present(edit),[set(show,1)]));
    if (!items.length) return;
    content.push(
      place({ id,kind: "caption",text: title,title: true },4,y,width-8,show),
      when(present(show),[increase(y,32)]),set(start,y),set(x,12),
    );
    for (const p of items) {
      content.push(
        set(show,edit),when(present(valid),[when(gt(p.count,0),[set(show,1)])]),
        place(p.caption,x,y,row,show),
        ...p.buttons.map((button,i) => place(button,sum(x,182+i*32),y,30,edit)),
        when(present(show),[increase(x,step),when(atLeast(x,524),[set(x,12),increase(y,32)])]),
      );
    }
    content.push(
      when(gt(x,12),[increase(y,32)]),set(show,0),when(eq(y,start),[when(present(valid),[set(show,1)])]),
      place({ id: id+"0",kind: "caption",text: dim+"None" },14,y,width-28,show),
      when(present(show),[increase(y,32)]),
    );
  }
  section("uses",view.positive ? "One-use bonuses" : "One-use effects",consumables);
  section("lasting",view.manual ? "Permanent effects" : "Ongoing effects",ongoing);
  return { title,width,height,content };
}
