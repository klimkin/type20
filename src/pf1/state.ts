import { key,numberField,selection,textField,savedTextField } from "./expressions";
import { saved,calculated,notes,series } from "../compiler/state";

export const state = {
  adjustment: saved("pAdjust",numberField("pAdjust")),
  userValue: saved("abUserVal",numberField("abUserVal")),
  trackerUsed: saved("trkUser",numberField("trkUser")),
  index: saved("usrIndex",numberField("usrIndex")),
  savedText: (id: string) => saved(key(id),savedTextField(id)),
  notes,
  choice: (index: number) => selection(series("usrChosen",index,4)),
  skill: (index: number) => selection(series("gInnaSkl",index,3)),
  value: (index = 1) => {
    const id = index === 1 ? "abValue" : series("abValue",index,3);
    return calculated(id,numberField(id));
  },
  text: (index = 1) => {
    const id = index === 1 ? "abText" : series("abText",index,3);
    return calculated(id,textField(id));
  },
  name: calculated("livename",textField("livename")),
  shortName: calculated("shortname",textField("shortname")),
  cost: calculated("gCost",numberField("gCost")),
  weight: calculated("gWeight",numberField("gWeight")),
  casterLevel: calculated("iCL",numberField("iCL")),
};
