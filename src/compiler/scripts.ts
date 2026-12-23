import { declare, renderEffects, set } from "./effects";
import { expr, format, local, read, Scope } from "./expressions";
import { mid } from "./collections";
import { sampler } from "./sampling";
import type { Modifier } from "../dsl";
import type { Plan } from "./plan";

const indent = (s: string) => s.replaceAll("\n", "\n  ");
function table(name: string, s: string) {
  const chunks = s.match(/.{1,60}/g)!;
  return chunks.map((part, i) => `${name} = ${i ? name + " & " : ""}"${part}"`).join("\n  ");
}

function emitCase({ tags, input, keys, flags }: Plan["cases"][number]) {
  const choose = `if (compare(buf,"${input}") = 0) then
  ${table("opts", keys)}
  ${table("modes", flags)}
  matches += 1
endif`;
  if (!tags.length) return choose;
  const sum = tags.map((tag) => `hero.tagis[${tag}]`).join(" + ");
  return `if (${sum} = ${tags.length}) then\n  ${indent(choose)}\nendif`;
}

export function drawScripts({ mode,cases,poolSize,n,replacement }: Plan) {
  const scope = new Scope();
  const opts = local("opts","string"),modes = local("modes","string");
  const flags = local("flags","string"),out = local("outtext","string");
  const sampling = mode === "sample" ? sampler({ size: poolSize,count: n,replacement }) : undefined;
  const declarations = renderEffects([
    declare(local("buf","string")),declare(opts),declare(modes),declare(local("matches")),
    ...(sampling ? [...sampling.declarations,declare(flags),declare(out)] : []),
  ],scope)+(sampling ? "" : "\n");
  const resolve = `matches = 0\n${cases.map(emitCase).join("\n")}`;
  const draw = sampling ? renderEffects([
    ...sampling.fill,set(out,""),set(flags,""),
    sampling.draw(index => [
      set(out,format(out,mid(opts,expr<number>(s => "2*"+read(index,s,41)),2))),
      set(flags,format(flags,mid(modes,index,1))),
    ]),
  ],scope) : "";
  return { declarations,resolve,draw,result: read(sampling ? format(flags,out) : format(modes,opts),scope) };
}

function initialize(plan: Plan) {
  const { declarations, resolve, draw, result } = drawScripts(plan);
  return `${declarations}
buf = uppercase(field[pDuration].text)
doneif (length(buf) = ${plan.n * 3})
doneif (state.isload <> 0)
${resolve}
doneif (matches <> 1)
${draw}
trustme
field[pDuration].text = ${result}
field[pIsOn].value = 1
field[pAdjust].value = 0`;
}

// Maximum modifiers compete once. Additive modifiers stack for every grant.
export function modifierWrites(m: Modifier, picks: readonly string[], count?: string) {
  return picks.map(p => {
    if (m.operation === "maximum") return `#applybonus[${m.field},hero.child[${p}],bonus]`;
    const magnitude = (count ? count + " * " : "") + Math.abs(m.delta);
    return `hero.child[${p}].field[${m.field}].value ${m.delta < 0 ? "-=" : "+="} ${magnitude}`;
  });
}

function dispatch({ checks, mods, pairs }: Plan) {
  return mods
    .map((m) => {
      const apply = checks
        .flatMap((check, k) => {
          if (!pairs.has(check.key + m.key)) return [];
          const writes = check.apply ? [renderEffects(check.apply(m,1))] : modifierWrites(m, check.picks);
          return `if (which = ${k}) then\n  ${writes.join("\n  ")}\nendif`;
        })
        .join("\n");
      return `if (compare(amount,"${m.key}") = 0) then
  ${m.operation === "maximum" ? `bonus = ${m.delta}\n  ` : ""}${indent(apply)}
  done
endif`;
    })
    .join("\n");
}

export function spellReference(d: Plan) {
  const reference = d.source.reference
    ? `
var found as number
var sref as string
found = 0
foreach thing in BaseSpell where "sLevel.${d.source.reference.level} & sSchool.${d.source.reference.school}"
  if (compare(eachthing.field[name].text,"${d.source.reference.name ?? d.source.name}") = 0) then
    found += 1
    sref = eachthing.idstring
  endif
nexteach
if (found = 1) then
  perform assignstr["SpInfo." & sref]
endif`
    : "";
  return reference;
}

