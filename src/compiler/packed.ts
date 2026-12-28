import { checkShape, integerInRange } from "./identity";
import { counterCodec,decimal } from "./counter";
import { mid } from "./collections";
import { expr, read, destination, type Numeric, type Text, type Test, type Expr } from "./expressions";
import { effect, set, type Effect } from "./effects";
import { stepper } from "./editor";
import { notes, type Saved } from "./state";

type Segment = { count: number; initial: string; alphabet: string; numeric: boolean };
export const digits = decimal.segment;
export const flags = (alphabet: string,count = 1,initial = alphabet.charAt(0)) =>
  ({ count,initial,alphabet,numeric: false } as const);
type Cell<T extends number|string> = {
  start: number; count: number; initial: string; text: Expr<string>;
  at: (index?: number) => Expr<T>;
  put: (index: number,value: T | Expr<T>) => Effect;
  verify: Effect;
  check: (source: Text) => Effect;
};
type Fields<S extends Record<string,Segment>> = {
  [K in keyof S]: Cell<S[K]["numeric"] extends true ? number : string>
};

export function allocate<S extends Record<string,Segment>>(version: string,schema: S,
  backing: Saved<string> = notes,capacity = 64) {
  if (!/^[A-Z][0-9]$/.test(version) || !Object.keys(schema).length ||
      !integerInRange(capacity, 3) || (backing.id === "Notes" && capacity > 64))
    throw Error("Invalid saved state layout");
  let empty = version;
  const fields = Object.fromEntries(Object.entries(schema).map(([name,spec]) => {
    const { count,initial,alphabet,numeric } = spec;
    const start = empty.length;
    if (!integerInRange(count, 0) || start+count > capacity ||
        !/^[A-Z0-9]+$/.test(alphabet) || initial.length !== 1 || !alphabet.includes(initial))
      throw Error("Invalid saved state layout: "+name);
    const codec = numeric ? counterCodec(alphabet) : undefined;
    empty += initial.repeat(count);
    function offset(index: number) {
      if (!integerInRange(index, 0, count - 1)) throw Error("Invalid saved counter: "+name);
      return start+index;
    }
    const at = (index = 0) => {
      const pos = offset(index);
      const value = mid(backing,pos,1);
      return codec ? codec.decode(value) : value;
    };
    const check = (source: Text) => effect(s => {
      if (!count) return "";
      const index = s.temporary("digitidx","number",() => "");
      return `for ${index} = ${start} to ${start+count-1}
  doneif (pos("${alphabet}",mid(${read(source,s)},${index},1)) = -1)
next`;
    });
    function put(index: number,value: Text | Numeric) {
      const pos = offset(index);
      if (codec && typeof value === "number") codec.encode(value);
      if (typeof value === "string" && (value.length !== 1 || !alphabet.includes(value)))
        throw Error("Invalid saved value: "+name);
      return effect(s => {
        const sink = destination(backing,s);
        const v = s.temporary("entry",numeric ? "number" : "string",id => id+" = "+read(value,s));
        const output = codec ? read(codec.encode(expr<number>(() => v)),s) : v;
        const check = codec ? `doneif (${v} < 0)\ndoneif (${v} > ${codec.max})\ndoneif (round(${v},0,-1) <> ${v})`
          : `doneif (length(${v}) <> 1)\ndoneif (pos("${alphabet}",${v}) = -1)`;
        return `${check}\n${sink} = left(${sink},${pos}) & ${output} & right(${sink},${empty.length-pos-1})`;
      });
    }
    return [name,{ start,count,initial: initial.repeat(count),at,put,verify:check(backing),check,
      text: expr<string>(s => `mid(${read(backing,s)},${start},${count})`) }];
  })) as unknown as Fields<S>;
  if (empty.length === version.length) throw Error("Empty saved state layout");
  const headerFor = (value: Text) => effect(s => {
    const source = read(value,s);
    return `doneif (length(${source}) <> ${empty.length})\ndoneif (compare(left(${source},2),"${version}") <> 0)`;
  });
  const init = effect(s => {
    const source = read(backing,s);
    return `if (length(${source}) = 0) then\n  ${source} = "${empty}"\nendif`;
  });
  // Use the same guard as the owner's evaluations, including any checks
  // the owner adds after allocating the individual fields.
  const check = (source: Text) => [headerFor(source),...Object.values(fields).map(f => f.check(source))];
  const layout = { fields,backing,empty,version,init,header:headerFor(backing),buttons,reset: set(backing,empty),
    check,verify:check(backing) };
  type Counter = { [K in keyof S]: S[K]["numeric"] extends true ? K : never }[keyof S];
  function buttons(name: Counter,index: number,max: number,id: string,limits: { minimum?: Numeric; canIncrease?: Test } = {}) {
    checkShape(limits, { minimum: "value?", canIncrease: "value?" }, "Counter limits");
    const field = fields[name];
    if (!integerInRange(index, 0, field.count - 1)) throw Error("Invalid saved counter");
    return stepper({ codec: counterCodec(schema[name]!.alphabet),field: backing,offset: field.start+index,length: empty.length,max,
      prepare: [init,...layout.verify],id,...limits });
  }
  return layout;
}
