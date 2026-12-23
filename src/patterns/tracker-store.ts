import { base36,decimal,type CounterCodec } from "../compiler/counter";
import { allocate,flags } from "../compiler/packed";
import { state,type Saved } from "../compiler/state";
import { indexed,left,mid,right,replaceCell } from "../compiler/collections";
import { format,textField,root,type Field,type Text,type Numeric } from "../compiler/expressions";

export type TrackerStorage = {
  version: string;
  field?: Saved<string>;
  capacity?: number;
  codec?: CounterCodec;
};

export function trackerStore(groups: number,slots: number,max: number,options?: TrackerStorage) {
  const codec = options?.codec ?? (max > decimal.max ? base36 : decimal);
  const field = options?.field ?? state.notes;
  const version = options?.version ?? (max > decimal.max ? "P2" : "P1");
  if (max > codec.max) throw Error("Pool exceeds counter capacity");
  if (version === "P1" && codec.alphabet !== decimal.alphabet) throw Error("P1 needs decimal counters");
  if (field.id === "pDuration" || field.id === "pSource") throw Error("Tracker field conflicts with Adjust");
  const statuses = "RAP";
  const layout = allocate(version,{
    counts: codec.segment(groups),status: flags(statuses,slots),spent: codec.segment(slots),
  },field,options?.capacity);
  const { status,spent } = layout.fields;
  const read = (values: Text,index: Numeric) => codec.decode(indexed(values,slots).at(index));
  const put = (values: Field<string>,index: Numeric,amount: Numeric) =>
    replaceCell(values,slots,index,codec.encode(amount));
  return {
    ...layout.fields,layout,codec,statuses,legacy: version === "P1" && field.id === "Notes",
    parent: textField(field.id,root),
    read,put,
    readSpent: (saved: Text,index: Numeric) => codec.decode(indexed(saved,slots,1,spent.start).at(index)),
    readFlags: (saved: Text) => mid(saved,status.start,slots),
    readUses: (saved: Text) => right(saved,slots),
    update: (saved: Text,flags: Text,uses: Text) => format(left(saved,status.start),flags,uses),
    create: (counts: Text,flags: Text,uses: Text) => format(version,counts,flags,uses),
  };
}
