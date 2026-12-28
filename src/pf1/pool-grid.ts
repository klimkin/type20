import { compileEditor,place,type Placement } from "../compiler/editor";
import { allowEdits,cases,declare,set,stopIf,when,type Effect,type Effects } from "../compiler/effects";
import { indexed,length,mid,same } from "../compiler/collections";
import { decimal } from "../compiler/counter";
import { type DataEntry,type Thing } from "../compiler/document";
import { absent,atLeast,attached,eq,format,gt,loading,local,lt,numberField,
  present,subtract,type Numeric,type Test } from "./expressions";
import { bindings,type poolControls } from "./pool-form";
import { renderEditor } from "./owner-form";
import type { PoolPlan } from "./pool-plan";
import { state as fields } from "./state";

type Pool = PoolPlan["pools"][number];
// A template can only bind fields owned by its pick. Keep the control,
// component set and child identifier together for each column.
const drawnColumn = { key:"C",compset:"InPlay",field:fields.userValue } as const;
const usedColumn = { key:"U",compset:"Tracker",field:fields.trackerUsed } as const;
type Column = typeof drawnColumn | typeof usedColumn;
const childId = (plan: PoolPlan,pool: Pool,column: Column) => plan.prefix+column.key+pool.index;
const counter = (plan: PoolPlan,pool: Pool) => {
  const pick = attached(childId(plan,pool,drawnColumn));
  const tracker = attached(childId(plan,pool,usedColumn));
  return { max: numberField(drawnColumn.field.id,pick),used: numberField(usedColumn.field.id,tracker),
    ready: numberField("pMode",pick),bound: numberField("trkMax",tracker) };
};

// The controls are an editable copy. Only accept a complete, valid edit
// from a previously displayed grid. Load, redraw and In-Play spending
// always flow the other way, from the saved reading to the controls.
function changes(plan: PoolPlan) {
  const { state,pools,consumables,size } = plan;
  const { backing,empty } = state.layout;
  const saved = local("snapshot","string"),candidate = local("candidate","string"),prior = local("prior","string");
  const exists = present(length(backing));
  const snapshot = [declare(saved),set(saved,empty),when(exists,[set(saved,backing)]),...state.inspect(saved)];
  // Only the child references are static. Pack their values once and
  // check the candidate with the same procedure used for loaded data.
  const drawn = pools.map(p => counter(plan,p).max);
  const used = consumables.map(p => counter(plan,p).used);
  const encode = (value:Numeric) => state.codec.encode(value);
  const spent = (data: typeof saved,slot:Numeric) => indexed(data,size,1,state.spent.start).at(slot);
  const read: Effects = [
    stopIf(present(loading)),stopIf(present(numberField("pMode"))),
    ...pools.map(p => stopIf(absent(counter(plan,p).ready))),
    ...snapshot,declare(candidate),declare(prior),set(prior,state.awards),
    // Out-of-range decimal values make the string too long. Other
    // alphabets need bounds before using the number as a string index.
    ...(state.codec.alphabet === decimal.alphabet ? [] : [...drawn,...used].flatMap(value => [
      stopIf(lt(value,0)),stopIf(gt(value,state.codec.max)),
    ])),
    set(candidate,state.create(format(...drawn.map(encode)),size ? state.readFlags(saved) : "",
      size ? format(...used.map(encode)) : "")),
    stopIf(same(candidate,saved)),...state.inspect(candidate),
    ...(size ? indexed(saved,size,1,state.status.start).each((flag,slot) => [
      when(same(flag,"R").inverse(),[
        stopIf(same(mid(prior,slot,1),mid(state.awards,slot,1)).inverse()),
        stopIf(same(spent(saved,slot),spent(candidate,slot)).inverse()),
      ]),
    ]) : []),
    allowEdits,set(backing,candidate),
  ];
  const counts = indexed(saved,pools.length,1,state.counts.start);
  const publish: Effects = [
    ...snapshot,allowEdits,
    ...pools.flatMap(p => {
      const { max,used,ready,bound } = counter(plan,p);
      return [
        set(ready,1),set(max,state.codec.decode(counts.at(p.index))),
        ...(p.consumable ? [set(bound,max),set(used,state.readSpent(saved,p.slot))] : []),
      ];
    }),
  ];
  return { read,publish };
}

// Center the headings over Classic's native incrSimple controls.
const counterWidth = 50, usedLeft = 68;
function template(plan: PoolPlan,column: Column): DataEntry {
  const { prefix } = plan;
  const {controls,position} = compileEditor({prefix,title:"Counters",width:counterWidth,height:30,content:[
    place({id:"count",kind:"counter",bind:column.field},0,3,"native"),
  ]});
  return ["template",{id:prefix+column.key,name:"Counters",compset:column.compset},
    ...controls,["position",{},position]];
}

