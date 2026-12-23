import {
  absent, append, cases, eq, displayName, format, gt, present, state, sum, tagValue, textField, when,
  type Branch, type Effects, type Numeric, type Selection, type Text,
} from "../program";

export type GroupNames = {
  adjectives: Record<string,string>;
  groups: Record<string,{ pair: string; trio: string }>;
};
const add = (value: Text) => append(state.name,value);
const name = (field: Selection) => textField("name",field.chosen);
export const selectedCount = (fields: readonly Selection[],group: string,id: string) =>
  sum(...fields.map(f => tagValue(f.chosen,group,id)));

export function groupedNames(fields: readonly Selection[],names: GroupNames): Effects {
  const first = fields[0]!;
  const adjectives = Object.entries(names.adjectives);
  if (!adjectives.length) throw Error("Missing ability names");
  const single = when(absent(first.selected),[add("Nothing")],[
    cases(adjectives.map(([id,label]) => [present(tagValue(first.chosen,"IsAttr",id)),[add(label+" ")]])),
    add(displayName(first.chosen)),
  ]);
  function title(n: number): Effects {
    if (n === 1) return [single];
    const picks = fields.slice(0,n);
    const abbr = picks.map(p => textField("aAbbr",p.chosen));
    const groups: Branch[] = Object.entries(names.groups).map(([id,labels]) => [
      eq(selectedCount(picks,"AttribCat",id),n),
      n === 3 ? [add(labels.trio)] : [
        add(labels.pair+" ("),add(format(abbr[0]!,", ")),add(format(abbr[1]!,")")),
      ],
    ]);
    const mixed = abbr.map((a,i) => add(i === n-1 ? a : format(a,i === n-2 ? " and " : ", ")));
    return [cases([...groups,[absent(picks[n-1]!.selected),title(n-1)]],mixed)];
  }
  return title(fields.length);
}

export function listNames(fields: readonly Selection[]): Effects {
  const first = fields[0]!;
  function rest(n: number): Effects {
    if (n < 2) return [];
    const parts: Text[] = fields.slice(1,n).flatMap((field,i) => [i === n-2 ? " and " : ", ",name(field)]);
    return [when(present(fields[n-1]!.selected),[add(format(...parts))],rest(n-1))];
  }
  return [when(present(first.selected),[add(name(first))],[add("Nothing")]),...rest(fields.length)];
}

export function rankSuffix(enabled: Numeric,skills: readonly Selection[],step: number) {
  const show = gt(state.index,step-1);
  return when(present(enabled),[
    when(show,[add(" (")]),
    ...skills.map((skill,i) => when(present(skill.selected),[add(i ? format(", ",name(skill)) : name(skill))])),
    when(show,[add(")")]),
  ]);
}
