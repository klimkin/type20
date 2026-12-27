import { compileEditor,place,type Placement } from "../compiler/editor";
import { allowEdits,declare,increase,set,stop,stopIf,when,type Effects } from "../compiler/effects";
import { character,length,same } from "../compiler/collections";
import { type DataEntry,type Thing } from "../compiler/document";
import { absent,atLeast,attached,select,eq,format,gt,labelText,loading,local,lt,ne,numberField,
  parens,present,subtract,type Numeric } from "./expressions";
import { bindings } from "./pool-form";
import { renderEditor } from "./owner-form";
import type { PoolPlan } from "./pool-plan";
import { state as fields } from "./state";
import { dim } from "../patterns/pool-form";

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
  const { state,pools,n } = plan;
  const { backing,empty,verify,version } = state.layout;
  const total = local("alloc"),saved = local("candidate","string"),flags = local("flags","string");
  const exists = present(length(backing)),previous = local("previous");
  const read: Effects = [
    stopIf(present(loading)),stopIf(present(numberField("pMode"))),
    declare(total),declare(saved),declare(flags),declare(previous),set(flags,state.status.initial),
    when(exists,[...verify,set(flags,state.status.text)]),
    ...pools.map(p => stopIf(absent(counter(plan,p).ready))),
    ...pools.flatMap(p => {
      const { max,used } = counter(plan,p);
      return [
        stopIf(lt(max,0)),increase(total,max),
        ...(p.consumable ? [
          stopIf(lt(used,0)),stopIf(gt(used,max)),
          when(exists,[when(same(state.status.at(p.slot),"R").inverse(),[
            set(previous,state.spent.at(p.slot)),stopIf(ne(used,previous)),
            set(previous,state.counts.at(p.index)),stopIf(ne(max,previous)),
          ])]),
        ] : []),
      ];
    }),
    stopIf(gt(total,n)),
    when(absent(total),[stopIf(absent(length(backing)))]),
    set(saved,format(version,...pools.map(p => state.codec.encode(counter(plan,p).max)),
      flags,...plan.consumables.map(p => state.codec.encode(counter(plan,p).used)))),
    stopIf(ne(length(saved),empty.length)),stopIf(same(saved,backing)),allowEdits,set(backing,saved),
  ];
  const publish: Effects = [
    when(exists,verify),allowEdits,
    ...pools.flatMap(p => {
      const { max,used,ready,bound } = counter(plan,p);
      return [
        set(ready,1),when(exists,[
          set(max,state.counts.at(p.index)),
          ...(p.consumable ? [set(bound,max),set(used,state.spent.at(p.slot))] : []),
        ],[set(max,0),...(p.consumable ? [set(bound,0),set(used,0)] : [])]),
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

function rowLabel(plan: PoolPlan,p: Pool): Effects {
  const { state } = plan;
  const name = p.label, count = local("amount"), spent = local("spent");
  return [
    set(labelText,dim+name),stopIf(lt(fields.value(),0)),stopIf(absent(length(state.layout.backing))),
    declare(count),set(count,state.counts.at(p.index)),stopIf(absent(count)),stopIf(absent(numberField("pIsOn"))),
    ...(p.consumable ? [
      when(same(state.status.at(p.slot),"A"),[set(labelText,format("{text 005a50}{b}"+name+" ",character(149))),stop]),
      declare(spent),set(spent,state.spent.at(p.slot)),stopIf(eq(count,spent)),
    ] : [stopIf(present(fields.value(3)))]),
    set(labelText,name),
  ];
}

export function counterGrid(plan: PoolPlan) {
  const { prefix,consumables,ongoing,state } = plan;
  const view = bindings(plan);
  const width = 564, stride = 272, step = 32;
  const content: Placement[] = [];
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
  const visible = (test: ReturnType<typeof eq>): Numeric => select(test,1,0);
  const mode = view.mode;
  const choose = visible(atLeast(mode,2));
  content.push(place(view.heading,6,6,218,visible(lt(mode,2))),place({kind:"info",id:"info"},226,7,"native"));
  if (view.reroll) content.push(place(view.reroll,width-72,7,"native",select(eq(mode,1),1,visible(eq(mode,3)))));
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
      content.push(place({kind:"label",id:"row"+p.index,body:rowLabel(plan,p)},left,top+4,114));
      cell(p,drawnColumn,left+120,top);
      if (bonus) cell(p,usedColumn,left+120+usedLeft,top);
    });
    y += rows*step;
  }
  section(consumables,true);
  section(ongoing,false);
  const total = local("granted"),used = local("spent");
  const valid = visible(atLeast(mode,0));
  content.push(place(view.summary,10,y+5,238,valid));
  if (consumables.length) content.push(place({kind:"label",id:"remaining",body:[
    declare(total),declare(used),when(view.initialized,consumables.flatMap(p => [
      increase(total,parens(state.counts.at(p.index))),increase(used,parens(state.spent.at(p.slot))),
    ])),set(labelText,format(subtract(total,used)," / ",total," remaining")),
  ]},width-248,y+5,238,valid));
  const entries: DataEntry[] = [
    ...records,template(plan,drawnColumn),...(consumables.length ? [template(plan,usedColumn)] : []),
    ...renderEditor({prefix,title:view.title,width,height:y+38,content},cells),
  ];
  return { ...changes(plan),entries,children:records.map(([,row]) => ["bootstrap",{thing:row.id}] as const) };
}
