import type {
  Action, Adjustment, Amount, Collection, Control, DefinitionChoice, Feature, Filter, Grant, Label,
  Gizmo, Minion, PickRef, Predicate, Prerequisite, Procedure, Stat, Step, ThingRef,
} from "../adjustment";
import { reserve, type Bootstrap, type Thing, type ThingPart } from "./document";
import { validateIdentity } from "./plan";
import { ownerEntity } from "./owner-form";
import { instances } from "./instances";
import { savedState } from "./saved-state";
import * as x from "./expressions";
import * as e from "./effects";
import { same, length, position, left, right } from "./collections";
import { compilePrograms, batches, guarded, scheduled, prerequisite, type Program } from "./program";
import { isDeepStrictEqual } from "node:util";

const timing: Record<Step, [string, number]> = {
  selectForm: ["First", 50],
  beforeForm: ["First", 900],
  reach: ["Render", 1000],
  form: ["First", 1000],
  weight: ["PreLevel", 1000],
  gear: ["PreLevel", 11000],
  equipment: ["First", 20000],
  checks: ["PreLevel", 10000],
  damage: ["PreAttr", 10000],
  difficulty: ["PostAttr", 20000],
  enhancement: ["First", 10000],
  critical: ["Final", 50000],
  replaceType: ["PreLevel", 25000],
  extendType: ["PreLevel", 25050],
  presentation: ["Render", 99999999],
  actorSummary: ["Final", 999999],
  damageNote: ["Final", 20500],
  situational: ["Final", 25000],
};

function identifier(value: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value)) throw Error("Invalid identifier: " + value);
  return value;
}
function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw Error("Expected integer");
  return String(value);
}

function tagName(filter: Filter) {
  return identifier(filter.group) + "." + identifier(filter.tag);
}

function query(from: Collection) {
  return (from.filters ?? []).map(filter => (filter.exclude ? "!" : "") + tagName(filter)).join(" & ");
}

function definitionFilter(input: DefinitionChoice) {
  const clauses = [x.tagged("component",identifier(input.component))];
  for (const [key,tags] of Object.entries(input.groups ?? {})) {
    if (!tags.length) throw Error("Empty definition filter");
    const terms = tags.map(tag => x.tagged(identifier(key),identifier(tag)));
    clauses.push(terms.length === 1 ? terms[0]! : x.grouped(x.matchAny(...terms)));
  }
  for (const { group,tag } of input.exclude ?? []) clauses.push(x.without(identifier(group),identifier(tag)));
  return x.matchAll(...clauses);
}

class Context {
  readonly fields: ThingPart[] = [];
  readonly tags: ThingPart[] = [];
  readonly guards: e.Effect[];
  readonly menuSetup: e.Effect[] = [];
  readonly actorSetup: Program[] = [];
  readonly bindings = new Map<Control, { field: string; owner: x.Target }>();
  scripts = new Map<Step, e.Effects[]>();
  member: PickRef | undefined;
  bootstrap: ThingRef | undefined;
  private sequences = 0;
  private tagChanges = 0;
  private numbers = 0;
  private conditions = 0;
  private parameterized = false;
  editor?: NonNullable<Adjustment["editor"]>;

