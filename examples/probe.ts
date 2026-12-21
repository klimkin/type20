import { dataFile, toggleScripts, type DataEntry } from "type20/herolab";

const id = "pT20Check";
const name = "Type20 Check";
const choices = ["Hammer", "Key"] as const;

// Reserve only these Duration values. R = ready, A = active, X = spent.
const validBuffer = `doneif (length(buf) <> 11)
doneif (compare(left(buf,1),"T") <> 0)
doneif (pos("012",mid(buf,1,1)) = -1)
doneif (compare(mid(buf,2,1)," ") <> 0)
doneif (pos("01",mid(buf,3,1)) = -1)
doneif (pos("12",mid(buf,4,1)) = -1)
doneif (compare(mid(buf,5,1)," ") <> 0)
doneif (pos("01",mid(buf,6,1)) = -1)
doneif (pos("12",mid(buf,7,1)) = -1)
doneif (compare(mid(buf,8,1)," ") <> 0)
var statekey as string
statekey = "|" & right(buf,2) & "|"
doneif (pos("|RR|AR|RA|XR|RX|XA|AX|XX|",statekey) = -1)`;

// Store the card being edited, two (menu index, bonus) pairs and the runtime flags.
// On a card switch the controls still contain the old card's values. Restore first.
function editCards() {
  return `var buf as string
var slot as number
var pair as string
var idx as number
field[pUsePicks].value = 1
field[pCandExpr].text = "thingid.${id}1 | thingid.${id}2"
field[pModeTable].arraytext[0] = "${choices[0]}"
field[pModeTable].arraytext[1] = "${choices[1]}"
buf = field[pDuration].text
if (length(buf) = 0) then
  buf = "T0 01 12 RR"
endif
${validBuffer}
slot = 0
if (field[pChosen].ischosen <> 0) then
  if (compare(field[pChosen].chosen.idstring,"${id}1") = 0) then
    slot = 1
  elseif (compare(field[pChosen].chosen.idstring,"${id}2") = 0) then
    slot = 2
  endif
endif
trustme
if (slot <> 0) then
  idx = slot * 3
  if (state.isload <> 0) then
    field[pMode].value = asc(mid(buf,idx,1)) - 48
    field[pAdjust].value = asc(mid(buf,idx+1,1)) - 48
  elseif (asc(mid(buf,1,1)) <> slot + 48) then
    field[pMode].value = asc(mid(buf,idx,1)) - 48
    field[pAdjust].value = asc(mid(buf,idx+1,1)) - 48
    buf = "T" & slot & right(buf,9)
  else
    pair = chr(48+field[pMode].value) & chr(48+field[pAdjust].value)
    buf = left(buf,idx) & pair & right(buf,9-idx)
  endif
endif
doneif (state.isload <> 0)
if (field[pIsOn].value = 0) then
  buf = left(buf,9) & "RR"
endif
if (compare(buf,field[pDuration].text) <> 0) then
  field[pDuration].text = buf
endif`;
}

