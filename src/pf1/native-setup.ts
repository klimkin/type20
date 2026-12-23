import type { NativeRecord,PolyForm,Procedure } from "../adjustment";
import { assignText,call,declare,repeatWhile,set } from "../compiler/effects";
import { definition,format,gt,local,self,subtract,tagList,type Target } from "../compiler/expressions";
import { left,length,position,right } from "../compiler/collections";
import { on,type Stage } from "./timing";
import { identifier } from "./validation";

// Classic exposes tagids on definitions but only allows pulltags on picks.
export function inheritTags(source: NativeRecord,group: string,destination: Target = self) {
  const allowed = local("allowed","string"),cut = local("cut");
  return [
    declare(allowed),declare(cut),set(allowed,format(tagList(definition(identifier(source.id)),group,","),",")),
    set(cut,position(allowed,",")),repeatWhile(gt(cut,0),[
      assignText(destination,left(allowed,cut)),set(allowed,right(allowed,subtract(length(allowed),cut,1))),
      set(cut,position(allowed,",")),
    ]),
  ];
}

export function nativeProcedure(stage: Stage,procedure: Procedure) {
  return on(stage,[call(identifier(procedure.id))]);
}

export function polyFormSetup({ source,procedures }: PolyForm) {
  const first = (priority: number) => ({ phase: "First",priority });
  return [
    on(first(100),inheritTags(source,"PolyAllow")),
    nativeProcedure(first(200),procedures.abilities),
    nativeProcedure(first(250),procedures.modifiers),
    nativeProcedure(first(10000),procedures.eligibility),
  ];
}
