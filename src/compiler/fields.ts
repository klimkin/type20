import {
  declaredText, expr, key, numericFilter, prefix, read, self, writable,
  type Numeric, type Target, type Test, type Scope, type ScriptKind,
} from "./expressions";

type Storage = "text" | "value" | "arraytext" | "arrayvalue";
export type FieldInfo = { storage: Storage; saved?: boolean; finalizedText?: boolean; readOnly?: boolean };
type Registry = ReadonlyMap<string,FieldInfo>;

export function fieldBindings(registry: Registry) {
  function check(id: string, access: Storage, script: ScriptKind, writing = false) {
    const info = registry.get(key(id).toLowerCase());
    if (!info) {
      if (access === "text" || access === "arraytext")
        throw Error(`Unknown text field ${id} in ${script}. Declare its storage before use.`);
      return;
    }
    if (info.storage === access && !(writing && info.readOnly)) return info;
    if (!writing && access === "text" && info.finalizedText &&
        ["label","trigger","validate"].includes(script)) return info;
    const reason = info.finalizedText && access === "text" ? "finalized text is read-only in label, trigger or validate" :
      "storage is " + info.storage + (info.readOnly ? " (read-only)" : "");
    throw Error(`Cannot ${writing ? "write" : "read"} ${id}.${access} in ${script}: ${reason}`);
  }
  function field(id: string,p: Target,access: Storage,s: Scope,writing = false) {
    const info = check(id,access,s.script,writing);
    if (writing && info?.saved) s.savedWrite(id);
    const path = `${prefix(p,s)}field[${id}]`;
    if (!info) s.bindField(path,access);
    return path+"."+access;
  }
  function scalar<T>(id: string,p: Target,access: "value" | "text") {
    return writable<T>((s,writing) => field(id,p,access,s,writing));
  }
  return {
    numberField: (id: string,p = self) => scalar<number>(id,p,"value"),
    textField: (id: string,p = self) => scalar<string>(id,p,"text"),
    savedTextField(this: void, id: string) {
      if (registry.has(key(id).toLowerCase())) check(id,"text","eval",true);
      return declaredText(id);
    },
    heroValue: (id: string) => writable<number>((s,writing) => {
      if (check(id,"value",s.script,writing)?.saved && writing) s.savedWrite(id);
      return `herofield[${id}].value`;
    }),
    tableText: (p: Target,id: string,index: Numeric) => writable<string>((s,writing) =>
      `${field(id,p,"arraytext",s,writing)}[${read(index,s)}]`),
    tableNumber: (p: Target,id: string,index: Numeric) => expr<number>(s =>
      `${field(id,p,"arrayvalue",s)}[${read(index,s)}]`),
    fieldTest(this: void, id: string,test: (value: Numeric) => Test) {
      check(id,"value","exprreq");
      return numericFilter(id,test);
    },
  };
}
