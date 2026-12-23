import assert from "node:assert/strict";
import { readXml, type Element } from "../../tools/xml";
import { hero, type Fields, type Options } from "./expressions";
import { script } from "./script";

export const rolls = ["Attack","svRef","svFort","AllSkills","svWill","Initiative"];
export const alignments = "LG NG CG LN N CN LE NE CE".split(" ");
export const zero = rolls.map(() => 0);
export const cards = [1,2,8,9,17,26,45,53,35];
export const penalties = [-2,-2,-2,-2,-1,-1];
export const saved = "XAPRPPRPPA1A1A-R2R-F-C2C-S-";
export const firstNine = Array.from({length: 9},(_,i) => i);

export function data(path: string) {
  const doc = readXml(path);
  assert.equal(doc.attr("signature"),"Hero Lab Data");
  return doc;
}

export function* readings() {
  for (const [i,alignment] of alignments.entries()) {
    for (const opposite of alignment === "N" ? [0,2,6,8] : [8-i]) {
      for (let first = 0; first < 54; first++) {
        const draw = firstNine.map(j => (first + 5*j) % 54);
        const counts = Array<number>(18).fill(0);
        const rows = draw.map(k => {
          const suit = Math.floor(k / 9), kind = k%9 === opposite ? 2 : Number(k%9 === i);
          counts[suit*3+kind]!++;
          return "ARFSWC"[suit]! + "12-"[kind]!;
        });
        const penalty = rolls.map((_,j) => 0 - draw.filter(k =>
          k%9 === opposite && [j,5].includes(Math.floor(k/9))).length);
        yield { alignment, opposite: alignments[opposite]!, draw, counts, rows, penalty };
      }
    }
  }
}

function fixed(draw: number[]) {
  const pool = Array.from({length:54},(_,i) => i);
  let index = 0;
  return (limit: number) => {
    assert.equal(limit,pool.length);
    const choice = pool.indexOf(draw[index++]!);
    assert(choice >= 0,"Unexpected draw or duplicate card");
    pool.splice(choice,1);
    return choice;
  };
}

export type Run = Options & { alignment?: string | null; draw?: number[]; existing?: number };
export function session({ alignment = "LG", draw, existing = 0, ...options }: Run) {
  const h = hero();
  if (alignment) {
    const i = alignments.indexOf(alignment);
    assert(i >= 0);
    h.tags.push("Alignment." + ["Lawful","NeutralLC","Chaotic"][i%3],
      "Alignment." + ["Good","NeutralGE","Evil"][Math.floor(i/3)]);
  }
  const context = {
    hero: h, tags: [] as string[], catalog: [{ fields: { name: "Harrowing", id: "mockID" },tags: [] }],
    ...options, ...(draw && { random: fixed(draw) }),
  };
  for (const key of rolls) {
    h.penalties[key] = 0;
    h.bonuses[key] = { BonLuck: existing };
  }
  const total = (byType: Record<string, number>) => Object.values(byType).reduce((a,b) => a+b,0);
  return { context, totals: () => [Object.values(h.penalties),Object.values(h.bonuses).map(total)] as const };
}

export function schedule(things: Element[]) {
  const order = ["First","PreLevel","Render"];
  return things.flatMap((thing,index) => thing.all("eval").map(event => {
    const phase = event.attr("phase"), priority = Number(event.attr("priority"));
    assert(order.includes(phase),phase);
    const timing = (phase === "PreLevel" ? "Pre-levels" : phase) + "/" + priority;
    return { index, phase: order.indexOf(phase), priority, evaluate: script(event.text,timing) };
  })).sort((a,b) => a.phase - b.phase || a.priority - b.priority);
}

export function rows(things: Element[], probe = false) {
  const master = things[0]!, jobs = schedule(things);
  const visibility = master.all("bootstrap").map(b => b.all("containerreq")[0]?.text.replace("hero#",""));
  function fresh(pDuration = "DRAW") {
    const fields: Fields[] = things.map(t => Object.fromEntries(t.all("fieldval").map(v => {
      const key = v.attr("field"), value = v.attr("value");
      return [key,["pIsOn","pAdjust","pUsePicks"].includes(key) ? Number(value) : value];
    })));
    assert(fields.every(f => f.pSource === master.attr("name")));
    fields[0]!.pDuration = pDuration;
    fields[0]!.pAdjust ??= 0;
    if (probe) Object.assign(fields[0]!,{ pChosen: "", "pModeTable[0]": "", "pModeTable[1]": "", pMode: 0 });
    return fields;
  }
  function run(fields: Fields[], options: Run = {}) {
    const parent = fields[0]!, { context, totals } = session({...options,parent});
    delete parent.info;
    for (const f of fields) f.shown = 1;
    for (const {index,evaluate} of jobs) {
      if (index && !context.hero.tags.includes(visibility[index-1]!)) fields[index]!.shown = 0;
      else evaluate(fields[index]!,context);
    }
    if (!probe) assert(fields.every(f => f.pSource === master.attr("name")));
    return totals();
  }
  return { fresh,run };
}
