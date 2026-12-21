import { drawScripts, modifierWrites } from "./scripts";
import type { Thing } from "./document";
import type { PoolPlan } from "./pool-plan";

type Pool = PoolPlan["pools"][number];

// Migrate only recognized saved readings. A user's duration note must never
// be mistaken for an instruction to draw or be overwritten by a reroll.
function initializePools(plan: PoolPlan) {
  const { n, controller, history, choices, size, pools, reroll } = plan;
  const ui = plan.poolView === "effects";
  const { declarations, resolve, draw, result } = drawScripts(plan);
  const legacyok = (alphabet: string, offset: number, count: number) =>
    Array.from({ length: count }, (_, i) => `if (pos("${alphabet}",mid(old,${offset+i},1)) = -1) then
    legacyok = 0
  endif`).join("\n  ");
  const request = controller + ".field[pSource].text";
  const select = choices.map(input =>
    `  if (compare(${request},"Pick ${input}") = 0) then
    ${plan.selection} = "${input}"
    ${request} = ""
  endif`).join("\n");
  const filters = [...new Set(plan.cases.filter(c => c.input !== "DRAW").map(c =>
    c.tags.length ? c.tags.map(t => "hero.tagis[" + t + "]").join(" + ") + " = " + c.tags.length : "1 = 1"))];
  const prompt = ui && choices.length ? `
${filters.map(filter => `if (${filter}) then
  pickmode = 2
${select}
  buf = ${plan.selection}
endif`).join("\n")}` : "";
  return `${declarations}
var old as string
var legacyok as number
var pickmode as number
var reroll as number
var manual as number
trustme
if (length(${history}) = 0) then
  old = field[pDuration].text
  legacyok = 1
  if (length(old) = ${2 * size}) then
    ${legacyok("RAP", 0, size)}
    ${legacyok("0123456789", size, size)}
  elseif (length(old) = ${3 * n}) then
    ${legacyok("RNAPX", 0, n)}
  else
    legacyok = 0
  endif
  if (legacyok <> 0) then
    ${history} = old
    field[pDuration].text = ""
  endif
endif
buf = "DRAW"${prompt}${!ui ? "\nif (length(field[pDuration].text) <> 0) then\n  buf = uppercase(field[pDuration].text)\nendif" : ""}
${resolve}${ui ? `
if (matches = 1) then
  pickmode += 1
endif${reroll ? "" : `
if (length(${history}) <> 0) then
  pickmode = 0
elseif (matches = 1) then
  pickmode = 0
endif`}
${controller}.field[abValue].value = pickmode` : ""}${reroll ? `
if (compare(${request},"Reroll") = 0) then
  reroll = 1
  ${request} = ""
endif` : ""}
doneif (state.isload <> 0)
if (reroll = 0) then
  doneif (length(${history}) <> 0)
${pools.map(p => "  manual += " + p.count).join("\n")}
  if (manual > 0) then
    ${history} = "${"R".repeat(size) + "0".repeat(size)}"
    done
  endif
endif
doneif (matches <> 1)
${draw}
${history} = ${result}${reroll ? `
if (reroll <> 0) then
  ${request} = "Reset"
  ${controller}.field[pAdjust].value = 0
endif` : ""}`;
}

