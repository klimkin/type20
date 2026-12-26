import {
  absent, compareText, eq, format, gt, le, local, lt, ne, numberField, parens, present, root, self, subtract,
  textField,
} from "./expressions";
import {
  allowEdits, cases, declare, increase, removeTag, set, stop, stopIf, when,
} from "../compiler/effects";
import { indexed, length, position, range, replaceCell, same } from "../compiler/collections";
import { lifecycle, spend } from "../compiler/lifecycle";
import type { PoolPlan } from "./pool-plan";

export function prepare({ state,consumables,ongoing,size,n,policy }: PoolPlan) {
  const flags = local("flags","string"),uses = local("uses","string"),awards = local("awards","string");
  const spent = local("spent"),total = local("total"),slot = local("slot"),busy = local("busy"),amount = local("amount");
  const saved = state.layout.backing,grants = textField("abText");
  if (!size) return [set(grants,"")];
  const invalid = -Math.max(100,(size-1)*state.codec.max);
  const status = indexed(flags,size).at(slot);
  const count = (i: number) => parens(state.counts.at(i));
  return [
    ...[flags,uses,spent,total,awards,slot,busy,amount].map(declare),set(grants,""),
    state.layout.header,state.counts.verify,
    set(flags,state.status.text),set(uses,state.readUses(saved)),
    ...consumables.flatMap(p => [set(amount,count(p.index)),set(awards,format(awards,state.codec.encode(amount)))]),
    ...ongoing.map(p => increase(total,count(p.index))),
    range(slot,0,size-1,[
      set(spent,state.read(uses,slot)),stopIf(lt(spent,0)),stopIf(gt(spent,state.codec.max)),
      stopIf(eq(position(state.statuses,status),-1)),set(amount,state.read(awards,slot)),increase(total,amount),
      when(present(compareText(status,"R")),[
        ...(policy.prepaid ? [increase(busy,1)] : [
          when(policy.cost === 1 ? eq(spent,amount) : lt(subtract(amount,spent),policy.cost),
            [replaceCell(flags,size,slot,"R")],[increase(busy,1)]),
        ]),
      ]),
      when(gt(spent,amount),[set(total,invalid)]),
    ]),
    ...(policy.exclusive ? [stopIf(gt(busy,1))] : []),
    when(eq(total,n),[when(present(numberField("pIsOn")),[set(grants,awards)])]),
    // Disabling the parent removes the abilities before their own evaluations run.
    when(absent(length(grants)),[
      ...(policy.exclusive && policy.pause ? [
        set(slot,position(flags,"A")),when(ne(slot,-1),[replaceCell(flags,size,slot,"P")]),
      ] : [range(slot,0,size-1,[when(same(status,"A"),[replaceCell(flags,size,slot,policy.pause ? "P" : "R")])])]),
    ]),
    when(present(compareText(flags,state.status.text)),[
      allowEdits,set(saved,state.update(saved,flags,uses)),
    ]),
  ];
}

export function activation({ size,state,policy,tracking,source: { name } }: PoolPlan) {
  const flags = local("flags","string"),uses = local("uses","string"),flag = local("flag","string");
  const spent = local("spent"),remain = local("remain"),saved = local("saved","string"),slot = local("slot");
  const granted = local("granted");
  const backing = state.parent,grants = textField("abText",root);
  const active = numberField("abilActive"),index = subtract(numberField("abValue2"),1);
  const hide = [removeTag(self,"User","Activation"),removeTag(self,"Helper","ShowSpec")];
  const award = state.read(grants,slot);
  const { cost,prepaid,exclusive,canActivate } = policy;
  // Hooks can stop their script. Run them only after the saved state,
  // checkbox and visibility agree, and only on a real transition.
  const activated = local("activated"),charged = local("charged");
  const onActivate = tracking?.onActivate?.(slot) ?? [];
  const onSpend = tracking?.onSpend?.(slot) ?? [];
  // Prepayment can fire both hooks on the same click. Give the second
  // its own evaluation so a return from the first cannot suppress it.
  const split = prepaid && onSpend.length > 0 && onActivate.length > 0;
  const pending = numberField("abValue5");
  const followUp = split ? [
    stopIf(absent(pending)),set(pending,0),declare(slot),set(slot,index),allowEdits,...onActivate,
  ] : [];
  const charge = [...spend(spent,remain,cost),state.put(uses,slot,spent),
    ...(onSpend.length ? [set(charged,1)] : [])];
  const unavailable = cost === 1 ? le(remain,0) : lt(remain,cost);
  const clear = [set(active,0),...hide];
  const toggle = [
    ...[flags,uses,flag,spent,remain,saved,slot].map(declare),
    ...(split ? [set(pending,0)] : onActivate.length ? [declare(activated)] : []),
    ...(onSpend.length ? [declare(charged)] : []),
    set(slot,index),set(saved,backing),
    when(eq(length(grants),size),[
      set(flags,state.readFlags(saved)),set(uses,state.readUses(saved)),
      set(flag,indexed(flags,size).at(slot)),set(spent,state.read(uses,slot)),
      set(remain,subtract(award,spent)),
    ]),
    allowEdits,
    ...(prepaid ? [when(ne(length(grants),size),[...clear,stop]),when(same(flag,"R"),[when(unavailable,[...clear,stop])])] : []),
    ...lifecycle({
      requested: present(active),active: same(flag,"A"),idle: exclusive ? eq(position(flags,"A"),-1) : same(flag,"R"),
      canActivate: [...(exclusive ? [eq(position(flags,"P"),-1)] : []),...(canActivate?.(slot,remain) ?? [])],
      reset: { requested: eq(numberField("pMode",root),2),effects: [set(active,0)] },
      ...(!prepaid && { available: { exhausted: unavailable,effects: clear } }),
      resume: { pending: same(flag,"P"),effects: [set(flag,"A")] },
      activate: [set(flag,"A"),...(prepaid ? charge : []),...(onActivate.length ? [set(split ? pending : activated,1)] : [])],
      deactivate: [set(flag,"R"),...(prepaid ? [] : charge)],
    }),
    replaceCell(flags,size,slot,flag),set(saved,state.update(saved,flags,uses)),
    when(present(compareText(saved,backing)),[set(backing,saved)]),
    set(active,0),cases([[same(flag,"A"),[set(active,1)]],[cost === 1 ? absent(remain) : unavailable,hide]]),
    ...(onSpend.length ? [when(present(charged),onSpend)] : []),
    ...(!split && onActivate.length ? [when(present(activated),onActivate)] : []),
  ];
  const title = [
    ...[granted,spent,remain,slot].map(declare),set(slot,index),stopIf(ne(length(grants),size)),
    set(granted,award),set(spent,state.readSpent(backing,slot)),
    set(remain,subtract(granted,spent)),...(prepaid ? [] : [stopIf(le(remain,0))]),
    set(textField("livename"),format(name+" - ",textField("actName")," (",remain,"/",granted,")")),
  ];
  return { toggle,title,followUp };
}
