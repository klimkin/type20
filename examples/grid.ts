import { readingForm } from "./reading";

// The text holds the result from paper. The counter only changes its use state.
const targets = ["Attack", "Reflex", "Fortitude", "Skills", "Will", "Any d20"];
const cards = "H2 K1 S- B1 T2 C1 H1 K2 B-".split(" ").map((value, i) => ({
  name: "Card " + (i + 1), value, count: 0,
}));

const status = `var key as string
var suit as number
var amount as string
var effect as string
var mode as number
var active as number
var used as number
var enabled as number
var summary as string
enabled = field[pIsOn].value
summary = "ON"
if (enabled = 0) then
  summary = "OFF"
endif`;

function describe(pick: string) {
  return `key = ${pick}.field[pDuration].text
mode = ${pick}.field[pAdjust].value
suit = pos("HKSBTC",left(key,1))
amount = right(key,1)
effect = ""
${targets.map((target, i) => `if (suit = ${i}) then
  effect = "${target}"
endif`).join("\n")}
if (length(key) <> 2) then
  effect = ""
endif
if (pos("12-",amount) = -1) then
  effect = ""
endif
if (length(effect) = 0) then
  effect = "Check card"
elseif (compare(amount,"-") = 0) then
  if (enabled = 0) then
    effect = "OFF " & effect & " -1"
  else
    effect = "ONGOING " & effect & " -1"
  endif
else
  effect = effect & " +" & amount
  if (mode = 2) then
    effect = "USED " & effect
    used += 1
  elseif (enabled = 0) then
    effect = "OFF " & effect
  elseif (mode = 1) then
    active += 1
    summary = "ON " & effect
    effect = "ACTIVE " & effect
  else
    effect = "READY " & effect
  endif
endif
${pick}.field[abText].text = effect`;
}

export default readingForm({
  title: "Preview   /   0 Ready     1 Active     2 Used     /     -1 ongoing",
  cells: cards, maximum: 2, codes: true,
  script: picks => [status, ...picks.map(describe), `if (active > 1) then
  summary = "Choose one"
endif
field[livename].text = summary & " / " & used & " used"`].join("\n"),
});
