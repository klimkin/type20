import { integerInRange } from "./identity";
import { declaredText, type Field } from "./expressions";

export type Saved<T> = Field<T> & { id: string; storage: "saved" };
export type Calculated<T> = Field<T> & { id: string; storage: "calculated" };

export function series(prefix: string,index: number,max: number) {
  if (!integerInRange(index, 1, max)) throw Error("Invalid state slot: "+index);
  return prefix+index;
}
export function saved<T>(id: string,field: Field<T>): Saved<T> {
  return { ...field,id,storage: "saved" };
}
export function calculated<T>(id: string,field: Field<T>): Calculated<T> {
  return { ...field,id,storage: "calculated" };
}

export const notes = saved("Notes",declaredText("Notes"));

export function repeat<T>(count: number,build: (index: number) => T): T[] {
  if (!integerInRange(count, 1)) throw Error("Invalid repetition count");
  return Array.from({ length: count },(_,i) => build(i+1));
}
