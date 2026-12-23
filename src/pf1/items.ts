import {
  absent, allowEdits, append, assignTag, assignText, bonus, declare, distinct, divide, format, gt, increase,
  local, lt, multiply, numberField, on, present, recordId, removeTag, repeat, required, self, set, state,
  tagValue, textField, trimStart, when, type Bonus, type Effects, type Form, type Numeric, type Selection, type Target,
} from "../program";
import { catalog, type CatalogRecord, type Identity, tag } from "../compiler/records";
import { compileProcedure } from "../compiler/program";
import { whileEquipped } from "./catalog";
import { itemProcedures, ordinal, slotCheck, type Affinities, type Slot, type ItemProcedures } from "./item-policy";
import { groupedNames, listNames, rankSuffix, selectedCount, type GroupNames } from "./item-title";
import { purchaseForm, type PurchaseForm, type PickList, type RankFields } from "./item-editor";

type RankPolicy = { attribute: string; every: number; count: number; amount: Numeric };
type Range = { min: number; max: number };
type Apply = (pick: Target,amount: Numeric) => Effects;
type CustomItem = Identity & {
  form: PurchaseForm; layout?: (form: Form) => Form; checkSlot: string; affinity: Affinities; required: string;
  appearance?: { component: string; type: string; school: string };
  nameEffects?: (choices: readonly Selection[]) => Effects;
  count?: number; apply?: Apply; bonus?: Bonus;
  pricing: { base: number; extra: number; offSlot: number; formula?: (value: Numeric,base: number) => Numeric };
  caster: { multiplier: number; divisor?: number; extra: number };
} & (
  | { target: "ability"; initial: number; choices: readonly number[]; naming: GroupNames;
      initialPick?: string; ranks?: RankPolicy }
  | ({ target: "skill" } & Range)
  | ({ target: "custom"; label: string; controlPrefix?: string; component: string; affinityGroup: string; apply: Apply } & Range)
);
type Check = ReturnType<typeof slotCheck>;
type Shared = ReturnType<typeof itemProcedures>;
const slot = state.choice(4);
const { index: value,cost,casterLevel } = state;
const warning = state.value();

function rankFields(policy: RankPolicy): RankFields {
  if (!Number.isSafeInteger(policy.every) || policy.every < 1) throw Error("Invalid rank interval");
  const fields = repeat(policy.count,state.skill);
  return {
    fields,disabled: absent(tagValue(self,"CalcAttr",policy.attribute)),
    locked: fields.map((_,i) => lt(value,policy.every*(i+1))),
  };
}
function selectors(spec: CustomItem): PickList {
  const fields = repeat(spec.count ?? 3,spec.target === "skill" ? state.skill : state.choice);
  switch (spec.target) {
    case "skill": return { fields,label: "skill",component: "BaseSkill" };
    case "custom": return { fields,label: spec.label,component: spec.component,...(spec.controlPrefix && { prefix: spec.controlPrefix }) };
    case "ability": return {
      fields,layout: "attributes",label: "ability",component: "BaseAttr",choices: spec.choices,
      ...(spec.initialPick && { initial: spec.initialPick }),...(spec.ranks && { ranks: rankFields(spec.ranks) }),
    };
  }
}

function limits(spec: CustomItem,fields: Selection[]) {
  if (spec.target !== "ability") {
    if (!Number.isInteger(spec.min) || !Number.isInteger(spec.max) || spec.min < 1 || spec.max < spec.min)
      throw Error("Invalid bonus limits");
    return [when(lt(value,spec.min),[set(value,spec.min)]),when(gt(value,spec.max),[set(value,spec.max)])];
  }
  if (!spec.choices.includes(spec.initial) || spec.choices.some(n => !Number.isInteger(n) || n < 1))
    throw Error("Invalid ability bonus menu");
  const edits = [when(absent(value),[set(value,spec.initial)])];
  if (spec.ranks) {
    const id = spec.ranks.attribute;
    edits.push(when(present(selectedCount(fields,"IsAttr",id)),
      [assignTag(self,"CalcAttr",id)],[removeTag(self,"CalcAttr",id)]));
  }
  return edits;
}

export const squarePrice = (value: Numeric,base: number) => multiply(value,value,base);
function price({ pricing,caster }: CustomItem,fields: Selection[],check: Check) {
  if ([pricing.base,pricing.extra,pricing.offSlot].some(n => !Number.isFinite(n) || n < 0)) throw Error("Invalid item pricing");
  if (Object.values(caster).some(n => !Number.isFinite(n)) || (caster.divisor !== undefined && caster.divisor <= 0))
    throw Error("Invalid caster level formula");
  const base = local("bc");
  return [
    set(casterLevel,multiply(caster.divisor ? divide(value,caster.divisor) : value,caster.multiplier)),
    declare(base),set(base,(pricing.formula ?? squarePrice)(value,pricing.base)),set(cost,base),check.bind,
    ...fields.map((field,i) => when(present(field.selected),[
      ...(i ? [increase(cost,multiply(base,pricing.extra)),increase(casterLevel,caster.extra)] : []),
      check.invoke({},field.chosen),
      when(present(check.parameters.offslot),[
        increase(cost,multiply(base,pricing.offSlot)),i ? increase(warning,2**i) : set(warning,1),
      ]),
    ])),
  ];
}

