import type { RankFields } from "./editor";
import { program as p } from "type20/core";
import { abilityId, type AbilityScore } from "type20/pf1";

export type GroupNames = {
  adjectives: Partial<Record<AbilityScore,string>>;
  groups: Record<string,{ pair: string; trio: string }>;
};
const add = (value: p.Text) => p.append(p.state.name,value);
const name = (field: p.Selection) => p.textField("name",field.chosen);
export const selectedCount = (fields: readonly p.Selection[],group: string,id: string) =>
  p.sum(...fields.map(f => p.multiply(f.selected,p.tagValue(f.chosen,group,id))));

export function groupedNames(fields: readonly p.Selection[],names: GroupNames): p.Effects {
  const first = fields[0]!;
  const adjectives = Object.entries(names.adjectives) as [AbilityScore,string][];
  if (!adjectives.length) throw Error("Missing ability names");
  const single = p.when(p.absent(first.selected),[add("Nothing")],[
    p.cases(adjectives.map(([id,label]) => [p.present(p.tagValue(first.chosen,"IsAttr",abilityId(id))),[add(label+" ")]])),
    add(p.displayName(first.chosen)),
  ]);
  function title(n: number): p.Effects {
    if (n === 1) return [single];
    const picks = fields.slice(0,n);
    const abbr = picks.map(field => p.textField("aAbbr",field.chosen));
    const groups: p.Branch[] = Object.entries(names.groups).map(([id,labels]) => [
      p.eq(selectedCount(picks,"AttribCat",id),n),
      n === 3 ? [add(labels.trio)] : [
        add(labels.pair+" ("),add(p.format(abbr[0]!,", ")),add(p.format(abbr[1]!,")")),
      ],
    ]);
    const mixed = abbr.map((a,i) => add(i === n-1 ? a : p.format(a,i === n-2 ? " and " : ", ")));
    return [p.cases([...groups,[p.absent(picks[n-1]!.selected),title(n-1)]],mixed)];
  }
  return title(fields.length);
}

export function listNames(fields: readonly p.Selection[]): p.Effects {
  const first = fields[0]!;
  function rest(n: number): p.Effects {
    if (n < 2) return [];
    const parts: p.Text[] = fields.slice(1,n).flatMap((field,i) => [i === n-2 ? " and " : ", ",name(field)]);
    return [p.when(p.present(fields[n-1]!.selected),[add(p.format(...parts))],rest(n-1))];
  }
  return [p.when(p.present(first.selected),[add(name(first))],[add("Nothing")]),...rest(fields.length)];
}

export function rankSuffix(ranks: RankFields) {
  const names = p.local("skillnames","string");
  return [
    p.declare(names),p.set(names,""),
    ranks.forEachSelected(skill => [
      p.when(p.present(p.length(names)),[p.append(names,", ")]),
      p.append(names,name(skill)),
    ]),
    p.when(p.present(p.length(names)),[add(p.format(" (",names,")"))]),
  ];
}
