import { compileEditor,place,portalWidth,type Placement } from "../compiler/editor";
import type { FixedTable } from "../compiler/form";
import { gizmo,inGizmo } from "../adjustment";
import { components } from "./components";
import { allowEdits,cases,declare,forEachPick,increase,set,stopIf,when,type Effect,type Effects } from "../compiler/effects";
import { indexed,length,mid,replaceCell,same } from "../compiler/collections";
import { type DataEntry,type Thing } from "../compiler/document";
import { absent,atLeast,each,eq,gt,loading,local,lt,numberField,
  divide,matchAny,present,select,subtract,sum,tagged,tagNumber,type Numeric,type Test } from "./expressions";
import { bindings,type poolControls } from "./pool-form";
import { renderEditor } from "./owner-form";
import type { PoolPlan } from "./pool-plan";
import { state as fields } from "./state";

type Pool = PoolPlan["pools"][number];
// A template can only bind fields owned by its pick. Keep the control,
// component set and child identifier together for each column.
const drawnColumn = { key:"C",compset:"InPlay",source:components.adjustments,field:fields.userValue } as const;
const usedColumn = { key:"U",compset:"Tracker",source:components.trackers,field:fields.trackerUsed } as const;
type Column = typeof drawnColumn | typeof usedColumn;
const childId = (plan: PoolPlan,pool: Pool,column: Column) => plan.prefix+column.key+pool.index;

// The controls are an editable copy. Only accept a complete, valid edit
// from a previously displayed grid. Load, redraw and In-Play spending
// always flow the other way, from the saved reading to the controls.
function changes(plan: PoolPlan) {
  const { state,pools,size } = plan;
  const { backing,empty } = state.layout;
  const saved = local("snapshot","string"),candidate = local("candidate","string"),prior = local("prior","string");
  const exists = present(length(backing));
  const snapshot = [declare(saved),set(saved,empty),when(exists,[set(saved,backing)]),...state.inspect(saved)];
  // Display order and iteration order are independent of the save. Each
  // child carries its one-based position within its own segment.
  const index = local("cellidx"),ready = numberField("pMode",each);
  const drawn = numberField(drawnColumn.field.id,each), used = numberField(usedColumn.field.id,each);
  function visit(column: Column, body: Effects) {
    const count = column === drawnColumn ? pools.length : size;
    if (!count) return [];
    return [forEachPick(inGizmo(gizmo(plan.entity),column.source),[
      set(index,subtract(tagNumber(each,"Value"),1)),
      stopIf(lt(index,0)),stopIf(atLeast(index,count)),...body,
    ])];
  }
  function collect(column: Column) {
    const amount = column === drawnColumn ? drawn : used;
    const segment = column === drawnColumn ? state.counts : state.spent;
    return visit(column,[
      ...(column === drawnColumn ? [stopIf(absent(ready))] : []),
      stopIf(lt(amount,0)),stopIf(gt(amount,state.codec.max)),
      increase(index,segment.start),
      replaceCell(candidate,empty.length,index,state.codec.encode(amount)),
    ]);
  }
  const spent = (data: typeof saved,slot:Numeric) => indexed(data,size,1,state.spent.start).at(slot);
  const read: Effects = [
    stopIf(present(loading)),stopIf(present(numberField("pMode"))),
    ...snapshot,declare(index),declare(candidate),declare(prior),set(prior,state.awards),
    // Missing slots leave an invalid cell, so a partial
    // edit can never replace a complete reading.
    set(candidate,state.create("?".repeat(pools.length),size ? state.readFlags(saved) : "","?".repeat(size))),
    ...collect(drawnColumn),...collect(usedColumn),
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
    ...snapshot,allowEdits,declare(index),
    ...visit(drawnColumn,[set(ready,1),set(drawn,state.codec.decode(counts.at(index)))]),
    ...(size ? visit(usedColumn,[
      set(numberField("trkMax",each),state.read(state.awards,index)),
      set(used,state.readSpent(saved,index)),
    ]) : []),
  ];
  return { read,publish };
}

// Center the headings over Classic's native incrSimple controls.
const counterWidth = 50, usedLeft = 68, step = 32;
function template(plan: PoolPlan,column: Column): DataEntry {
  const { prefix } = plan;
  const {controls,position} = compileEditor({prefix,title:"Counters",width:counterWidth,height:30,content:[
    place({id:"count",kind:"counter",bind:column.field},0,3,"native"),
  ]});
  return ["template",{id:prefix+column.key,name:"Counters",compset:column.compset},
    ...controls,["position",{},"height = "+step+"\n"+position]];
}

