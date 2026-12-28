import type { NativeRecord,PolyForm,Procedure } from "../adjustment";
import { assignText,call,declare,procedure,repeatWhile,set } from "../compiler/effects";
import { definition,format,gt,local,self,subtract,tagList,type Field,type Target,type Text } from "../compiler/expressions";
import { left,length,position,right } from "../compiler/collections";
import { on,type Stage } from "./timing";
import { identifier } from "./validation";

// Classic exposes tagids on definitions but only allows pulltags on picks.
function sourceTags(source: NativeRecord,group: string) {
  return format(tagList(definition(source.id),group,","),",");
}

function assignTags(allowed: Field<string>,destination: Target,initial?: Text) {
  const cut = local("cut");
  return [
    declare(cut),...(initial === undefined ? [] : [set(allowed,initial)]),
    set(cut,position(allowed,",")),repeatWhile(gt(cut,0),[
      assignText(destination,left(allowed,cut)),set(allowed,right(allowed,subtract(length(allowed),cut,1))),
      set(cut,position(allowed,",")),
    ]),
  ];
}

export function sharedTagTransfer(id: string) {
  return procedure(id,{formTags:"string"},({formTags}) => assignTags(formTags,self));
}

export function inheritTags(source: NativeRecord,group: string,destination: Target = self) {
  const allowed = local("allowed","string");
  return [declare(allowed),...assignTags(allowed,destination,sourceTags(source,group))];
}

function nativeProcedure(stage: Stage,procedure: Procedure) {
  return on(stage,[call(identifier(procedure.id))]);
}

export function polyFormSetup({ source,procedures }: PolyForm,transfer?: ReturnType<typeof sharedTagTransfer>) {
  const first = (priority: number) => ({ phase: "First",priority } as const);
  const inherit = transfer ? [transfer.invoke({formTags:sourceTags(source,"PolyAllow")})] :
    inheritTags(source,"PolyAllow");
  return [
    on(first(100),inherit),
    nativeProcedure(first(200),procedures.abilities),
    nativeProcedure(first(250),procedures.modifiers),
    nativeProcedure(first(10000),procedures.eligibility),
  ];
}
