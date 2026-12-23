import {
  absent, compareText, eq, format, gt, le, local, lt, ne, numberField, parens, present, root, self, subtract,
  textField,
} from "./expressions";
import {
  allowEdits, cases, declare, increase, removeTag, renderEffects, set, stopIf, when,
} from "./effects";
import { digit, indexed, left, length, mid, position, range, replaceCell, right, same } from "./collections";
import { lifecycle, spend } from "./lifecycle";
import type { PoolPlan } from "./pool-plan";

export function prepare({ state,consumables,ongoing,size,n }: PoolPlan) {
  const flags = local("flags","string"),uses = local("uses","string"),awards = local("awards","string");
  const spent = local("spent"),total = local("total"),slot = local("slot"),busy = local("busy"),amount = local("amount");
  const saved = state.layout.backing,grants = textField("abText");
  const status = indexed(flags,size).at(slot);
  const count = (i: number) => parens(state.counts.at(i));
  return renderEffects([
    ...[flags,uses,spent,total,awards,slot,busy,amount].map(declare),set(grants,""),
    state.layout.header,state.counts.verify,
    set(flags,state.status.text),set(uses,right(saved,size)),
    ...consumables.flatMap(p => [set(amount,count(p.index)),set(awards,format(awards,amount))]),
    ...ongoing.map(p => increase(total,count(p.index))),
    range(slot,0,size-1,[
      set(spent,digit(indexed(uses,size).at(slot))),stopIf(lt(spent,0)),stopIf(gt(spent,9)),
      stopIf(eq(position("RAP",status),-1)),set(amount,digit(indexed(awards,size).at(slot))),increase(total,amount),
      when(present(compareText(status,"R")),[
        when(eq(spent,amount),[replaceCell(flags,size,slot,"R")],[increase(busy,1)]),
      ]),
      when(gt(spent,amount),[set(total,-100)]),
    ]),
    stopIf(gt(busy,1)),
    when(eq(total,n),[when(present(numberField("pIsOn")),[set(grants,awards)])]),
    // Disabling the parent removes the abilities before their own evaluations run.
    when(absent(length(grants)),[
      set(slot,position(flags,"A")),when(ne(slot,-1),[replaceCell(flags,size,slot,"P")]),
    ]),
    when(present(compareText(flags,state.status.text)),[
      allowEdits,set(saved,format(left(saved,state.status.start),flags,uses)),
    ]),
  ]);
}

export function activation({ size,state,tracking,source: { name } }: PoolPlan) {
  const flags = local("flags","string"),uses = local("uses","string"),flag = local("flag","string");
  const spent = local("spent"),remain = local("remain"),saved = local("saved","string"),slot = local("slot");
  const granted = local("granted");
  const backing = textField(state.layout.backing.id,root),grants = textField("abText",root);
  const active = numberField("abilActive"),index = subtract(numberField("abValue2"),1);
  const hide = [removeTag(self,"User","Activation"),removeTag(self,"Helper","ShowSpec")];
  const award = digit(indexed(grants,size).at(slot));
  const toggle = renderEffects([
    ...[flags,uses,flag,spent,remain,saved,slot].map(declare),
    set(slot,index),set(saved,backing),
    when(eq(length(grants),size),[
      set(flags,mid(saved,state.status.start,size)),set(uses,right(saved,size)),
      set(flag,indexed(flags,size).at(slot)),set(spent,digit(indexed(uses,size).at(slot))),
      set(remain,subtract(award,spent)),
    ]),
    allowEdits,
    ...lifecycle({
      requested: present(active),active: same(flag,"A"),idle: eq(position(flags,"A"),-1),
      canActivate: [eq(position(flags,"P"),-1)],
      reset: { requested: eq(numberField("pMode",root),2),effects: [set(active,0)] },
      available: { exhausted: le(remain,0),effects: [set(active,0),...hide] },
      resume: { pending: same(flag,"P"),effects: [set(flag,"A")] },
      activate: [set(flag,"A"),...(tracking?.onActivate?.(slot) ?? [])],
      deactivate: [set(flag,"R"),...spend(spent,remain),replaceCell(uses,size,slot,spent),...(tracking?.onSpend?.(slot) ?? [])],
    }),
    replaceCell(flags,size,slot,flag),set(saved,format(left(saved,state.status.start),flags,uses)),
    when(present(compareText(saved,backing)),[set(backing,saved)]),
    set(active,0),cases([[same(flag,"A"),[set(active,1)]],[absent(remain),hide]]),
  ]);
  const title = renderEffects([
    ...[granted,spent,remain,slot].map(declare),set(slot,index),stopIf(ne(length(grants),size)),
    set(granted,award),set(spent,digit(indexed(backing,size,1,state.spent.start).at(slot))),
    set(remain,subtract(granted,spent)),stopIf(le(remain,0)),
    set(textField("livename"),format(name+" - ",textField("actName")," (",remain,"/",granted,")")),
  ]);
  return { toggle,title };
}