export function counterGrid(plan: PoolPlan,controls: ReturnType<typeof poolControls>) {
  const { prefix,consumables,ongoing } = plan;
  const view = bindings(plan,controls);
  const width = 564, stride = 272;
  const content: (Placement | Effect)[] = [];
  const tables: FixedTable[] = [];
  const records: Thing[] = [];
  function cell(pool: Pool,column: Column,row: number) {
    const id = childId(plan,pool,column);
    // Fixed tables sort by name. Only the private pick gets a row
    // number. The visible caption and saved slot stay independent.
    records.push(["thing",{id,name:String(row+1).padStart(2,"0")+" "+pool.label,compset:column.compset},
      ["tag",{group:"Value",tag:String(1+(column === drawnColumn ? pool.index : pool.slot))}],
      ["tag",{group:"Helper",tag:"NoSelect"}],["tag",{group:"Helper",tag:"Helper"}]]);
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
  // Center the title and help icon as one group over the left column.
  // A choice prompt replaces the title and needs the full header width.
  const leftCenter = (width-stride)/2, rightCenter = leftCenter+stride;
  const info = {kind:"info",id:"info"} as const;
  const halfTitle = divide(portalWidth(view.heading),2);
  const center = view.reroll ? leftCenter : width/2;
  const atChoice = (normal: Numeric,alternate: number) =>
    view.choices.length ? select(present(choose),alternate,normal) : normal;
  content.push(place(view.heading,subtract(center-12,halfTitle),10,"native",subtract(1,choose)),
    place(info,atChoice(sum(center-6,halfTitle),226),9,"native"));
  if (view.reroll) {
    const roll = visibility("roll",eq(mode,1),eq(mode,3));
    content.push(place({...view.reroll,large:true},atChoice(rightCenter-40,width-88),7,80,roll));
  }
  let y = 38;
  if (view.choices.length) {
    // Share the header with the selector so ordinary draws have no empty rows.
    content.push(place(view.selection,4,8,220,choose));
    const slot = Math.max(56,...view.choices.map(c => c.label.length*8+20));
    const columns = Math.floor((width-252-(view.reroll ? 88 : 0))/slot);
    if (!columns) throw Error("Choice label exceeds counter grid width");
    view.choices.forEach((button,i) => content.push(place(button,252+i%columns*slot,9+step*Math.floor(i/columns),slot-6,choose)));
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
    // the first column, then the second.
    const rows = Math.ceil(items.length/2);
    const sorted = order ? [...items].sort((a,b) => order.indexOf(a.checkKey)-order.indexOf(b.checkKey)) : items;
    const sides = bonus ? [0,1].map(i => sorted.filter((_,j) => j%2 === i))
      : [sorted.slice(0,rows),sorted.slice(rows)];
    sides.forEach((side,i) => {
      if (!side.length) return;
      const left = 10+i*stride;
      side.forEach((pool,row) => {
        content.push(place(view.rows[pool.index]!.caption,left,y+row*step+4,114));
        cell(pool,drawnColumn,row);
        if (bonus) cell(pool,usedColumn,row);
      });
      for (const column of bonus ? [drawnColumn,usedColumn] : [drawnColumn]) {
        tables.push({id:prefix+"T"+tables.length,component:column.source.component,template:prefix+column.key,
          left:left+120+(column === drawnColumn ? 0 : usedLeft),top:y,width:counterWidth,height:side.length*step,
          filter:matchAny(...side.map(p => tagged("thingid",childId(plan,p,column))))});
      }
    });
    y += rows*step;
  }
  section(consumables,true);
  section(ongoing,false);
  const valid = visibility("valid",atLeast(mode,0));
  const footer = y+2;
  content.push(place(view.summary,(consumables.length ? leftCenter : width/2)-stride/2,footer,stride,valid));
  if (consumables.length) content.push(place({...view.hint,id:"remaining"},rightCenter-stride/2,footer,stride,valid));
  const entries: DataEntry[] = [
    ...records,template(plan,drawnColumn),...(consumables.length ? [template(plan,usedColumn)] : []),
    ...renderEditor({prefix,title:view.title,width,height:footer+20,content},tables),
  ];
  return { ...changes(plan),entries,children:records.map(([,row]) => ["bootstrap",{thing:row.id}] as const) };
}