  constructor(inputs: readonly Control[], id: string, parent?: Context, readonly minion?: Minion,
    readonly gizmo?: Gizmo) {
    if (parent) {
      this.guards = [e.stopIf(x.absent(x.numberField("pIsOn",x.root)))];
      for (const [input,{ field }] of parent.bindings) {
        this.bindings.set(input,{ field,owner: x.root });
        if (input.kind === "choice" || input.kind === "definitionChoice") this.guards.push(selectionGuard(field,x.root));
      }
      return;
    }
    this.guards = [e.stopIf(x.absent(x.numberField("pIsOn")))];
    let menus = 0;
    let texts = 0;
    let hasCounter = false;
    for (const input of inputs) {
      if (this.bindings.has(input)) throw Error("Duplicate input");
      if (input.kind === "text") {
        const field = ["pSource", "pDuration"][texts++];
        if (!field) throw Error("Only two text inputs fit on an adjustment");
        this.fields.push(["fieldval", { field, value: input.initial }]);
        this.bindings.set(input,{ field,owner: x.self });
      } else if (input.kind === "choice" || input.kind === "definitionChoice") {
        if (input.kind === "choice" && (input.from.minion || input.from.gizmo)) throw Error("Pick menus require the current hero");
        if (++menus > 2) throw Error("Only two selections fit on an adjustment");
        const group = menus === 1 ? "Adjustment" : "Adjust2nd";
        const field = menus === 1 ? "pChosen" : "pChosen2";
        const suffix = menus === 1 ? "" : "2";
        if (input.kind === "definitionChoice") {
          // Static fields alone gave an empty menu. Initialize even while off or unselected.
          this.menuSetup.push(e.set(x.numberField("pUsePicks"+suffix),0),
            e.set(x.textField("pCandExpr"+suffix),x.read(definitionFilter(input),new x.Scope())));
          this.tags.push(["tag", { group, tag: id, name: input.component }]);
        } else if (input.from.filters?.length) {
          const value = "component." + identifier(input.from.component) + " & " + query(input.from);
          this.fields.push(["fieldval", { field: "pCandExpr" + suffix, value }],
            ["fieldval", { field: "pUsePicks" + suffix, value: 1 }]);
          this.tags.push(["tag", { group, tag: id, name: input.from.type }]);
        } else {
          if (!input.from.menu) throw Error("Collection has no selection menu");
          this.tags.push(["tag", { group, tag: identifier(input.from.menu) }]);
        }
        this.guards.push(selectionGuard(field));
        this.bindings.set(input,{ field,owner: x.self });
      } else {
        if (hasCounter) throw Error("Only one adjustment counter is available");
        hasCounter = true;
        if (input.initial < input.min || input.initial > input.max) throw Error("Invalid counter range");
        for (const [field, value] of Object.entries({
          pMinimum: input.min, pMaximum: input.max, pAdjust: input.initial,
        })) this.fields.push(["fieldval", { field, value: integer(value) }]);
        this.bindings.set(input,{ field: "pAdjust",owner: x.self });
      }
    }
    if (!hasCounter) this.tags.push(["tag", { group: "Helper", tag: "NoIncr" }]);
  }

  // Each instance owns its activation state and can still read the parent's controls.
  ability(grant: Extract<Grant, { kind: "activation" | "ability" }>): Thing {
    if (!grant.effects.length) throw Error("Empty " + grant.kind);
    const child = new Context([], grant.id, this, this.minion);
    child.tags.push(["tag", { group: "Helper", tag: "ShowSpec" }]);
    if (grant.kind === "activation") {
      child.guards.unshift(e.stopIf(x.absent(x.numberField("abilActive"))));
      child.parameterized = !!grant.instances;
      if (!grant.instances) child.fields.push(["fieldval", { field: "actName", value: grant.name }]);
      child.tags.push(["tag", { group: "Helper", tag: "SpecUp" }], ["tag", { group: "User", tag: "Activation" }]);
    }
    if (grant.kind === "activation" && grant.amount) {
      const n = grant.amount;
      if (child.bindings.has(n)) throw Error("Counter already owned by parent");
      if (n.initial < n.min || n.initial > n.max) throw Error("Invalid activation range");
      child.fields.push(["fieldval", { field: "actUserMin", value: integer(n.min) }],
        ["fieldval", { field: "actUserMax", value: integer(n.max) }],
        ["fieldval", { field: "actUser", value: integer(n.initial) }]);
      child.tags.push(["tag", { group: "Helper", tag: "UserAdjust" }]);
      child.bindings.set(n,{ field: "actUser",owner: x.self });
    }
    grant.effects.forEach(action => child.action(action));
    return ["thing", { id: grant.id, name: grant.name, compset: "Ability",
      ...(grant.help ? { description: grant.help } : {}) },
      ...child.fields, ...child.tags, ...compilePrograms(child.programs()), ...requirements(grant.prerequisites)];
  }

  actor(minion?: Minion) {
    if (!minion) return x.hero;
    if (minion !== this.minion) throw Error("Undeclared minion");
    return x.minion(identifier(minion.id));
  }

  binding(input: Control) {
    const binding = this.bindings.get(input);
    if (!binding) throw Error("Undeclared adjustment input");
    return binding;
  }

