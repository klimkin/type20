import { expr, read, type Numeric, type Text, type Expr } from "./expressions";
import { effect, set, type Effect } from "./effects";
import { stepper } from "./editor";
import { state, type Saved } from "./state";

type Segment = { count: number; initial: string; alphabet: string; numeric: boolean };
export const digits = (count = 1,initial = 0) =>
  ({ count,initial: String(initial),alphabet: "0123456789",numeric: true } as const);
export const flags = (alphabet: string,count = 1,initial = alphabet.charAt(0)) =>
  ({ count,initial,alphabet,numeric: false } as const);
type Cell<T extends number|string> = {
  start: number; count: number; initial: string; text: Expr<string>;
  at: (index?: number) => Expr<T>;
  put: (index: number,value: T | Expr<T>) => Effect;
  verify: Effect;
};
type Fields<S extends Record<string,Segment>> = {
  [K in keyof S]: Cell<S[K]["numeric"] extends true ? number : string>
};

export function allocate<S extends Record<string,Segment>>(version: string,schema: S,
  backing: Saved<string> = state.notes,capacity = 64) {
  if (!/^[A-Z][0-9]$/.test(version) || !Object.keys(schema).length ||
      !Number.isSafeInteger(capacity) || capacity < 3 || (backing.id === "Notes" && capacity > 64))
    throw Error("Invalid saved state layout");
  let empty = version;
  const fields = Object.fromEntries(Object.entries(schema).map(([name,spec]) => {
    const { count,initial,alphabet,numeric } = spec;
    const start = empty.length;
    if (!Number.isSafeInteger(count) || count < 1 || start+count > capacity ||
        !/^[A-Z0-9]+$/.test(alphabet) || initial.length !== 1 || !alphabet.includes(initial))
      throw Error("Invalid saved state layout: "+name);
    empty += initial.repeat(count);
    function offset(index: number) {
      if (!Number.isInteger(index) || index < 0 || index >= count) throw Error("Invalid saved counter: "+name);
      return start+index;
    }
    const at = (index = 0) => {
      const pos = offset(index);
      return expr<number|string>(s => {
        const char = `mid(${read(backing,s)},${pos},1)`;
        return numeric ? `asc(${char}) - 48` : char;
      },numeric ? 30 : 100);
    };
    const verify = effect(s => {
      const index = s.temporary("digitidx","number",() => "");
      return `for ${index} = ${start} to ${start+count-1}
  doneif (pos("${alphabet}",mid(${read(backing,s)},${index},1)) = -1)
next`;
    });
    function put(index: number,value: Text | Numeric) {
      const pos = offset(index);
      if (typeof value !== "object" && (String(value).length !== 1 || !alphabet.includes(String(value))))
        throw Error("Invalid saved value: "+name);
      return effect(s => {
        const sink = read(backing,s);
        const v = s.temporary("entry",numeric ? "number" : "string",id => id+" = "+read(value,s));
        const check = numeric ? `doneif (${v} < 0)\ndoneif (${v} > 9)\ndoneif (round(${v},0,-1) <> ${v})`
          : `doneif (length(${v}) <> 1)\ndoneif (pos("${alphabet}",${v}) = -1)`;
        return `${check}\n${sink} = left(${sink},${pos}) & ${v} & right(${sink},${empty.length-pos-1})`;
      });
    }
    return [name,{ start,count,initial: initial.repeat(count),at,put,verify,
      text: expr<string>(s => `mid(${read(backing,s)},${start},${count})`) }];
  })) as unknown as Fields<S>;
  const header = effect(s => {
    const source = read(backing,s);
    return `doneif (length(${source}) <> ${empty.length})\ndoneif (compare(left(${source},2),"${version}") <> 0)`;
  });
  const init = effect(s => {
    const source = read(backing,s);
    return `if (length(${source}) = 0) then\n  ${source} = "${empty}"\nendif`;
  });
  const verify = [header,...Object.values(fields).map(f => f.verify)];
  type Counter = { [K in keyof S]: S[K]["numeric"] extends true ? K : never }[keyof S];
  function buttons(name: Counter,index: number,max: number,id: string) {
    const field = fields[name];
    if (!Number.isInteger(index) || index < 0 || index >= field.count) throw Error("Invalid saved counter");
    return stepper({ field: backing,offset: field.start+index,length: empty.length,max,
      prepare: [init,header,field.verify],id });
  }
  return { fields,backing,empty,version,init,header,verify,buttons,reset: set(backing,empty) };
}
