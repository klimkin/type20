import { place,type Placement,type Editor } from "../compiler/editor";
import { atLeast,eq,gt,local,present,subtract,sum,type Local,type Numeric,type Test } from "../compiler/expressions";
import { cases,declare,increase,set,when,type Effect,type Effects } from "../compiler/effects";
import type { Control } from "../compiler/form";
import type { Saved } from "../compiler/state";

type Button = Extract<Control,{ kind: "button" }>;
type TrackerRow = {
  label: string; index: number; consumable: boolean; count: Numeric; spent: Numeric;
  caption: Control; buttons: readonly Control[];
};
export type TrackerView = {
  name: string; title: string; limit: number; cost: number; initialized: Test;
  total: Local<number>; totals: Effects; rows: readonly TrackerRow[];
  mode: Numeric; editing: Saved<number>; heading: Control; edit: Control; hint: Control;
  summary: Control; reroll: Button | undefined; selection: Control; choices: readonly Button[];
  effects: boolean; manual: boolean; positive: boolean;
};
export type TrackerEditor = (view: TrackerView) => Omit<Editor,"prefix">;

export const dim = "{text 746c61}";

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
  const mode = view.mode;
  const content: (Effect | Placement)[] = [
    ...[edit,y,x,start,step,total,row,show,valid,choose,roll].map(declare),
    when(atLeast(mode,0),[
      set(edit,effects ? view.editing : 1),when(initialized,[set(valid,1),...totals]),
    ]),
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
  section("uses",view.cost > 1 ? "Charged effects" : view.positive ? "One-use bonuses" : "One-use effects",consumables);
  section("lasting",view.manual ? "Permanent effects" : "Ongoing effects",ongoing);
  return { title,width,height,content };
}