export function counterGrid(plan: PoolPlan,controls: ReturnType<typeof poolControls>) {
  const { prefix,consumables,ongoing } = plan;
  const view = bindings(plan,controls);
  const width = 564, stride = 272, step = 32;
  const content: (Placement | Effect)[] = [];
  const cells: { template:string; thing:string; left:number; top:number; width:number; height:number }[] = [];
  const records: Thing[] = [];
  function cell(pool: Pool,column: Column,left: number,top: number) {
    const id = childId(plan,pool,column);
    records.push(["thing",{id,name:pool.label,compset:column.compset},
      ["tag",{group:"Helper",tag:"NoSelect"}],["tag",{group:"Helper",tag:"Helper"}]]);
    cells.push({template:prefix+column.key,thing:id,left,top,width:counterWidth,height:30});
  }
  const caption = (id:string,text:string,x:number,y:number,w:number,title = false) =>
    content.push(place({kind:"caption",id,text,title},x,y,w));
  // Evaluate each group's visibility once per position pass. A later pass
  // can have a different choice or a different saved reading.
  function visibility(name: string, ...tests: Test[]) {
    const flag = local(name);
    content.push(declare(flag),set(flag,0),cases(tests.map(test => [test,[set(flag,1)]])));
    return flag;
  }
  const mode = view.mode;
  const choose = view.choices.length ? visibility("choose",atLeast(mode,2)) : 0;
  content.push(place(view.heading,6,6,218,subtract(1,choose)),place({kind:"info",id:"info"},226,7,"native"));
  if (view.reroll) {
    const roll = visibility("roll",eq(mode,1),eq(mode,3));
    content.push(place(view.reroll,width-72,7,"native",roll));
  }
  let y = 38;
  if (view.choices.length) {
    // Share the header with the selector so ordinary draws have no empty rows.
    content.push(place(view.selection,4,8,220,choose));
    const slot = Math.max(58,...view.choices.map(c => c.label.length*8+20));
    const columns = Math.floor((width-252-(view.reroll ? 76 : 0))/slot);
    if (!columns) throw Error("Choice label exceeds counter grid width");
    view.choices.forEach((button,i) => content.push(place(button,252+i%columns*slot,7+step*Math.floor(i/columns),slot-6,choose)));
    y += step*(Math.ceil(view.choices.length/columns)-1);
  }
  const order = plan.tracking?.targetOrder?.map(target => target.key);
  function section(items: PoolPlan["pools"],bonus: boolean) {
    if (!items.length) return;
    const id = bonus ? "uses" : "lasting";
    const penalties = items.every(p => p.mod.operation !== "program" && p.mod.delta < 0);
    caption(id,bonus ? (view.positive ? "One-use bonuses" : "One-use effects") :
      penalties ? "Ongoing penalties" : "Ongoing effects",4,y,width-8,true);
    y += step;
    if (bonus) {
      for (const col of [0,1]) {
        const x = 10+col*stride;
        caption("cap"+col,plan.mode === "sample" ? "Drawn" : "Max",x+120,y,counterWidth);
        caption("spent"+col,"Used",x+120+usedLeft,y,counterWidth);
      }
      y += 26;
    }
    // Pair one-use amounts across each row. Read ongoing effects down
    // the first column, then the second, keeping tab order with the labels.
    const rows = Math.ceil(items.length/2);
    const sorted = order ? [...items].sort((a,b) => order.indexOf(a.checkKey)-order.indexOf(b.checkKey)) : items;
    sorted.forEach((p,i) => {
      const column = bonus ? i%2 : Math.floor(i/rows);
      const row = bonus ? Math.floor(i/2) : i%rows;
      const left = 10+column*stride,top = y+row*step;
      content.push(place(view.rows[p.index]!.caption,left,top+4,114));
      cell(p,drawnColumn,left+120,top);
      if (bonus) cell(p,usedColumn,left+120+usedLeft,top);
    });
    y += rows*step;
  }
  section(consumables,true);
  section(ongoing,false);
  const valid = visibility("valid",atLeast(mode,0));
  content.push(place(view.summary,10,y+5,238,valid));
  if (consumables.length) content.push(place({...view.hint,id:"remaining"},width-248,y+5,238,valid));
  const entries: DataEntry[] = [
    ...records,template(plan,drawnColumn),...(consumables.length ? [template(plan,usedColumn)] : []),
    ...renderEditor({prefix,title:view.title,width,height:y+38,content},cells),
  ];
  return { ...changes(plan),entries,children:records.map(([,row]) => ["bootstrap",{thing:row.id}] as const) };
}