  chosen(input: Control) {
    const { field,owner } = this.binding(input);
    return x.selection(field,owner).chosen;
  }

  pick(ref: PickRef): x.Target {
    if (ref.kind === "member") {
      if (ref !== this.member) throw Error("Collection member outside its loop");
      return x.each;
    }
    return ref.kind === "fixed" ? x.child(identifier(ref.id)) : this.chosen(ref);
  }

  reference(ref: ThingRef | PickRef): x.Target {
    switch (ref.kind) {
      case "definition": return x.definition(identifier(ref.id));
      case "definitionChoice": return this.chosen(ref);
      case "bootstrap":
        if (ref !== this.bootstrap) throw Error("Bootstrap outside its loop");
        return x.eachThing;
      default: return this.pick(ref);
    }
  }

  stat(stat: Stat) {
    return x.numberField(identifier(stat.field),this.pick(stat.target));
  }

  number(value: Amount,argument = false): x.Numeric {
    if (typeof value === "number") return Number(integer(value));
    const operand = (v: Amount) => this.number(v,argument);
    const materialize = (v: x.Numeric) => argument ?
      e.calculated<number>("num"+ ++this.numbers,"number",dest => [e.set(dest,v)]) : v;
    switch (value.kind) {
      case "savedCount":
        if (value.editor !== this.editor) throw Error("Undeclared saved counter");
        return materialize(x.parens(savedState(value.editor.labels.length).layout.fields.counts.at(value.index)));
      case "parameter":
        if (!this.parameterized) throw Error("Unbound activation parameter");
        return x.numberField("abValue2");
      case "counter": {
        const { field,owner } = this.binding(value);
        return x.numberField(field,owner);
      }
      case "stat": return this.stat(value);
      case "tagMax": return x.tagMaximum(this.reference(value.target),identifier(value.group));
      case "definitionValue": return x.numberField(identifier(value.field),this.reference(value.target));
      case "heroField": return x.heroValue(identifier(value.id));
      case "indexed": return x.tableNumber(this.pick(value.stat.target),identifier(value.stat.field),this.number(value.index));
      case "quotient":
        if (value.divisor <= 0) throw Error("Expected positive divisor");
        return materialize(x.floor(x.divide(operand(value.value),Number(integer(value.divisor)))));
      case "minimum":
      case "maximum": return materialize(x.limit(value.kind,operand(value.left),operand(value.right)));
      default: {
        const op = { plus: x.sum,minus: x.subtract,times: x.multiply }[value.kind];
        return materialize(x.parens(op(this.number(value.left),this.number(value.right))));
      }
    }
  }

  label(value: Label): x.Text {
    if (typeof value === "string") return value;
    switch (value.kind) {
      case "text": {
        const { field,owner } = this.binding(value);
        return x.textField(field,owner);
      }
      case "signed": return x.signed(this.number(value.value,true));
      case "numberText": return x.format("",this.number(value.value,true));
      case "name": return x.textField("name",this.reference(value.target));
      case "id": return x.recordId(this.reference(value.target));
      case "definitionCount": {
        if (this.bootstrap) throw Error("Cannot count definitions inside a bootstrap loop");
        const count = e.calculated<number>("total"+ ++this.numbers,"number",dest => [
          e.set(dest,0),e.forEachThing(identifier(value.query.component),[e.increase(dest,1)],definitionFilter(value.query)),
        ]);
        return x.format("",count);
      }
      case "tagIds":
      case "tagNames": return x.tagList(this.reference(value.target),identifier(value.group),"/",value.kind === "tagNames");
      case "join":
        if (!value.parts.length) throw Error("Empty label");
        return x.format(...value.parts.map(p => this.label(p)));
      case "sequence": {
        const id = ++this.sequences,index = x.local("ix"+id),term = x.local("term"+id);
        const first = this.number(value.first),count = this.number(value.count);
        return e.calculated<string>("seq"+id,"string",dest => [
          e.declare(index),e.set(index,0),e.set(dest,""),e.declare(term),e.set(term,first),
          e.repeatWhile(x.lt(index,count),[
            e.when(x.gt(index,0),[e.append(dest,"/")]),e.append(dest,x.signed(term)),
            e.increase(term,Number(integer(value.increment))),e.increase(index,1),
          ]),
        ]);
      }
    }
  }