export function poolScripts(plan: PoolPlan) {
  const { n, size, pools, consumables, ongoing, controller, history, source: { name } } = plan;

  // Convert a draw or a prior row save once. Private history stores one ready/active/paused
  // flag and one spent digit per consumable pool. The editor owns the grant counts.
  const replaceAt = (s: string, i: number, value: string) =>
    `left(${s},${i}) & ${value} & mid(${s},${i + 1},${size - 1 - i})`;

  const init = initializePools(plan);
  const groupDraw = `var buf as string
var flags as string
var uses as string
var idx as number
var cur as string
var pair as string
var spent as number
buf = ${history}
doneif (length(buf) <> ${3 * n})
flags = "${"R".repeat(size)}"
uses = "${"0".repeat(size)}"
trustme
${pools.map(p => p.count + " = 0").join("\n")}
for idx = 0 to ${n - 1}
  cur = mid(buf,idx,1)
  pair = mid(buf,${n}+idx*2,2)
${pools.map(({ key, count, consumable, slot }) => `  if (compare(pair,"${key}") = 0) then
    ${count} += 1${!consumable ? "" : `
    if (compare(cur,"X") = 0) then
      spent = asc(mid(uses,${slot},1)) - 48
      spent += 1
      uses = ${replaceAt("uses", slot, "spent")}
    elseif (compare(cur,"A") = 0) then
      flags = ${replaceAt("flags", slot, '"A"')}
    endif`}
  endif`).join("\n")}
next
${history} = flags & uses`;

  const read = `var flags as string
var uses as string
var spent as number
var remain as number
flags = left(${history},${size})
uses = right(${history},${size})`;

  const slots = consumables.length;
  const expires = plan.endWhen === "allConsumed";
  const prepare = `${read}
var total as number
var grants as string
var slot as number
var busy as number
field[abText].text = ""
doneif (length(${history}) <> ${2 * size})
${pools.map(p => "total += " + p.count).join("\n")}
${consumables.map(({ count, slot }) => `spent = asc(mid(uses,${slot},1)) - 48
doneif (spent < 0)
doneif (spent > 9)
doneif (pos("RAP",mid(flags,${slot},1)) = -1)
if (compare(mid(flags,${slot},1),"R") <> 0) then
  if (spent = ${count}) then
    flags = ${replaceAt("flags", slot, '"R"')}
  else
    busy += 1
  endif
endif
if (spent > ${count}) then
  total = -1
endif
grants = grants & ${count}`).join("\n")}
doneif (busy > 1)
if (compare(flags,left(${history},${size})) <> 0) then
  trustme
  ${history} = flags & uses
endif
if (total = ${n}) then
  if (field[pIsOn].value <> 0) then
    field[abText].text = grants
    done
  endif
endif
slot = pos(flags,"A")
if (slot <> -1) then
  trustme
  ${history} = left(flags,slot) & "P" & mid(flags,slot+1,${size - 1}-slot) & uses
endif`;

  // Only a user unchecking the active ability spends a use. An adjustment
  // toggle, a temporarily incomplete reading or a load must never spend one.
  function ability({ id, label, slot }: Pool): Thing {
    return ["thing", { id: id + "U", name: name + " " + label, compset: "Ability",
      description: "Activate for one roll. Uncheck to spend one use." },
      ["fieldval", { field: "actName", value: "Activate" }],
      ["tag", { group: "Helper", tag: "ShowSpec" }],
      ["tag", { group: "Helper", tag: "SpecUp" }],
      ["tag", { group: "Hide", tag: "Statblock" }],
      ["tag", { group: "User", tag: "Activation" }],
      ["tag", { group: "User", tag: "NoAutoName" }],
      ["eval", { phase: "PreLevel", priority: 9950 + slot, index: 1 }, `var flags as string
var uses as string
var flag as string
var spent as number
var remain as number
var saved as string
var grants as string
grants = root.field[abText].text
saved = root.${history}
flags = left(saved,${size})
uses = right(saved,${size})
flag = mid(flags,${slot},1)
if (length(grants) = ${slots}) then
  spent = asc(mid(uses,${slot},1)) - 48
  remain = asc(mid(grants,${slot},1)) - 48 - spent
endif
trustme
${plan.reroll ? `if (compare(root.${controller}.field[pSource].text,"Reset") = 0) then
  field[abilActive].value = 0
endif` : ""}
if (remain <= 0) then
  field[abilActive].value = 0
  perform delete[User.Activation]
  perform delete[Helper.ShowSpec]
  done
endif
if (compare(flag,"P") = 0) then
  flag = "A"
elseif (state.isload = 0) then
  if (field[abilActive].value <> 0) then
    if (pos(flags,"A") = -1) then
      if (pos(flags,"P") = -1) then
        flag = "A"
      endif
    endif
  elseif (compare(flag,"A") = 0) then
    flag = "R"
    spent += 1
    remain -= 1
    uses = ${replaceAt("uses", slot, "spent")}
  endif
endif
flags = ${replaceAt("flags", slot, "flag")}
saved = flags & uses
if (compare(saved,root.${history}) <> 0) then
  root.${history} = saved
endif
field[abilActive].value = 0
field[livename].text = "${name} ${label} / " & remain & " left"
if (compare(flag,"A") = 0) then
  field[abilActive].value = 1
  field[livename].text = "${name} ${label} ACTIVE / " & remain & " left"
elseif (remain = 0) then
  perform delete[User.Activation]
  perform delete[Helper.ShowSpec]
endif`],
    ];
  }

  function write(pool: Pool, test: string) {
    const { mod, picks, count, consumable } = pool;
    const writes = modifierWrites(mod, picks, consumable ? undefined : count);
    if (mod.operation === "maximum") writes.unshift("bonus = " + mod.delta);
    return `if (${test}) then\n  ${writes.join("\n  ")}\nendif`;
  }

  const permanent = ongoing.map(p => write(p, p.count + " > 0")).join("\n");
  const apply = `${plan.reroll ? `if (compare(${controller}.field[pSource].text,"Reset") = 0) then
  trustme
  ${controller}.field[pSource].text = ""
endif\n` : ""}doneif (field[pIsOn].value = 0)
var bonus as number
${expires ? "" : permanent}
doneif (length(field[abText].text) <> ${slots})
${read}
var idx as number
for idx = 0 to ${slots - 1}
  remain += asc(mid(field[abText].text,idx,1))
  remain -= asc(mid(uses,idx,1))
next
${expires ? "doneif (remain <= 0)" : ""}
${expires ? permanent : ""}
${consumables.map(p => write(p, `compare(mid(flags,${p.slot},1),"A") = 0`)).join("\n")}`;

  const withEditor = plan.poolView === "effects";
  const onlyPenalties = ongoing.every(p => p.mod.delta < 0);
  const exhausted = expires ? `field[livename].text = "${name} ENDED / 0 left"` : `if (nperm > 0) then
    if (field[pIsOn].value = 0) then
      field[livename].text = "${name} OFF / " & nperm & " paused"
    elseif (nperm = 1) then
      field[livename].text = "${name} ON / 1 ${onlyPenalties ? "penalty" : "ongoing"}"
    else
      field[livename].text = "${name} ON / " & nperm & " ${onlyPenalties ? "penalties" : "ongoing"}"
    endif
  endif`;
  const hint = controller + ".field[livename].text";
  const summary = controller + ".field[abText].text";
  const pending = withEditor ? `
  field[livename].text = "${name} / Set up"
  ${summary} = "Waiting for a reading"
  ${hint} = "${plan.hints?.missing ?? plan.prompt}"
  if (${controller}.field[abValue].value = 2) then
    ${hint} = "Choose below to draw, or use Edit effects for a paper reading."
  endif` : `
  field[livename].text = "${name} - ${plan.prompt}"`;
  const display = `${read}
var mode as string
var ready as string
var total as number
var nleft as number
var live as string
var warn as string
var nperm as number
var nused as number
mode = "OFF"
ready = "OFF"
if (length(field[abText].text) = ${slots}) then
  mode = "ON"
  ready = "READY"
endif
if (length(${history}) <> ${2 * size}) then${pending}
  done
endif
${pools.map(p => "total += " + p.count).join("\n")}
if (total <> ${n}) then
  warn = "Edit " & total & "/${n}"
endif
${consumables.map(({slot, count, status, label}) => `spent = asc(mid(uses,${slot},1)) - 48
remain = ${count} - spent
nleft += remain
nused += spent
${status} = ready & " " & remain & " left / " & spent & " used"
if (remain < 0) then
  warn = "Check used counts"
  ${status} = "Need at least " & spent
elseif (remain = 0) then
  ${status} = "SPENT / " & spent & " used"
  if (spent = 0) then
    ${status} = "-"
  endif
elseif (compare(mid(flags,${slot},1),"A") = 0) then
  live = "${label}"
  ${status} = "ACTIVE " & remain & " left / " & spent & " used"
elseif (compare(mid(flags,${slot},1),"P") = 0) then
  ${status} = "PAUSED " & remain & " left / " & spent & " used"
endif`).join("\n")}
${ongoing.map(({count, status, mod}) => `${status} = "-"
if (${count} > 0) then
  nperm += ${count}
  ${status} = "OFF"
  if (${expires ? `length(field[abText].text) = ${slots}` : "field[pIsOn].value <> 0"}) then
    remain = ${mod.operation === "maximum" ? Math.abs(mod.delta) : count + " * " + Math.abs(mod.delta)}
    ${status} = "ONGOING ${mod.delta < 0 ? "-" : "+"}" & remain
  endif${expires ? `
  if (nleft = 0) then
    ${status} = "ENDED"
  endif` : ""}
endif`).join("\n")}
field[livename].text = "${name} " & mode & " / " & nleft & " left"
if (length(live) <> 0) then
  field[livename].text = "${name} ON " & live
endif
if (nleft = 0) then
  ${exhausted}
endif
if (length(warn) <> 0) then
  field[livename].text = "${name} / " & warn
endif${withEditor ? `
${summary} = mode & "    " & nleft & " left    " & nused & " used    " & nperm & " ${expires ? "ongoing" : "permanent"}"
${hint} = "Activate on In-Play before a roll. Uncheck to spend one use."
if (${controller}.field[pAdjust].value <> 0) then
  ${summary} = total & " / ${n} assigned    " & nperm & " ${expires ? "ongoing" : "permanent"}"
  ${hint} = "Set the original counts. Spent uses stay recorded."
elseif (nleft = 0) then
  ${hint} = "${expires ? "All uses spent. Effects have ended." : "All uses spent. Switch off on Adjust to pause permanent effects."}"
  if (nperm = 0) then
    ${hint} = "All uses spent. No effects remain."
  endif
endif
if (field[pIsOn].value = 0) then
  ${hint} = "Paused. Enable the adjustment to resume this reading."
endif
if (length(warn) <> 0) then
  ${summary} = total & " / ${n} assigned    " & nperm & " ${expires ? "ongoing" : "permanent"}"
  ${hint} = "Restore any counts below the number of uses already spent."
  if (total > ${n}) then
    remain = total - ${n}
    ${hint} = "Remove " & remain & " to reach ${n}. Spending is paused."
  elseif (total < ${n}) then
    remain = ${n} - total
    ${hint} = "Add " & remain & " to reach ${n}. Spending is paused."
  endif
endif` : ""}`;
  return { init, groupDraw, prepare, ability, apply, display };
}