function ability() {
  const first = `thingid.${id}1`;
  const second = `thingid.${id}2`;
  const both = `${first} | ${second}`;
  return `var flags as string
var buf as string
buf = root.field[pDuration].text
field[livename].text = "${name} - clear Duration"
${validBuffer}
flags = right(buf,2)
trustme
if (state.isload = 0) then
  if (field[abilActive].value = 0) then
    if (compare(left(flags,1),"A") = 0) then
      flags = "X" & right(flags,1)
    elseif (compare(right(flags,1),"A") = 0) then
      flags = left(flags,1) & "X"
    endif
  elseif (pos(flags,"A") = -1) then
    if (field[usrChosen1].ischosen <> 0) then
      if (compare(field[usrChosen1].chosen.idstring,"${id}1") = 0) then
        if (compare(left(flags,1),"R") = 0) then
          flags = "A" & right(flags,1)
        endif
      elseif (compare(field[usrChosen1].chosen.idstring,"${id}2") = 0) then
        if (compare(right(flags,1),"R") = 0) then
          flags = left(flags,1) & "A"
        endif
      endif
    endif
  endif
  if (compare(right(buf,2),flags) <> 0) then
    root.field[pDuration].text = left(buf,9) & flags
  endif
endif
if (pos(flags,"A") = -1) then
  field[abilActive].value = 0
else
  field[abilActive].value = 1
endif
if (compare(flags,"XX") = 0) then
  field[usrCandid1].text = "${first}&${second}"
  field[livename].text = "Type20 ON - 2 USED"
  done
elseif (pos(flags,"X") <> -1) then
  if (compare(left(flags,1),"X") = 0) then
    field[usrCandid1].text = "${second}"
  else
    field[usrCandid1].text = "${first}"
  endif
  field[livename].text = "Type20 ON - 1 used"
else
  field[usrCandid1].text = "${both}"
  field[livename].text = "Type20 ON - 0 used"
endif
var cardno as number
if (pos(flags,"A") <> -1) then
  cardno = pos(flags,"A") + 1
elseif (field[usrChosen1].ischosen <> 0) then
  if (compare(field[usrChosen1].chosen.idstring,"${id}1") = 0) then
    cardno = 1
  else
    cardno = 2
  endif
endif
if (cardno <> 0) then
  if (compare(mid(flags,cardno-1,1),"X") = 0) then
    field[livename].text = field[livename].text & " - USED "
  elseif (field[abilActive].value <> 0) then
    field[livename].text = field[livename].text & " - ACTIVE "
  else
    field[livename].text = field[livename].text & " - READY "
  endif
  if (compare(mid(buf,cardno*3,1),"0") = 0) then
    field[livename].text = field[livename].text & "Attack +"
  else
    field[livename].text = field[livename].text & "Reflex +"
  endif
  field[livename].text = field[livename].text & mid(buf,cardno*3+1,1)
endif`;
}

export default dataFile(name, (revision): DataEntry[] => {
  const both = `thingid.${id}1 | thingid.${id}2`;
  const description = "Choose a card, suit and bonus. Enable to try the cards on In-Play. Disable to reset uses. No character stats change.";
  return [
    ["thing", { id, name, compset: "InPlay", uniqueness: "useronce", description },
      ["fieldval", { field: "pSource", value: name }],
      ["fieldval", { field: "pIsOn", value: 0 }],
      ["fieldval", { field: "pMinimum", value: 1 }],
      ["fieldval", { field: "pMaximum", value: 2 }],
      ["fieldval", { field: "pAdjust", value: 1 }],
      ["fieldval", { field: "pUsePicks", value: 1 }],
      ["fieldval", { field: "pCandExpr", value: both }],
      ["tag", { group: "Adjustment", tag: "T20Card", name: "Card" }],
      ["tag", { group: "Helper", tag: "AdjSpell" }],
      ["tag", { group: "OthAdjCat", tag: "Spell" }],
      ["bootstrap", { thing: id + "A" }, ["containerreq", { phase: "First", priority: 500 }, "fieldval:pIsOn"]],
      ["bootstrap", { thing: id + "1" }],
      ["bootstrap", { thing: id + "2" }],
      ["eval", { phase: "PreLevel", priority: 9800, index: 4 }, editCards()],
      ...toggleScripts({ kind: "toggle", id, source: { name } }, revision),
    ],
    ["thing", { id: id + "1", name: "Card 1", compset: "SelectHelp" }],
    ["thing", { id: id + "2", name: "Card 2", compset: "SelectHelp" }],
    ["thing", { id: id + "A", name, compset: "Ability",
      description: "Select a mock bonus. Activate it, then turn it off to spend it. No stats change." },
      ["fieldval", { field: "usrCandid1", value: both }],
      ["fieldval", { field: "actName", value: "Activate" }],
      ["tag", { group: "ChooseSrc1", tag: "Thing" }],
      ["tag", { group: "Helper", tag: "ShowSpec" }],
      ["tag", { group: "Helper", tag: "SpecUp" }],
      ["tag", { group: "Hide", tag: "Statblock" }],
      ["tag", { group: "User", tag: "Activation" }],
      ["tag", { group: "User", tag: "NoAutoName" }],
      ["eval", { phase: "PreLevel", priority: 10000, index: 1 }, ability()],
    ],
  ];
});