  condition(test: Predicate): x.Test {
    switch (test.kind) {
      case "compare": return ({ equal: x.eq,above: x.gt,below: x.lt })[test.op](this.number(test.left),this.number(test.right));
      case "matches": return (test.filter.exclude ? x.absent : x.present)(
        x.tagValue(this.pick(test.target),identifier(test.filter.group),identifier(test.filter.tag)));
      case "hasBootstrap": return x.present(x.bootstrapped(this.reference(test.target),identifier(test.id)));
      case "definitionIs": return same(x.recordId(this.reference(test.target)),identifier(test.id));
      case "exists": return x.present(x.childLives(this.actor(test.minion),identifier(test.id)));
      case "all":
      case "any": {
        if (!test.terms.length) throw Error("Empty predicate");
        const name = "hits"+ ++this.conditions,terms = test.terms.map(t => this.condition(t));
        const hits = e.calculated<number>(name,"number",dest => [
          e.set(dest,0),...terms.map(term => e.when(term,[e.increase(dest,1)])),
        ]);
        return test.kind === "all" ? x.eq(hits,terms.length) : x.gt(hits,0);
      }
    }
  }

  emit(step: Step,...body: e.Effect[]) {
    const lines = this.scripts.get(step) ?? [];
    lines.push(body);
    this.scripts.set(step,lines);
  }

  block(actions: readonly Action[],wrap: (body: e.Effects) => e.Effect) {
    if (!actions.length) throw Error("Empty effect block");
    const outer = this.scripts;
    this.scripts = new Map();
    for (const action of actions) this.action(action);
    const inner = this.scripts;
    this.scripts = outer;
    for (const [step,blocks] of inner) this.emit(step,wrap(blocks.flat()));
  }

  action(action: Action): void {
    switch (action.kind) {
      case "call": return this.emit(action.step,e.call(identifier(action.procedure.id)));
      case "appendDescription":
        return this.emit(this.minion ? "actorSummary" : "checks",e.append(x.textField("DescAppend"),x.format("{br}",this.label(action.label))));
      case "eachBootstrap": {
        if (this.bootstrap) throw Error("Nested bootstrap loops are unsupported");
        const target = action.target;
        this.bootstrap = action.item;
        const filter = action.component === undefined ? undefined : x.tagged("component",identifier(action.component));
        this.block(action.effects,body => target.kind === "definitionChoice"
          ? e.forEachBootstrap(this.reference(target),body,filter)
          : e.forEachThing(identifier(target.component),[e.forEachBootstrap(x.eachThing,body,filter)],x.tagged("thingid",identifier(target.id))));
        this.bootstrap = undefined;
        return;
      }
      case "title": return this.emit("presentation",e.set(x.textField("livename"),this.label(action.label)));
      case "annotate": return this.emit("presentation",e.append(x.textField("livename",this.pick(action.target)),this.label(action.label)));
      case "situational":
      case "damageNote": return this.emit(action.kind,e.note(action.kind === "situational" ? "situational" : "extradamage",
        this.pick(action.target),this.label(action.label),x.textField("name")));
      case "when": {
        const condition = this.condition(action.test);
        return this.block(action.effects,body => e.when(condition,body));
      }
      case "each": {
        if (this.member) throw Error("Nested collection loops are unsupported");
        const from = action.item.from;
        if (from.gizmo && (from.minion || from.gizmo !== this.gizmo)) throw Error("Undeclared gizmo");
        this.actor(from.minion);
        this.member = action.item;
        this.block(action.effects,body => e.forEachPick(from,body));
        this.member = undefined;
        return;
      }
      case "mark":
      case "unmark": {
        const p = this.pick(action.target),group = identifier(action.group);
        if (typeof action.tag === "string") return this.emit(action.step,action.kind === "mark"
          ? e.assignTag(p,group,identifier(action.tag)) : e.removeTag(p,group,action.tag === "?" ? undefined : identifier(action.tag)));
        const tag = x.local("tagkey"+ ++this.tagChanges,"string");
        this.emit(action.step,e.declare(tag),e.set(tag,x.format(group+".",this.number(action.tag,true))),
          (action.kind === "mark" ? e.assignText : e.deleteText)(p,tag));
        return;
      }
      case "heroValue": return this.emit(action.step,e.set(x.heroValue(identifier(action.id)),this.number(action.amount)));
      case "abilityValue": return this.emit(action.step,e.increase(x.abilityValue(identifier(action.id)),this.number(action.amount)));
      case "skillBonus": return this.emit("checks",e.increase(x.skillBonusField(identifier(action.id)),this.number(action.amount)));
      case "bonus": return this.emit(action.step,e.modify("bonus",identifier(action.field),this.pick(action.target),this.number(action.amount),true));
      default: {
        const dest = this.stat(action.stat),v = this.number(action.amount);
        const op = { add: () => e.increase(dest,v),set: () => e.set(dest,v),multiply: () => e.set(dest,x.multiply(dest,v)),
          floorAt: () => e.set(dest,x.limit("maximum",dest,v)),capAt: () => e.set(dest,x.limit("minimum",dest,v)) };
        this.emit(action.stat.step,op[action.kind]());
      }
    }
  }