export function scripts(d: Plan) {
  const { n, layout, checks, mods, slots: rows } = d;
  const writes = dispatch(d);
  const codes = checks.map((c) => c.key).join("");
  const init = initialize(d);
  const reference = spellReference(d);
  const aliveScript =
    d.endWhen === "manual"
      ? "alive = 1"
      : `alive = pos(flags,"R") + 1
alive += pos(flags,"A") + 1
alive += pos(flags,"N") + 1`;
  const nameLookup =
    checks.map((x, i) => `${i ? "elseif" : "if"} (which = ${i}) then\n  nm = "${x.label}"`).join("\n") +
    "\nendif";
  const modifierLookup =
    mods
      .map(
        (x, i) =>
          `${i ? "elseif" : "if"} (compare(amount,"${x.key}") = 0) then\n  valstr = "${x.label}"`,
      )
      .join("\n") + "\nendif";
  const show = `
var flags as string
var showall as number
var alive as number
flags = left(field[pDuration].text,${n})
showall = field[pAdjust].value
if (length(field[pDuration].text) <> ${3 * n}) then
  showall = 1
endif
${aliveScript}
if (showall <> 0) then
  alive = 1
endif
doneif (alive = 0)
${rows
  .map(
    (i) => `if (compare(mid(flags,${i - 1},1),"X") <> 0) then
  perform hero.assign[Custom.${layout.tagPrefix}${i}]
elseif (showall <> 0) then
  perform hero.assign[Custom.${layout.tagPrefix}${i}]
endif`,
  )
  .join("\n")}`;
  const overview = `
var flags as string
var buf as string
var i as number
var which as number
var nm as string
var nleft as number
var hist as string
var valstr as string
var md as string
var flag as string
var amount as string
flags = left(field[pDuration].text,${n})
buf = right(field[pDuration].text,${2 * n})
if (length(field[pDuration].text) <> ${3 * n}) then
  field[livename].text = "${d.source.name} - ${d.prompt}"
  done
endif
nleft = 0
hist = "Used: "
for i = 1 to ${n}
  flag = mid(flags,i-1,1)
  if (compare(flag,"X") = 0) then
    which = pos("${codes}",mid(buf,2*i-2,1))
    amount = mid(buf,2*i-1,1)
    ${nameLookup.replaceAll("\n", "\n    ")}
    ${modifierLookup.replaceAll("\n", "\n    ")}
    hist = hist & "#" & i & " " & nm & " " & valstr & "  "
  elseif (compare(flag,"P") <> 0) then
    nleft += 1
  endif
next
md = "Live"
if (field[pAdjust].value <> 0) then
  md = "History"
endif
field[livename].text = "${d.source.name} - " & nleft & " left - " & md
${
  d.endWhen === "allConsumed"
    ? `if (nleft = 0) then
  field[livename].text = "${d.source.name} - Ended - " & md
endif`
    : ""
}
field[abText].text = hist`;
  // A cleared checkbox spends a use only if the previous evaluation marked the row active.
  const transition = (i: number) => `
doneif (isroot = 0)
var flags as string
var prev as string
var cur as string
var armed as number
var onnow as number
flags = left(root.field[pDuration].text,${n})
doneif (length(root.field[pDuration].text) <> ${3 * n})
prev = mid(flags,${i - 1},1)
cur = prev
armed = pos(flags,"A")
onnow = field[pIsOn].value
trustme
if (compare(prev,"N") = 0) then
  cur = "R"
elseif (state.isload = 0) then
  if (root.field[pIsOn].value <> 0) then
    if (compare(prev,"A") = 0) then
      if (onnow = 0) then
        cur = "X"
      endif
    elseif (compare(prev,"R") = 0) then
      if (onnow <> 0) then
        if (armed < 0) then
          cur = "A"
        endif
      endif
    endif
  endif
endif
if (compare(prev,cur) <> 0) then
  root.field[pDuration].text = ${[i > 1 ? `left(flags,${i - 1})` : "", "cur", i < n ? `right(flags,${n - i})` : ""].filter(Boolean).join(" & ")} & right(root.field[pDuration].text,${2 * n})
endif
if (compare(cur,"A") = 0) then
  field[pIsOn].value = 1
else
  field[pIsOn].value = 0
endif`;
  // Read after all transitions so expiry checks see uses spent in this evaluation.
  const read = (i: number) => `
doneif (isroot = 0)
var flags as string
var buf as string
var cur as string
var which as number
var amount as string
var alive as number
flags = left(root.field[pDuration].text,${n})
doneif (length(root.field[pDuration].text) <> ${3 * n})
buf = right(root.field[pDuration].text,${2 * n})
cur = mid(flags,${i - 1},1)
which = pos("${codes}",mid(buf,${2 * i - 2},1))
amount = mid(buf,${2 * i - 1},1)
${aliveScript}`;
  const apply = (i: number) => `${read(i)}
var bonus as number
var enabled as number
var gone as number
enabled = root.field[pIsOn].value
gone = 0
if (compare(cur,"X") = 0) then
  gone = 1
endif
if (alive = 0) then
  gone = 1
endif
trustme
if (gone <> 0) then
  field[pIsOn].value = 0
  if (root.field[pAdjust].value = 0) then
    perform delete[Helper.${d.helper}]
  endif
  done
endif
if (compare(cur,"P") = 0) then
  field[pIsOn].value = enabled
endif
doneif (enabled = 0)
if (compare(cur,"P") <> 0) then
  doneif (compare(cur,"A") <> 0)
endif
${writes}`;
  const label = (i: number) => `${read(i)}
var nm as string
var status as string
var valstr as string
${nameLookup}
${modifierLookup}
status = "READY"
if (compare(cur,"X") = 0) then
  status = "USED"
elseif (compare(cur,"P") = 0) then
  status = "ONGOING"
  if (alive = 0) then
    status = "ENDED"
  elseif (root.field[pIsOn].value = 0) then
    status = "PAUSED"
  endif
elseif (compare(cur,"A") = 0) then
  status = "ACTIVE"
  if (root.field[pIsOn].value = 0) then
    status = "PAUSED"
  endif
endif
field[livename].text = "${layout.labelPrefix}${i} " & status & " " & valstr & " " & nm
field[abText].text = field[livename].text`;
  return { init, reference, show, overview, transition, apply, label };
}
