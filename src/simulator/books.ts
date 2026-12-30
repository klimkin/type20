import type { Book, Caster, Spell, SpellItem } from "./magic";

type Source = SpellItem | { kind:"book"; id:string; spell:string; deciphered?:boolean };
type Copy = {
  reasons:string[]; retryDays?:number; studyMinutes?:number; dc?:number; specialtyBonus?:number;
  writeMinutes?:number; pages?:number; gp?:number; proposed?:{ book:Book; removeFromScroll?:string };
};

// Core Rulebook, Magic, Arcane Magical Writings. All routes use the same
// physical page count. A proposal never mutates either volume.
export function library(caster: Caster, lookup: (id:string) => Spell | undefined, school:string | undefined,
  grants: readonly { level:number; count:number | undefined; highest:number; intelligence:number | undefined }[],
  overrides:ReadonlyMap<number,number>,
  cantrips: readonly string[], requirements: string[], unavailable: (id:string) => string[],
  reservedItem: (item:SpellItem) => boolean, limits: readonly string[]) {
  const books = caster.books ?? [];
  const find = (id:string) => {
    const matches = books.filter(b => b.id === id);
    return matches.length === 1 ? matches[0] : undefined;
  };
  function write(bookId:string, added:readonly string[], reasons:string[]) {
    const book = find(bookId);
    if (!book?.accessible || book.borrowed || caster.class !== "Wizard" ||
      !Number.isSafeInteger(book.pages) || book.pages < 0) {
      reasons.push("Accessible wizard spellbook required");
      return;
    }
    const spells = [...book.spells,...added];
    if (new Set(spells).size !== spells.length) reasons.push("Duplicate spell in book");
    let pages = 0;
    for (const id of spells) {
      const n = lookup(id)?.levels.Wizard;
      if (n === undefined) reasons.push("Unknown page count for " + id);
      else pages += Math.max(1,n);
    }
    if (pages > book.pages) reasons.push("Insufficient pages");
    if (!reasons.length) return { ...book,spells };
  }
  function eligibility(key:string, spells:readonly string[]) {
    const level = Number(key);
    const grant = grants[level - 1];
    if (!grant || String(level) !== key) return ["Wizard level unavailable: " + key];
    if (grant.intelligence === undefined) return ["Unresolved Intelligence at wizard level " + key];
    const reasons:string[] = [];
    if (spells.length !== grant.count) reasons.push("Wrong spell count at wizard level " + key);
    for (const id of spells) {
      const n = lookup(id)?.levels.Wizard;
      if (n === undefined || (level === 1 && n !== 1) || n > grant.highest ||
        grant.intelligence === undefined || grant.intelligence < 10 + n)
        reasons.push(id + " is ineligible at wizard level " + key);
    }
    return reasons;
  }
  // Book contents can also come from copying. Only the explicit free
  // selections are evidence of a claim against a particular class level.
  const claimed = new Set(cantrips);
  const learningIssues = Object.entries(caster.learned ?? {}).flatMap(([level,ids]) => {
    const reasons = eligibility(level,ids);
    for (const id of ids) {
      if (claimed.has(id)) reasons.push("Already learned " + id);
      claimed.add(id);
    }
    return reasons.length ? [{level,message:reasons.join(". ")}] : [];
  });
  function learn(bookId:string, byLevel:Readonly<Record<number,readonly string[]>>) {
    const reasons = [...requirements];
    const learned = { ...caster.learned };
    const learningOverrides = {...caster.learningOverrides};
    const added:string[] = [];
    const owned = new Set(books.filter(book => !book.borrowed).flatMap(book => book.spells));
    for (const ids of Object.values(learned)) for (const id of ids) owned.add(id);
    for (const key of Object.keys(byLevel)) {
      const level = Number(key);
      const grant = grants[level - 1];
      if (!grant || String(level) !== key || learned[level]) {
        reasons.push("Invalid or already claimed wizard level " + key);
        continue;
      }
      const spells = byLevel[level]!;
      const override = overrides.get(level);
      if (override !== undefined) learningOverrides[level] = override;
      else delete learningOverrides[level];
      reasons.push(...eligibility(key,spells));
      if (level === 1) for (const id of cantrips) if (!owned.has(id)) added.push(id);
      for (const id of spells) {
        if (owned.has(id) || cantrips.includes(id)) reasons.push("Already learned " + id);
        added.push(id);
        owned.add(id);
      }
      learned[level] = [...spells];
    }
    const book = write(bookId,added,reasons);
    const outstanding = grants.filter(g => !(book ? learned : caster.learned)?.[g.level]);
    return { reasons,outstanding,...(book && { proposed:{ ...caster,learned,
      ...(caster.learningOverrides || Object.keys(learningOverrides).length ? {learningOverrides} : {}),
      books:books.map(b => b.id === bookId ? book : b) } }) };
  }
  function copy(bookId:string, source:Source, learned:boolean): Copy {
    const spell = lookup(source.spell);
    const n = spell?.levels.Wizard;
    const reasons = [...limits];
    let duplicate = false;
    if (source.kind === "book") {
      const from = find(source.id);
      if (!from?.accessible || (from.borrowed && !source.deciphered) || !from.spells.includes(source.spell))
        reasons.push("Deciphered accessible source book required");
      else duplicate = !from.borrowed;
    } else if (source.kind !== "scroll" || !source.deciphered || source.tradition !== "Wizard" ||
      !Number.isSafeInteger(source.charges) || source.charges < 1) reasons.push("Deciphered arcane scroll required");
    else if (reservedItem(source)) reasons.push("Item reserved for pending cast");
    const book = write(bookId,[source.spell],reasons);
    if (!book || n === undefined) return { reasons };
    const writing = writingCost(n);
    if (duplicate) return { reasons,pages:writing.pages,gp:writing.gp/2,writeMinutes:writing.writeMinutes/2,
      proposed:{ book } };
    const check = { studyMinutes:60,dc:15 + n,specialtyBonus:spell?.school === school ? 2 : 0 };
    if (!learned) return { reasons,...check,retryDays:7 };
    return { reasons,...check,...writing,
      proposed:{ book,...(source.kind === "scroll" && { removeFromScroll:source.id }) } };
  }
  function writingCost(n:number) {
    return { writeMinutes:n ? 60*n : 30,pages:Math.max(1,n),gp:n ? 10*n*n : 5 };
  }
  function borrow(bookId:string,id:string,deciphered:boolean,passed:boolean) {
    const book = find(bookId);
    const n = lookup(id)?.levels.Wizard;
    const reasons = [...limits];
    if (caster.class !== "Wizard" || n === undefined || !book?.accessible || !book.borrowed || !book.spells.includes(id) ||
      !books.some(b => !b.borrowed && b.spells.includes(id))) reasons.push("Known spell in a borrowed book required");
    if (!deciphered) reasons.push("Decipher the writing first");
    const failed = !passed && !reasons.length;
    if (failed) reasons.push("Borrowed spell check failed");
    return { reasons,...(n !== undefined && { decipherDC:20+n,dc:15+n }),available:!reasons.length,
      ...(failed && { retry:"nextDay" as const }) };
  }
  function replace(bookId:string, preparation:string): {
    reasons:string[]; pages?:number; writeMinutes?:number; gp?:number; proposed?:Caster;
  } {
    const picks = caster.preparations.filter(p => p.id === preparation);
    const pick = picks[0];
    const n = pick && lookup(pick.spell)?.levels.Wizard;
    const reasons = [...limits];
    if (!pick || picks.length !== 1 || pick.spent || n === undefined)
      return { reasons:["Unspent wizard preparation required"] };
    reasons.push(...unavailable(preparation));
    const book = write(bookId,[pick.spell],reasons);
    return { reasons,...writingCost(n),...(book && { proposed:{ ...caster,
      books:books.map(b => b.id === bookId ? book : b),
      preparations:caster.preparations.map(p => p === pick ? { ...p,spent:true } : p) } }) };
  }
  return { learn,copy,borrow,replace,learning:grants,learningIssues };
}
