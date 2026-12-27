import { fieldBindings, type FieldInfo } from "../compiler/fields";
export * from "../compiler/expressions";

// Classic 8.9h / Pathfinder 14.19. See docs/adjustment-storage.md and
// docs/property-testing.md for the storage trials and wCrit load diagnostic.
const text = [
  "Notes","CustDesc","abText","abText2","abText3","abSumm","actName","DescAppend","livename","shortname",
  "aAbbr","pSource","pDuration","pCandExpr","pCandExpr2","wFixRanDam",
  "usrCandid1","usrCandid2","usrCandid3","usrCandid4",
];
const values = [
  "abDuration","abilActive","abilAct2","abDC","abImprove","abUserVal","abValue","abValue2","abValue3","abValue5","actUser",
  "Bonus","Penalty","ModCirc","CompLevBas","cOverSplRs","cTotalLev","gCost","gIsEquip","gWeight","iCL",
  "pAdjust","pIsOn","pMode","pUsePicks","pUsePicks2","rAC","rHitDice","rSpCastLev","sCL",
  "skItem","tACDodge","tAtkBase","tManSize","trkMax","trkUsed","trkUser","usrIndex","wRanAtk","wSizeMod",
  "xEffectLev","xExtraLev","xTotalLev",
];
export const { numberField,textField,savedTextField,heroValue,fieldTest,tableText,tableNumber } =
  fieldBindings(new Map<string,FieldInfo>([
    ...text.map(id => [id.toLowerCase(),{storage:"text"}] as const),
    ...values.map(id => [id.toLowerCase(),{storage:"value"}] as const),
    ["name",{storage:"text",readOnly:true}],
    ["thingname",{storage:"text",readOnly:true}],
    ["wcrit",{storage:"value",finalizedText:true}],
    ["pmodetable",{storage:"arraytext"}],
    ["wdamnoatbl",{storage:"arraytext"}],
    ["wnumatttbl",{storage:"arrayvalue"}],
  ]));