  programs() {
    return [
      ...Array.from(this.scripts,([step,blocks]) => batches(...timing[step],blocks,this.guards)).flat(),
      ...(this.menuSetup.length ? [scheduled("PreLevel",11000,this.menuSetup)] : []),
      ...this.actorSetup,
    ];
  }
}

function selectionGuard(field: string,owner = x.self) {
  return e.stopIf(x.absent(x.selection(field,owner).selected));
}

function bootstrap(id: string, condition = "", properties: Feature["properties"] = {}): ThingPart {
  const requirement = condition || "fieldval:pIsOn <> 0";
  const tags = Object.entries(properties).map(([group, tag]) => {
    if (!/^[a-zA-Z0-9_]{1,10}$/.test(tag)) throw Error("Invalid granted property");
    return ["autotag", { group: identifier(group), tag }] as const;
  });
  return ["bootstrap", { thing: identifier(id) },
    ["containerreq", { phase: "First", priority: 500 }, requirement], ...tags];
}

function catalog(rule: Adjustment, ctx: Context, grants: ThingPart[], children: Thing[], reserved: Set<string>) {
  if (!rule.profiles) return;
  if (!rule.profiles.length) throw Error("Empty profile catalog");
  if (rule.inputs?.some(input => input.kind === "choice" || input.kind === "definitionChoice")) throw Error("Profiles own the selection menu");
  ctx.fields.push(["fieldval", { field: "pUsePicks", value: 0 }],
    ["fieldval", { field: "pCandExpr", value: "component.SelectHelp & Custom." + rule.id }]);
  ctx.tags.push(["tag", { group: "Adjustment", tag: rule.id, name: "Form" }]);
  ctx.guards.push(selectionGuard("pChosen"));
  if (rule.exclusive) {
    ctx.tags.push(["tag", { group: "Custom", tag: rule.exclusive, name: rule.exclusive }]);
    ctx.guards.push(e.when(x.present(x.tagValue(x.hero,"Custom",identifier(rule.exclusive))),
      [e.stopIf(x.absent(x.tagValue(x.hero,"Custom",rule.id)))]));
  }
  const chosen = x.selection("pChosen").chosen;
  ctx.emit("selectForm",e.collectTags(chosen,"Custom"),e.forward("Custom"));
  ctx.emit("presentation",e.set(x.textField("livename"),x.format(x.textField("name")," - ",x.textField("name",chosen))));

  const tags = new Map<string, ThingPart[]>();
  const groups = new Map<string, string>();
  // A shared tag avoids listing every eligible form in the bootstrap condition.
  function selector(ids: string[]) {
    if (ids.length === 1) return "Custom." + ids[0];
    const signature = ids.join(",");
    const existing = groups.get(signature);
    if (existing) return existing;
    const tag = "tG" + Bun.SHA256.hash(rule.id + ":" + signature, "hex").slice(0, 8);
    reserve(reserved, "Custom tag", tag);
    for (const id of ids) tags.get(id)!.push(["tag", { group: "Custom", tag, name: tag }]);
    groups.set(signature, "Custom." + tag);
    return "Custom." + tag;
  }

  const shared = new Map<string, { feature: Feature; ids: string[] }>();
  const scripts = new Map<Step, Map<string, { body: e.Effects; ids: string[] }>[]>();
  const outer = ctx.scripts;
  for (const profile of rule.profiles) {
    const id = identifier(profile.id);
    if (!profile.effects?.length && !profile.grants?.length) throw Error("Empty profile: " + id);
    tags.set(id, [
      ["tag", { group: "Custom", tag: rule.id, name: rule.source.name }],
      ["tag", { group: "Custom", tag: id, name: profile.name }],
    ]);
    ctx.scripts = new Map();
    for (const action of profile.effects ?? []) ctx.action(action);
    for (const [step, lines] of ctx.scripts) {
      // Match by position as well as text so repeated actions within a profile still run twice.
      const slots = scripts.get(step) ?? [];
      lines.forEach((line, i) => {
        const slot = slots[i] ??= new Map();
        const key = e.renderEffects(line);
        const group = slot.get(key) ?? { body: line,ids: [] };
        group.ids.push(id);
        slot.set(key,group);
      });
      scripts.set(step, slots);
    }
    const counts = new Map<string, number>();
    for (const feature of profile.grants ?? []) {
      const key = JSON.stringify([feature.id, Object.entries(feature.properties ?? {}).sort()]);
      const occurrence = (counts.get(key) ?? 0) + 1;
      counts.set(key, occurrence);
      const signature = key + occurrence;
      const entry = shared.get(signature) ?? { feature, ids: [] };
      entry.ids.push(id);
      shared.set(signature, entry);
    }
  }
  ctx.scripts = outer;
  for (const [step, slots] of scripts) {
    for (const slot of slots) {
      for (const { body,ids } of slot.values()) {
        ctx.emit(step,e.when(x.present(x.tagValue(x.self,"Custom",selector(ids).slice(7))),body));
      }
    }
  }
  for (const { feature, ids } of shared.values()) {
    grants.push(bootstrap(feature.id, "hero#" + selector(ids), feature.properties));
  }
  for (const { id, name, help } of rule.profiles) {
    children.push(["thing", { id, name, compset: "SelectHelp", ...(help ? { description: help } : {}) }, ...tags.get(id)!]);
  }
}

