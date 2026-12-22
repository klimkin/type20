import type { Portal } from "./document";

// Classic persisted 64 characters on the parent. Reserve the first two
// for the format and allocate fixed slices so one edit cannot shift another.
export const storage = "field[Notes].text";
export function savedState(count: number, flags = "", version = "C1") {
  if (!Number.isInteger(count) || count < 1 || 2 + count + flags.length > 64 ||
      !/^[A-Z][0-9]$/.test(version) || !/^[A-Z0-9]*$/.test(flags)) throw Error("Invalid saved state layout");
  const empty = version + "0".repeat(count) + flags;
  const check = (source = storage) => `doneif (length(${source}) <> ${empty.length})
doneif (compare(left(${source},2),"${version}") <> 0)
var digitidx as number
for digitidx = 2 to ${count+1}
  doneif (pos("0123456789",mid(${source},digitidx,1)) = -1)
next`;
  const init = `if (length(${storage}) = 0) then
  ${storage} = "${empty}"
endif`;
  function digit(index: number, source = storage) {
    if (!Number.isInteger(index) || index < 0 || index >= count) throw Error("Invalid saved counter");
    return `asc(mid(${source},${index + 2},1)) - 48`;
  }
  function change(index: number, delta: 1 | -1, max: number) {
    if (!Number.isInteger(max) || max < 1 || max > 9) throw Error("Invalid counter limit");
    return `var amount as number
${init}
${check()}
amount = ${digit(index)}
doneif (amount < 0)
doneif (amount > ${max})
doneif (amount = ${delta > 0 ? max : 0})
amount ${delta > 0 ? "+" : "-"}= 1
${storage} = left(${storage},${index + 2}) & amount & right(${storage},${empty.length - index - 3})`;
  }
  function buttons(index: number, max: number): Portal[] {
    return ([-1, 1] as const).map(delta => [
      "portal", { id: (delta > 0 ? "inc" : "dec") + index, style: "actSmall" },
      ["action", { action: "trigger", buttontext: delta > 0 ? "+" : "-" }, ["trigger", {}, change(index, delta, max)]],
    ]);
  }
  return { count, empty, check, init, digit, buttons, version };
}
