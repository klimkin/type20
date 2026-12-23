import { key, numberField, selection, textField, type Field } from "./expressions";

export type Saved<T> = Field<T> & { id: string; storage: "saved" };
export type Calculated<T> = Field<T> & { id: string; storage: "calculated" };

function series(prefix: string,index: number,max: number) {
  if (!Number.isInteger(index) || index < 1 || index > max) throw Error("Invalid state slot: "+index);
  return prefix+index;
}
function saved<T>(id: string,field: Field<T>): Saved<T> {
  return { ...field,id,storage: "saved" };
}
function calculated<T>(id: string,field: Field<T>): Calculated<T> {
  return { ...field,id,storage: "calculated" };
}

export const state = {
  adjustment: saved("pAdjust",numberField("pAdjust")),
  index: saved("usrIndex",numberField("usrIndex")),
  savedText: (id: string) => saved(key(id),textField(id)),
  notes: saved("Notes",textField("Notes")),
  choice: (index: number) => selection(series("usrChosen",index,4)),
  skill: (index: number) => selection(series("gInnaSkl",index,3)),
  value: (index = 1) => {
    const id = index === 1 ? "abValue" : series("abValue",index,2);
    return calculated(id,numberField(id));
  },
  text: (index = 1) => {
    const id = index === 1 ? "abText" : series("abText",index,2);
    return calculated(id,textField(id));
  },
  name: calculated("livename",textField("livename")),
  shortName: calculated("shortname",textField("shortname")),
  cost: calculated("gCost",numberField("gCost")),
  weight: calculated("gWeight",numberField("gWeight")),
  casterLevel: calculated("iCL",numberField("iCL")),
};

export function repeat<T>(count: number,build: (index: number) => T): T[] {
  if (!Number.isSafeInteger(count) || count < 1) throw Error("Invalid repetition count");
  return Array.from({ length: count },(_,i) => build(i+1));
}