function attachedActor(ctx: Context, reserved: Set<string>): ThingPart[] {
  if (!ctx.minion) return [];
  const { id, race } = ctx.minion;
  reserve(reserved, "minion", identifier(id));
  if (race === undefined) return [["minion", { id }]];
  const races: Bootstrap[] = [];
  if (typeof race === "string") {
    races.push(["bootstrap", { thing: identifier(race) }]);
  } else {
    const { input, directSpeeds } = race;
    const ids = input.groups?.thingid;
    if (input.component !== "BaseRace" || !ids?.length) throw Error("Expected race choices");
    if (new Set(ids.map(value => value.toLowerCase())).size !== ids.length) throw Error("Duplicate race choice");
    const chosen = ctx.chosen(input);
    const actor = ctx.actor(ctx.minion);
    // The minion exists even while the adjustment is off. Bind its race before
    // the conditional bootstraps run, independently of the readout's guards.
    for (let start = 0; start < ids.length; start += 60) {
      const lines = [selectionGuard(ctx.binding(input).field)];
      for (const raceId of ids.slice(start, start + 60)) {
        const tag = "tR" + Bun.SHA256.hash(id + ":" + identifier(raceId), "hex").slice(0, 8);
        reserve(reserved, "Custom tag", tag);
        ctx.tags.push(["tag", { group: "Custom", tag, name: tag }]);
        lines.push(e.when(same(x.recordId(chosen),raceId),[e.assignTag(actor,"Custom",tag)]));
        races.push(["bootstrap", { thing: raceId },
          ["containerreq", { phase: "First", priority: 2 }, "hero#Custom." + tag]]);
      }
      ctx.actorSetup.push(scheduled("First",1,lines));
    }
    // Inactive race bootstraps still populate the actor's shared movement picks.
    if (directSpeeds.length) {
      const clear = [selectionGuard(ctx.binding(input).field)];
      for (const speed of directSpeeds) {
        clear.push(e.when(x.absent(x.bootstrapped(chosen,identifier(speed))),[e.removeTag(x.childFound(actor,speed),"Value")]));
      }
      ctx.actorSetup.push(scheduled("First",3,clear));
    }
  }
  return [["minion", { id }, ["tag", { group: "Hero", tag: "FixedRace" }], ...races]];
}