function unique(label: string,fields: Selection[],start: number,ordered = false) {
  return distinct(fields,pick => textField(ordered ? "aAbbr" : "name",pick),
    (a,b) => `${ordinal(b+1)} ${label} should be different from ${ordinal(a+1)} one`,
    { start,sequential: ordered,reverseFirst: !ordered });
}

function validations(spec: CustomItem,{ fields,label,ranks }: PickList) {
  const chooseSlot = required(slot,"Choose item slot",2);
  const ability = spec.target === "ability";
  const choices = unique(label,fields,ability ? 3 : 9,ability);
  const pick = required(fields[0]!,spec.required,ability ? 1 : 6);
  if (!ability) return [...choices.slice(1),chooseSlot,pick,...choices.slice(0,1)];
  return [
    chooseSlot,...choices,
    ...(ranks ? [
      ...ranks.fields.map((field,i) => required(field,`Choose ${ordinal(i+1)} skill to add ranks to`,6+i,ranks.disabled,ranks.locked[i]!)),
      ...unique("skill",ranks.fields,9),
    ] : []),pick,
  ];
}

function configure(spec: CustomItem,shared: Shared,check: Check): CatalogRecord {
  const list = selectors(spec);
  const { fields,ranks } = list;
  const rankPolicy = spec.target === "ability" ? spec.ranks : undefined;
  const kind = spec.bonus ?? (spec.target === "ability" ? "enhancement" : "competence");
  const apply: Apply = spec.apply ?? ((p,n) => [bonus(kind,p,n)]);
  const editor = purchaseForm(spec.form,list,slot,shared.warning.invoke());
  const location = local("slot","string");
  const appearance = spec.appearance ?? { component: "Wondrous",type: "Wonder",school: "Enchant" };
  return {
    identity: spec,component: appearance.component,transaction: 2,
    tags: [
      tag("gType",appearance.type),tag("Helper","EquipMag"),tag("Helper","CustomItem"),tag("iSchool",appearance.school),
      tag("Helper","EquipAvail"),tag("User","NoAutoName"),
    ],
    programs: [
      on("display",[
        shared.name.invoke(),...(spec.nameEffects?.(fields) ?? (spec.target === "ability" ? groupedNames(fields,spec.naming) : listNames(fields))),
        append(state.name,format(" +",value)),set(state.shortName,state.name),
        ...(ranks && rankPolicy ? [rankSuffix(tagValue(self,"CalcAttr",rankPolicy.attribute),ranks.fields,rankPolicy.every)] : []),
      ],{ index: 3 }),
      on("level",[
        allowEdits,...limits(spec,fields),
        whileEquipped([
          ...fields.map(f => when(present(f.selected),apply(f.chosen,value))),
          ...(ranks && rankPolicy ? ranks.fields.map(f => when(present(f.selected),[
            set(numberField("skItem",f.chosen),rankPolicy.amount),
          ])) : []),
        ]),
        ...price(spec,fields,check),
      ],{ index: 2 }),
      on("initialize",[when(present(slot.selected),[
        declare(location),set(location,recordId(slot.chosen)),set(location,format("Hero.",trimStart(location,2))),
        assignText(self,location),
      ])]),
      on("prepare",[shared.weight.invoke()]),
      ...validations(spec,list),
    ],
    editor: spec.layout ? spec.layout(editor) : editor,
  };
}

export function bonusItems(spec: {
  name: string; author: string; procedures: ItemProcedures; warning?: (positions: string,plural: boolean) => string;
  slots: readonly Slot[]; items: readonly CustomItem[];
}) {
  const counts = spec.items.map(item => item.count ?? 3);
  if (counts.some(n => !Number.isSafeInteger(n) || n < 1 || n > 3)) throw Error("Expected one to three item picks");
  const shared = itemProcedures(spec.procedures,spec.slots,Math.max(...counts),spec.warning);
  const checks = new Map<string,Check>();
  const records = spec.items.map(item => {
    const group = item.target === "custom" ? item.affinityGroup : item.target === "ability" ? "AttribCat" : "ClassSkill";
    const check = slotCheck(item.checkSlot,group,item.affinity,spec.slots);
    const previous = checks.get(item.checkSlot);
    if (previous && compileProcedure(previous.definition)[2] !== compileProcedure(check.definition)[2])
      throw Error("Conflicting slot rules: "+item.checkSlot);
    checks.set(item.checkSlot,check);
    return configure(item,shared,check);
  });
  return catalog({
    name: spec.name,author: spec.author,records,
    procedures: [shared.warning,...checks.values(),shared.name,shared.weight].map(p => p.definition),
  });
}
