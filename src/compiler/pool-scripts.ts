import { drawScripts, modifierWrites } from "./scripts";
import type { Thing } from "./document";
import type { PoolPlan } from "./pool-plan";

type Pool = PoolPlan["pools"][number];

function matchesTags(tags: readonly string[]) {
  return tags.length ? tags.map(t => "hero.tagis[" + t + "]").join(" + ") + " = " + tags.length : "1 = 1";
}

// Changing an activation can clear earlier display fields. Refresh the
// chooser and ability captions in Render, after the use history is settled.
function choiceDisplay(plan: PoolPlan) {
  if (plan.poolView !== "effects") return "";
  const mode = plan.controller + ".field[abValue].value";
  return `${mode} = 0
${plan.cases.map(({tags, input}) => `if (${matchesTags(tags)}) then
  ${input === "DRAW" ? `${mode} = 1` : `if (${mode} <> 3) then
    ${mode} = 2
    if (compare(${plan.selection},"${input}") = 0) then
      ${mode} = 3
    endif
  endif`}
endif`).join("\n")}${plan.reroll ? "" : `
if (length(${plan.history}) <> 0) then
  ${mode} = 0
endif`}`;
}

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
  const filters = [...new Set(plan.cases.filter(c => c.input !== "DRAW").map(c => matchesTags(c.tags)))];
  const prompt = ui && choices.length ? `
${filters.map(filter => `if (${filter}) then
${select}
  buf = ${plan.selection}
endif`).join("\n")}` : "";
  return `${declarations}
var old as string
var legacyok as number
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
${resolve}${reroll ? `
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
if (compare(flag,"A") = 0) then
  field[abilActive].value = 1
elseif (remain = 0) then
  perform delete[User.Activation]
  perform delete[Helper.ShowSpec]
endif`],
      ["eval", { phase: "Render", priority: 150001, index: 2 }, `var granted as number
var spent as number
var remain as number
doneif (length(root.field[abText].text) <> ${slots})
granted = asc(mid(root.field[abText].text,${slot},1)) - 48
spent = asc(mid(root.${history},${size + slot},1)) - 48
remain = granted - spent
doneif (remain <= 0)
field[livename].text = "${name} - ${label} (" & remain & "/" & granted & ")"`],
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

  const display = poolDisplay(plan);
  return { init, groupDraw, prepare, ability, apply, display };
}

function poolDisplay(plan: PoolPlan) {
  const { n, size, controller, history, pools, consumables, ongoing, source: { name } } = plan;
  const withEditor = plan.poolView === "effects";
  const expires = plan.endWhen === "allConsumed";
  const penalties = ongoing.every(p => p.mod.delta < 0);
  const hint = controller + ".field[livename].text";
  const summary = controller + ".field[abText].text";
  const muted = "{text 746c61}";
  const highlight = "{text 005a50}{b}";
  const pending = withEditor ? `
  ${summary} = ""
  ${hint} = "${plan.hints?.missing ?? plan.prompt}"
  if (${controller}.field[abValue].value = 2) then
    ${hint} = "Choose an option above or enter the effects manually."
  endif` : "";
  const exhausted = !expires && ongoing.length ? `
if (nleft = 0) then
  if (nperm = 1) then
    field[livename].text = "${name} (1 ${penalties ? "penalty" : "effect"})"
  elseif (nperm > 1) then
    field[livename].text = "${name} (" & nperm & " ${penalties ? "penalties" : "effects"})"
  endif
endif` : "";

  function oneUse({ slot, count, caption, status, label }: Pool) {
    return `spent = asc(mid(uses,${slot},1)) - 48
remain = ${count} - spent
nleft += remain
granted += ${count}
style = ""
mark = ""
if (remain < 0) then
  warn = "${label} needs at least " & spent & "."
elseif (remain = 0) then
  style = "${muted}"
elseif (field[pIsOn].value = 0) then
  style = "${muted}"
elseif (compare(mid(flags,${slot},1),"A") = 0) then
  style = "${highlight}"
  mark = "  " & chr(149)
endif
${caption} = style & "${label}"
${status} = style & remain & " / " & ${count} & mark
if (remain < 0) then
  ${status} = "Min " & spent
elseif (${count} = 0) then
  ${status} = ""
endif`;
  }

  function persistent({ count, caption, status, target, mod }: Pool) {
    const value = mod.operation === "maximum" ? Math.abs(mod.delta) : count + " * " + Math.abs(mod.delta);
    return `${caption} = "${target}"
${status} = ""
if (${count} > 0) then
  nperm += ${count}
  remain = ${value}
  ${status} = "${mod.delta < 0 ? "-" : "+"}" & remain
  if (muted <> 0) then
    ${caption} = "${muted}${target}"
    ${status} = "${muted}" & ${status}
  endif
endif`;
  }

  return `var flags as string
var uses as string
var spent as number
var remain as number
var granted as number
var total as number
var nleft as number
var nperm as number
var style as string
var mark as string
var muted as number
var warn as string
${choiceDisplay(plan)}
if (length(${history}) <> ${2 * size}) then
  field[livename].text = "${name} - ${withEditor ? "Set up" : plan.prompt}"${pending}
  done
endif
flags = left(${history},${size})
uses = right(${history},${size})
${consumables.map(oneUse).join("\n")}
if (field[pIsOn].value = 0) then
  muted = 1
endif${expires ? `
if (nleft <= 0) then
  muted = 1
elseif (length(field[abText].text) = 0) then
  muted = 1
endif` : ""}
${ongoing.map(persistent).join("\n")}
total = granted + nperm
field[livename].text = "${name} (" & nleft & "/" & granted & ")"${exhausted}
if (total <> ${n}) then
  if (length(warn) = 0) then
    if (total > ${n}) then
      remain = total - ${n}
      warn = "Remove " & remain & " to reach ${n}."
    else
      remain = ${n} - total
      warn = "Add " & remain & " to reach ${n}."
    endif
  endif
endif
if (length(warn) <> 0) then
  field[livename].text = "${name} - Edit " & total & "/${n}"
endif${withEditor ? `
${hint} = warn
${summary} = ""
if (${controller}.field[pAdjust].value <> 0) then
  ${summary} = total & " / ${n} assigned"
${pools.map(p => `  ${p.caption} = "${p.label}"`).join("\n")}
endif` : ""}`;
}