function nativeForm(rule: Adjustment, ctx: Context, scripts: Program[]) {
  const form = rule.polyForm;
  if (!form) return;
  if (form.source.id.toLowerCase() === rule.id.toLowerCase()) throw Error("PolyForm cannot inherit itself");
  ctx.fields.push(["fieldval", { field: "pDuration", value: form.duration }]);
  ctx.tags.push(["tag", { group: "Helper", tag: "AdjPolymor" }]);
  const allowed = x.local("allowed","string"),cut = x.local("cut");
  scripts.push(scheduled("First",100,[
    e.declare(allowed),e.declare(cut),e.set(allowed,x.format(x.tagList(ctx.reference(form.source),"PolyAllow",","),",")),
    e.set(cut,position(allowed,",")),e.repeatWhile(x.gt(cut,0),[
      e.assignText(x.self,left(allowed,cut)),e.set(allowed,right(allowed,x.subtract(length(allowed),cut,1))),e.set(cut,position(allowed,",")),
    ]),
  ]));
  const { abilities,modifiers,eligibility } = form.procedures;
  for (const [priority,p] of [[200,abilities],[250,modifiers],[10000,eligibility]] as const)
    scripts.push(scheduled("First",priority,[e.call(identifier(p.id))]));
}

function requirements(prerequisites: readonly Prerequisite[] = []): ThingPart[] {
  return compilePrograms(prerequisites.map(({ message,test }) => {
    if (!message.trim()) throw Error("Empty prerequisite message");
    return prerequisite(message,new Context([],"").condition(test));
  }));
}

// Rewriting markers on load would hide fields that Classic failed to save.
function storageTrial(rule: Adjustment): Thing {
  const entries = Object.entries(rule.storageTrial!);
  if (!entries.length || rule.effects.length || rule.grants.length || rule.inputs || rule.gizmo || rule.polyForm || rule.minion || rule.profiles)
    throw Error("Expected an isolated storage trial");
  const write = [e.stopIf(x.present(x.loading)),e.stopIf(x.absent(x.numberField("pIsOn"))),e.allowEdits];
  const title = x.textField("livename"),read = [e.set(title,"Stored")];
  for (const [field,value] of entries) {
    identifier(field);
    if (typeof value === "string") {
      if (!/^[a-zA-Z0-9]+$/.test(value)) throw Error("Expected an alphanumeric marker");
      write.push(e.set(x.textField(field),value));
      read.push(e.append(title,x.format(" ",length(x.textField(field)))));
    } else {
      write.push(e.set(x.numberField(field),Number(integer(value))));
      read.push(e.append(title,x.format(" ",x.numberField(field))));
    }
  }
  return ["thing", { id: rule.id, name: rule.source.name, compset: "InPlay", description: entries.map(([k]) => k).join(" ") },
    ["fieldval", { field: "pIsOn", value: 0 }],
    ["tag", { group: "Helper", tag: "NoIncr" }],
    ...compilePrograms([scheduled("PreLevel",9900,write,1),scheduled("Render",150000,read,2)])];
}

