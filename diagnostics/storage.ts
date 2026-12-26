import { adjustment } from "type20/pf1";
import { program as p } from "type20/core";

export function storageTrial(text: Record<string, string>, numbers: Record<string, number> = {}) {
  const { stopIf, present, absent, numberField, textField, set, append, format } = p;
  // Writing markers during load would hide fields that Classic failed to save.
  const write = [stopIf(present(p.loading)), stopIf(absent(numberField("pIsOn"))), p.allowEdits];
  const title = textField("livename"), read = [set(title, "Stored")];
  for (const [field, value] of Object.entries(text)) {
    if (!/^[a-zA-Z0-9]+$/.test(value)) throw Error("Expected an alphanumeric marker");
    write.push(set(textField(field), value));
    read.push(append(title, format(" ", p.length(textField(field)))));
  }
  for (const [field, value] of Object.entries(numbers)) {
    if (!Number.isSafeInteger(value)) throw Error("Expected an integer marker");
    write.push(set(numberField(field), value));
    read.push(append(title, format(" ", numberField(field))));
  }
  return adjustment({
    id: "pT20Store", name: "Type20 Storage", initiallyEnabled: false, help: [...Object.keys(text), ...Object.keys(numbers)].join(" "),
    setup: [p.on({ phase: "PreLevel", priority: 9900 }, write, { index: 1 }),
      p.on({ phase: "Render", priority: 150000 }, read, { index: 2 })],
  });
}

export default storageTrial({
  Notes: "N".repeat(64), CustDesc: "C".repeat(48), abText2: "A".repeat(24),
}, {
  abUserVal: 7, pAdjust: 5, pMode: 3,
});
