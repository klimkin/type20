import { dataFile } from "type20/herolab";

// Alternate stat-free probe. Nine space-separated tokens fit the 30-character field.
const suits = "HKSBTC";
const reading = "H2 K1 S- B1 T2 C1 H1 K2 B-";
const parse = `var buf as string
var idx as number
var cardnum as number
var bonus as string
var ready as number
var minus as number
buf = field[pDuration].text
field[livename].text = "Enter 9 cards"
doneif (length(buf) <> 26)
for idx = 0 to 8
  cardnum = idx + 1
  field[livename].text = "Check card " & cardnum
  doneif (pos("${suits}",mid(buf,3*idx,1)) = -1)
  bonus = mid(buf,3*idx+1,1)
  doneif (pos("12-",bonus) = -1)
  if (idx < 8) then
    doneif (compare(mid(buf,3*idx+2,1)," ") <> 0)
  endif
  if (compare(bonus,"-") = 0) then
    minus += 1
  else
    ready += 1
  endif
next
field[livename].text = "Reading " & ready & " ready, " & minus & " penalties"`;

export default dataFile("Type20 Check", [
  ["thing", { id: "pT20Check", name: "Type20 Check", compset: "InPlay", uniqueness: "useronce",
    description: "Enter nine cards in Duration. H Hammer, K Key, S Shield, B Book, T Star, C Crown. Use 1, 2 or - after each suit. No stats change." },
    ["fieldval", { field: "pDuration", value: reading }],
    ["tag", { group: "Helper", tag: "NoIncr" }],
    ["tag", { group: "Helper", tag: "AdjSpell" }],
    ["tag", { group: "OthAdjCat", tag: "Spell" }],
    ["eval", { phase: "Render", priority: 150000 }, parse],
  ],
]);