export function adjustmentEntries(rule: Adjustment, reserved: Set<string>, shared: Map<string, Thing>): Thing[] {
  validateIdentity(rule);
  if (rule.editor && (rule.gizmo || rule.polyForm || rule.storageTrial)) throw Error("Conflicting adjustment editors");
  if (rule.storageTrial && rule.programs?.length) throw Error("Storage trials cannot run additional programs");
  if (rule.storageTrial) return [storageTrial(rule)];
  if (rule.polyForm && (rule.gizmo || rule.minion || rule.profiles || rule.inputs?.length)) throw Error("PolyForm owns the form controls");
  const gizmo = rule.polyForm?.gizmo ?? rule.gizmo;
  if (!rule.effects.length && !rule.programs?.length && !rule.grants.length && !rule.profiles && !gizmo && !rule.editor) throw Error("Empty adjustment");
  const specials = new Map<string, NonNullable<Feature["special"]>>();
  const features = [...rule.grants, ...(rule.profiles ?? []).flatMap(p => p.grants ?? [])];
  for (const feature of features) {
    if (feature.kind !== "grant" || !feature.special) continue;
    const previous = specials.get(feature.id);
    if (previous && !isDeepStrictEqual(previous, feature.special)) {
      throw Error("Conflicting special: " + feature.id);
    }
    specials.set(feature.id, feature.special);
  }
  const ctx = new Context(rule.inputs ?? [], rule.id, undefined, rule.minion, gizmo);
  if (rule.editor && "labels" in rule.editor) {
    ctx.editor = rule.editor;
    const state = savedState(rule.editor.labels.length);
    ctx.guards.push(...state.layout.verify);
  }
  const attached = attachedActor(ctx, reserved);
  if (rule.editor) attached.push(["child", { entity: ownerEntity(rule.editor.prefix)[1].id }]);
  if (gizmo) {
    attached.push(["child", { entity: identifier(gizmo.entity) },
      ...gizmo.contents.map(ref => ["bootstrap", { thing: identifier(ref.id) }] as const)]);
  }
  const grants: ThingPart[] = [];
  const children: Thing[] = [];
  // Parent bindings can change the generated script for the same activation ID.
  function define(thing: Thing) {
    const id = thing[1].id;
    const previous = shared.get(id.toLowerCase());
    if (previous) {
      if (!isDeepStrictEqual(previous, thing)) throw Error("Conflicting definition: " + id);
      return;
    }
    shared.set(id.toLowerCase(), thing);
    children.push(thing);
  }
  if (rule.exclusive && !rule.profiles) throw Error("Exclusive adjustments require profiles");
  catalog(rule, ctx, grants, children, reserved);
  for (const [id, { name, description, label }] of specials) {
    const scripts: ThingPart[] = [];
    if (label !== undefined) {
      // A passive special is already gated by its bootstrap requirement.
      const passive = new Context([], id);
      passive.guards.length = 0;
      passive.action({ kind: "title", label });
      scripts.push(...compilePrograms(passive.programs()));
    }
    define(["thing", { id, compset: "RaceSpec", name, description },
      ["tag", { group: "Helper", tag: "ShowSpec" }], ["tag", { group: "SpecType", tag: "Attack" }],
      ["tag", { group: "Universal", tag: "Universal" }], ...scripts]);
  }
  rule.effects.forEach(action => ctx.action(action));
  if (rule.placement === "spell" || rule.placement === "conferred") {
    ctx.tags.push(["tag", { group: "Helper", tag: rule.placement === "spell" ? "AdjSpell" : "AdjConfer" }]);
  }
  const category = rule.category ?? (rule.placement === "spell" ? "Spell" : undefined);
  if (category) ctx.tags.push(["tag", { group: "OthAdjCat", tag: identifier(category) }]);
  for (const grant of rule.grants) {
    if (grant.kind === "activation" && grant.instances) grants.push(...instances(grant.id, grant.instances));
    else grants.push(bootstrap(grant.id, "", grant.kind === "grant" ? grant.properties : undefined));
    if (grant.kind === "activation" || grant.kind === "ability") define(ctx.ability(grant));
    if (grant.kind === "resource") {
      if (grant.daily <= 0) throw Error("Expected positive daily uses");
      define(["thing", { id: grant.id, name: grant.name, compset: "Tracker",
        ...(grant.help ? { description: grant.help } : {}) },
        ["fieldval", { field: "trkMax", value: integer(grant.daily) }],
        ["tag", { group: "Usage", tag: "Day" }], ["tag", { group: "User", tag: "Tracker" }],
        ...requirements(grant.prerequisites)]);
    }
  }
  const programs = ctx.programs();
  if (rule.editor && "labels" in rule.editor)
    programs.push(scheduled("First",50,[e.allowEdits,savedState(rule.editor.labels.length).layout.init]));
  nativeForm(rule,ctx,programs);
  programs.push(...guarded(rule.programs ?? [],ctx.guards));
  const scripts = compilePrograms(programs);
  return [["thing", {
    id: rule.id, name: rule.source.name, compset: "InPlay", description: rule.help ?? rule.source.name,
    ...(rule.profiles || rule.minion ? { uniqueness: "useronce" } : {}),
  }, ...ctx.fields, ...ctx.tags, ...grants, ...scripts, ...requirements(rule.prerequisites), ...attached], ...children];
}
