import { fieldBindings, type FieldInfo } from "../compiler/fields";
export * from "../compiler/expressions";

// Classic 8.9h / Pathfinder 14.19. See docs/adjustment-storage.md and
// docs/property-testing.md for the storage trials and wCrit load diagnostic.
const text = [
  "CustDesc","abText","abText2","abText3","abSumm","actName","DescAppend","livename","shortname",
  "aAbbr","pCandExpr","pCandExpr2","wFixRanDam",
  "usrCandid1","usrCandid2","usrCandid3","usrCandid4",
];
const values = [
  "abDuration","abDC","abImprove","abValue","abValue2","abValue3","abValue5",
  "Bonus","Penalty","ModCirc","CompLevBas","cOverSplRs","cTotalLev","gCost","gWeight","iCL",
  "pUsePicks","pUsePicks2","rAC","rHitDice","rSpCastLev","sCL",
  "skItem","tACDodge","tAtkBase","tManSize","trkMax","trkUsed","wRanAtk","wSizeMod",
  "xEffectLev","xExtraLev","xTotalLev",
];
// Classic rejects untrusted procedure writes to these fields (docs/simulator.md).
const savedText = ["Notes","pSource","pDuration"];
const savedValues = ["abilActive","abilAct2","abUserVal","actUser","gIsEquip","pAdjust","pIsOn","pMode","trkUser","usrIndex"];
export const { numberField,textField,savedTextField,heroValue,fieldTest,tableText,tableNumber } =
  fieldBindings(new Map<string,FieldInfo>([
    ...savedText.map(id => [id.toLowerCase(),{storage:"text",saved:true}] as const),
    ...savedValues.map(id => [id.toLowerCase(),{storage:"value",saved:true}] as const),
    ...text.map(id => [id.toLowerCase(),{storage:"text"}] as const),
    ...values.map(id => [id.toLowerCase(),{storage:"value"}] as const),
    ["name",{storage:"text",readOnly:true}],
    ["thingname",{storage:"text",readOnly:true}],
    ["wcrit",{storage:"value",finalizedText:true}],
    ["pmodetable",{storage:"arraytext"}],
    ["wdamnoatbl",{storage:"arraytext"}],
    ["wnumatttbl",{storage:"arrayvalue"}],
  ]));
