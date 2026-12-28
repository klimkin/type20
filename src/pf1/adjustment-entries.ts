import { checkSource } from "./components";
import { proficiencyWeapons } from "./combat-terms";
import { checkCounter } from "../compiler/counter";
import { signedField } from "./modifiers";
import { inputsOf, conditionReads, schedule, TimingError } from "./dependencies";
import { Analysis, analyzeAdjustment } from "./analysis";
import { base, OrderingError, resolve, type Slot } from "./resolution";
import { definitionCriteria } from "./definition-filter";
import { adjustmentCategory, adjustmentTag } from "./placement";
import { grantStages, scriptStep, timing } from "./timing";
import { benefitTags, checkAdjustmentGrants } from "./grants";
import { requireNative, identifier, signedInteger } from "./validation";
import { abilityValue,nativeField,note,modify } from "./macros";
import type { DefinitionChoice } from "../compiler/references";
import { checkHandle, inspect, type PickRef, type ThingRef, type Control, type Action, type Amount, type Label, type Predicate, type Stat } from "../adjustment/nodes";
import type {
  Adjustment, Collection, AdjustmentFeature, Filter,
  Gizmo, Minion, Prerequisite, Step,
} from "../adjustment";
import { reserve, reserveShared, type Bootstrap, type Thing, type ThingPart } from "../compiler/document";
import { checkObject, checkShape, ruleLabel, thingId, validateIdentity, withRuleContext } from "../compiler/identity";
import { ownerEntity } from "./owner-form";
import { instances } from "./instances";
import { checkGrantList } from "../compiler/records";
import { savedState } from "../compiler/saved-state";
import { pickType, checkCollection, checkFilter } from "../compiler/queries";
import * as x from "./expressions";
import * as e from "../compiler/effects";
import { polyFormSetup,type sharedTagTransfer } from "./native-setup";
import { same } from "../compiler/collections";
import { collectMenuReads, compilePrograms, guarded, scheduled, prerequisite, type Program } from "../compiler/program";
import { isDeepStrictEqual } from "node:util";

export const textSlots = ["pSource", "pDuration"] as const;

function tagName(filter: Filter) {
  return identifier(filter.group) + "." + identifier(filter.tag);
}

function query(from: Collection) {
  return (from.filters ?? []).map(filter => (filter.exclude ? "!" : "") + tagName(filter)).join(" & ");
}

export function pickCriteria(from: Collection) {
  checkCollection(from);
  return ["component." + identifier(from.component), query(from)].filter(Boolean).join(" & ");
}

function definitionFilter(input: DefinitionChoice) {
  return x.matchAll(x.tagged("component",identifier(input.component)),...definitionCriteria(input));
}

type Analyzed = ReturnType<typeof analyzeAdjustment>["rule"];
type Grant = Analyzed["grants"][number];

export class Context {
  readonly fields: ThingPart[] = [];
  readonly tags: ThingPart[] = [];
  readonly guards: e.Effect[];
  readonly menuSetup: e.Effect[] = [];
  readonly actorSetup: Program[] = [];
  readonly bindings = new Map<Control, { field: string; owner: x.Target }>();
  scripts = new Map<Slot, e.Effects[]>();
  member: PickRef | undefined;
  bootstrap: ThingRef | undefined;
  host?: { ref: PickRef; target: x.Target };
  sourceLevel?: x.Numeric;
  private sequences = 0;
  private numbers = 0;
  private conditions = 0;
  private parameterized = false;
  editor?: NonNullable<Adjustment["editor"]>;

  constructor(inputs: readonly Control[], readonly id: string, parent?: Context, readonly minion?: Minion,
    readonly gizmo?: Gizmo, readonly analysis = new Analysis(id)) {
    if (parent) {
      this.guards = [e.stopIf(x.absent(x.numberField("pIsOn",x.root)))];
      for (const [input,{ field }] of parent.bindings) {
        this.bindings.set(input,{ field,owner: x.root });
        if (input.kind === "choice" || input.kind === "definitionChoice") this.guards.push(this.menuGuard(field,x.root));
      }
      return;
    }
    this.guards = [e.stopIf(x.absent(x.numberField("pIsOn")))];
    let menus = 0;
    let texts = 0;
    let hasCounter = false;
    for (const input of inputs) {
      checkObject(input, "Adjustment input");
      if (this.bindings.has(input)) throw Error("Duplicate input");
      if (input.kind === "text") {
        checkShape(input, { kind: "string", initial: "string" }, "Text input");
        const field = textSlots[texts++];
        if (!field) throw Error("Only two text inputs fit on an adjustment");
        this.fields.push(["fieldval", { field, value: input.initial }]);
        this.bindings.set(input,{ field,owner: x.self });
      } else if (input.kind === "choice" || input.kind === "definitionChoice") {
        if (input.kind === "choice") checkCollection(input.from);
        checkHandle(input);
        if (input.kind === "definitionChoice" && input.component !== input.recordType)
          checkSource(input.recordType, input.component);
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
          const value = pickCriteria(input.from);
          this.fields.push(["fieldval", { field: "pCandExpr" + suffix, value }],
            ["fieldval", { field: "pUsePicks" + suffix, value: 1 }]);
          this.tags.push(["tag", { group, tag: id, name: input.from.type }]);
        } else {
          if (!input.from.menu) throw Error("Collection has no selection menu");
          // The native skill and class ability menus otherwise select a
          // definition, which cannot receive changes on this character.
          if (input.from.menu === "Skill" || input.from.menu === "ClassAbil")
            this.fields.push(["fieldval", { field: "pUsePicks" + suffix, value: 1 }]);
          this.tags.push(["tag", { group, tag: identifier(input.from.menu) }]);
        }
        this.guards.push(this.menuGuard(field));
        this.bindings.set(input,{ field,owner: x.self });
      } else {
        if (hasCounter) throw Error("Only one adjustment counter is available");
        hasCounter = true;
        checkCounter(input);
        for (const [field, value] of Object.entries({
          pMinimum: input.min, pMaximum: input.max, pAdjust: input.initial,
        })) this.fields.push(["fieldval", { field, value }]);
        this.bindings.set(input,{ field: "pAdjust",owner: x.self });
      }
    }
    if (!hasCounter) this.tags.push(["tag", { group: "Helper", tag: "NoIncr" }]);
  }

  // Each instance owns its activation state and can still read the parent's controls.
  ability(grant: Extract<Grant, { kind: "activation" | "ability" }>, requiresProfile: boolean): () => Thing {
    if (!grant.effects.length) throw Error("Empty " + grant.kind);
    const child = new Context([], grant.id, this, this.minion, undefined, this.analysis);
    if (requiresProfile) child.guards.push(selectionGuard("pChosen", x.root));
    child.tags.push(["tag", { group: "Helper", tag: "ShowSpec" }]);
    if (grant.kind === "activation") {
      child.guards.unshift(e.stopIf(x.absent(x.numberField("abilActive"))));
      child.parameterized = !!grant.instances;
      if (!grant.instances) child.fields.push(["fieldval", { field: "actName", value: grant.name }]);
      child.tags.push(["tag", { group: "Helper", tag: "SpecUp" }], ["tag", { group: "User", tag: "Activation" }]);
    }
    if (grant.kind === "activation" && grant.amount) {
      const n = checkCounter(inspect(grant.amount));
      if (child.bindings.has(n)) throw Error("Counter already owned by parent");
      child.fields.push(["fieldval", { field: "actUserMin", value: n.min }],
        ["fieldval", { field: "actUserMax", value: n.max }],
        ["fieldval", { field: "actUser", value: n.initial }]);
      child.tags.push(["tag", { group: "Helper", tag: "UserAdjust" }]);
      child.bindings.set(n,{ field: "actUser",owner: x.self });
    }
    grant.effects.forEach(action => child.action(action));
    const programs = child.programs();
    return () => ["thing", { id: grant.id, name: grant.name, compset: "Ability",
      ...(grant.help ? { description: grant.help } : {}) },
      ...child.fields, ...child.tags, ...compilePrograms(programs), ...requirements(grant.requirements)];
  }

  actor(minion?: Minion) {
    if (!minion) return x.hero;
    if (minion !== this.minion) throw Error("Undeclared minion");
    return x.minion(identifier(minion.id));
  }

  inputOwner: "adjustment" | "feat" = "adjustment";
  binding(input: Control) {
    const binding = this.bindings.get(input);
    if (!binding) throw Error("Undeclared " + this.inputOwner + " input");
    return binding;
  }

  // Effects, daily counts and activations are lowered separately. Decide
  // which declared slots gate the whole rule only after all are bound.
  menuGuard(field: string, owner = x.self) {
    const guard = selectionGuard(field, owner);
    return e.effect(s => this.analysis.requiredMenus.has(field) ? e.renderEffects([guard], s) : "");
  }

  chosen(input: Control) {
    const { field,owner } = this.binding(input);
    this.analysis.requiredMenus.add(field);
    return x.selection(field,owner).chosen;
  }

  pick(ref: PickRef): x.Target {
    if (ref.kind === "member") {
      if (ref !== this.member) throw Error("Collection member outside its loop");
      return x.each;
    }
    if (ref.kind === "host") {
      if (ref !== this.host?.ref) throw Error("Item reference outside its property");
      return this.host.target;
    }
    return ref.kind === "fixed" ? x.child(ref.id) : this.chosen(ref);
  }

  reference(ref: ThingRef | PickRef): x.Target {
    if (ref.kind !== "definition") checkHandle(ref);
    switch (ref.kind) {
      case "definition": return x.definition(ref.id);
      case "definitionChoice": return this.chosen(ref);
      case "bootstrap":
        if (ref !== this.bootstrap) throw Error("Bootstrap outside its loop");
        return x.eachThing;
      default: return this.pick(ref);
    }
  }

  stat(stat: Stat) {
    return nativeField(stat.target,stat.field) ?? x.numberField(identifier(stat.field),this.pick(stat.target));
  }

  number(value: Amount,argument = false): x.Numeric {
    if (typeof value === "number") return signedInteger(value);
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
      case "classScaling":
        if (this.sourceLevel === undefined) throw Error("Scaling outside a class ability");
        return materialize(x.parens(x.sum(x.floor(x.divide(x.parens(this.sourceLevel), value.everyLevels)), value.base)));
      case "sourceLevel":
        if (this.sourceLevel === undefined) throw Error("Source class level outside a class ability");
        return materialize(x.parens(this.sourceLevel));
      case "counter": {
        const { field,owner } = this.binding(value);
        return x.numberField(field,owner);
      }
      case "bonusOf": return this.stat(value.stat);
      case "totalOf": {
        const target = value.stat.target;
        const save = target.kind === "fixed" && target.type === "save";
        return x.numberField(save ? "svTotal" : "skTotal",this.pick(target));
      }
      case "stat": return value.step === "attributeBonus" && value.target.kind === "fixed"
        ? x.macroValue("attrvalue", identifier(value.target.id)) : this.stat(value);
      case "tagMax": return x.tagMaximum(this.reference(value.target),identifier(value.group));
      case "definitionValue": return x.numberField(identifier(value.field),this.reference(value.target));
      case "heroField": return x.heroValue(identifier(value.id));
      case "macro": return x.macroValue(value.name,value.id === undefined ? undefined : thingId(value.id));
      case "indexed": return x.tableNumber(this.pick(value.stat.target),identifier(value.stat.field),this.number(value.index));
      case "quotient":
        if (value.divisor <= 0) throw Error("Expected positive divisor");
        return materialize(x.floor(x.divide(operand(value.value),signedInteger(value.divisor))));
      case "minimum":
      case "maximum": {
        const other = value.left === 1 ? value.right : value.right === 1 ? value.left : undefined;
        if (value.kind === "maximum" && typeof other === "object" && other.kind === "macro" && other.name === "attrmod" && other.id)
          return x.macroValue("attrbonus1", identifier(other.id));
        return materialize(x.limit(value.kind,operand(value.left),operand(value.right)));
      }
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
      case "attackSeries": {
        const id = ++this.sequences,index = x.local("ix"+id),term = x.local("term"+id);
        const first = this.number(value.first),count = this.number(value.count);
        return e.calculated<string>("seq"+id,"string",dest => [
          e.declare(index),e.set(index,0),e.set(dest,""),e.declare(term),e.set(term,first),
          e.repeatWhile(x.lt(index,count),[
            e.when(x.gt(index,0),[e.append(dest,"/")]),e.append(dest,x.signed(term)),
            e.increase(term,signedInteger(value.increment)),e.increase(index,1),
          ]),
        ]);
      }
    }
  }

  condition(test: Predicate): x.Test {
    switch (test.kind) {
      case "compare": return ({ equal: x.eq,above: x.gt,below: x.lt,atLeast: x.atLeast })[test.op](this.number(test.left),this.number(test.right));
      case "matches": {
        const { target, filter } = test;
        checkFilter(pickType(target), filter);
        return (filter.exclude ? x.absent : x.present)(
          x.tagValue(this.pick(target),identifier(filter.group),identifier(filter.tag)));
      }
      case "hasBootstrap": return x.present(x.bootstrapped(this.reference(test.target),test.id));
      case "definitionIs": return same(x.recordId(this.reference(test.target)),thingId(test.id));
      case "exists": return x.present(x.childLives(this.actor(test.minion),test.id));
      case "all":
      case "any": {
        if (!test.terms.length) throw Error("Empty predicate");
        // Stop on the first success for any, or the first failure for
        // all. One branch per term leaves room for the outer guard.
        const all = test.kind === "all";
        const terms = test.terms.map(term => this.condition(term));
        if (terms.length === 1) return terms[0]!;
        const decided = e.calculated<number>("match" + ++this.conditions, "number", dest => [
          e.cases(terms.map(term => [all ? term.inverse() : term, [e.set(dest, 1)]]), [e.set(dest, 0)]),
        ]);
        return all ? x.absent(decided) : x.present(decided);
      }
    }
  }

  emit(step: Step | Slot,...body: e.Effect[]) {
    const key = typeof step === "string" ? timing[scriptStep(step)] : step;
    const lines = this.scripts.get(key) ?? [];
    lines.push(body);
    this.scripts.set(key,lines);
  }

  block(block: Extract<Action, { effects: readonly Action[] }>, wrap: (body: e.Effects) => e.Effect) {
    const actions = block.effects;
    if (!actions.length) throw Error("Empty effect block");
    const outer = this.scripts;
    this.scripts = new Map();
    for (const action of actions) this.action(action);
    const inner = this.scripts;
    this.scripts = outer;
    for (const [step,blocks] of inner) this.emit(step,wrap(blocks.flat()));
  }

  action(action: Action): void {
    const emit = (...body: e.Effect[]) => {
      const slot = this.analysis.effects.get(action)?.slot;
      this.emit(slot ?? schedule(base(action, this.minion ? "actorSummary" : "checks"), inputsOf(action).ready, this.id), ...body);
    };
    switch (action.kind) {
      case "ordered":
        for (const step of action.effects) this.action(step);
        return;
      case "call": return emit(e.call(identifier(action.procedure.id)));
      case "proficiency": return emit(e.forEachThing(proficiencyWeapons(action.weapons),[e.collectTags(x.eachThing,"WepProf")]),e.giveTags(x.hero,"WepProf"));
      case "appendDescription": {
        // ItemPower tooltips ignore DescAppend. The carrier displays it
        // under Additional Info, once even for a power passed to other weapons.
        const target = action.target ? this.pick(action.target) : this.host?.target ?? x.self;
        return emit(e.append(x.textField("DescAppend",target),x.format("{br}",this.label(action.label))));
      }
      case "eachBootstrap": {
        if (this.bootstrap) throw Error("Nested bootstrap loops are unsupported");
        const target = action.target;
        this.bootstrap = action.item;
        const filter = action.component === undefined ? undefined : x.tagged("component",identifier(action.component));
        this.block(action, body => target.kind === "definitionChoice"
          ? e.forEachBootstrap(this.reference(target),body,filter)
          : e.forEachThing(identifier(target.component),[e.forEachBootstrap(x.eachThing,body,filter)],x.tagged("thingid",thingId(target.id))));
        this.bootstrap = undefined;
        return;
      }
      case "title": return emit(e.set(x.textField("livename"),this.label(action.label)));
      case "annotate": return emit(e.append(x.textField("livename",this.pick(action.target)),this.label(action.label)));
      case "situational":
      case "damageNote": return emit(note(action.kind === "situational" ? "situational" : "extradamage",
        this.pick(action.target),this.label(action.label),x.textField("name")));
      case "when": {
        const condition = this.condition(action.test);
        return this.block(action, body => e.when(condition,body));
      }
      case "each": {
        if (this.host?.target === x.each)
          throw Error("Cannot use forEach inside a passed-on weapon effect. Both need the same loop variable.");
        if (this.member) throw Error("Nested collection loops are unsupported");
        const from = action.item.from;
        if (from.gizmo && (from.minion || from.gizmo !== this.gizmo)) throw Error("Undeclared gizmo");
        this.actor(from.minion);
        this.member = action.item;
        this.block(action, body => e.forEachPick(from,body));
        this.member = undefined;
        return;
      }
      case "mark":
      case "unmark": {
        const p = this.pick(action.target),group = identifier(action.group);
        return emit(action.kind === "mark"
          ? e.assignTag(p,group,identifier(action.tag)) : e.removeTag(p,group,action.tag === "?" ? undefined : identifier(action.tag)));
      }
      case "heroValue": return emit(e.set(x.heroValue(identifier(action.id)),this.number(action.amount)));
      case "abilityValue": return emit(e.increase(abilityValue(thingId(action.id)),this.number(action.amount)));
      case "bonus": {
        const field = identifier(action.field), target = this.pick(action.target), amount = this.number(action.amount);
        // #applybonus keeps only the highest value written to the pick.
        const apply = action.bonusType === "circumstance"
          ? e.increase(x.numberField(field,target),amount)
          : modify(action.penalty ? "penalty" : "bonus",field,target,amount,true);
        if (typeof action.amount === "number") return emit(apply);
        const signed = signedField(action.bonusType);
        if (!signed)
          return emit(e.when(x.gt(amount,0),[apply]));
        const penalty = modify("penalty",signed.penalty,target,amount,true);
        return emit(e.cases([[x.gt(amount,0),[apply]],[x.lt(amount,0),[penalty]]]));
      }
      default: {
        const dest = this.stat(action.stat),v = this.number(action.amount);
        const op = { add: () => e.increase(dest,v),set: () => e.set(dest,v),multiply: () => e.set(dest,x.multiply(dest,v)),
          floorAt: () => e.set(dest,x.limit("maximum",dest,v)),capAt: () => e.set(dest,x.limit("minimum",dest,v)) };
        emit(op[action.kind]());
      }
    }
  }

  programs() {
    return [
      ...Array.from(this.scripts,([step,blocks]) => this.analysis.batches.emit(...step,blocks,this.guards)).flat(),
      ...(this.menuSetup.length ? [scheduled("PreLevel",11000,this.menuSetup)] : []),
      ...this.actorSetup,
    ];
  }
}

function selectionGuard(field: string,owner = x.self) {
  return e.stopIf(x.absent(x.selection(field,owner).selected));
}

function bootstrap(grant: Grant, requirement = "fieldval:pIsOn <> 0"): Bootstrap {
  const properties = grant.kind === "grant" ? grant.properties ?? {} : {};
  // Native weapons can run as early as First/495.
  const stage = grant.kind === "grant" && grant.recordType === "weapon" ? grantStages.activated : grantStages.conditional;
  const tags = Object.entries(properties).map(([group, tag]) => ["autotag", { group, tag }] as const);
  if (grant.kind === "grant" && !grant.special) {
    for (const benefit of benefitTags("adjustment", grant.recordType)) tags.push(["autotag", benefit]);
  }
  return ["bootstrap", { thing: thingId(grant.id) }, ["containerreq", stage, requirement], ...tags];
}

function catalog(rule: Analyzed, ctx: Context, grants: ThingPart[], children: Thing[], reserved: Set<string>) {
  if (!rule.profiles) return;
  if (!rule.profiles.length) throw Error("Empty profile catalog");
  if (inspect(rule.inputs)?.some(input => input.kind === "choice" || input.kind === "definitionChoice")) throw Error("Profiles own the selection menu");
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

  const shared = new Map<string, { feature: AdjustmentFeature; ids: string[] }>();
  const scripts = new Map<Slot, Map<string, { body: e.Effects; ids: string[] }>[]>();
  const outer = ctx.scripts;
  for (const profile of rule.profiles) {
    const id = identifier(profile.id);
    if (!profile.effects?.length && !profile.grants?.length) throw Error("Empty profile: " + profile.name);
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
      const key = JSON.stringify([feature.id, feature.recordType, Object.entries(feature.properties ?? {}).sort(([a],[b]) => a.localeCompare(b))]);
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
    grants.push(bootstrap(feature, "hero#" + selector(ids)));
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
    races.push(["bootstrap", { thing: thingId(race) }]);
  } else {
    const input = inspect(race?.input);
    if (input?.kind !== "definitionChoice" || input.recordType !== "race") throw Error("Expected race choices");
    const { directSpeeds } = race;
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
        const tag = "tR" + Bun.SHA256.hash(id + ":" + thingId(raceId), "hex").slice(0, 8);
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
        clear.push(e.when(x.absent(x.bootstrapped(chosen,thingId(speed))),[e.removeTag(x.childFound(actor,speed),"Value")]));
      }
      ctx.actorSetup.push(scheduled("First",3,clear));
    }
  }
  return [["minion", { id }, ["tag", { group: "Hero", tag: "FixedRace" }], ...races]];
}

type Bundle = { things: Map<string,Thing>; transfer?: ReturnType<typeof sharedTagTransfer> };

function nativeForm(rule: Analyzed, ctx: Context, scripts: Program[],transfer: Bundle["transfer"]) {
  const form = rule.polyForm;
  if (!form) return;
  requireNative(form.source, "adjustment");
  if (form.source.id.toLowerCase() === rule.id.toLowerCase()) throw Error("PolyForm cannot inherit itself");
  ctx.fields.push(["fieldval", { field: "pDuration", value: form.duration }]);
  ctx.tags.push(["tag", { group: "Helper", tag: "AdjPolymor" }]);
  scripts.push(...polyFormSetup(form,transfer));
}

export function checkPrerequisite(spec: Prerequisite): Program {
  checkShape(spec, { message: "string", test: "value" }, "Prerequisite");
  const { message, test } = spec;
  conditionReads(inspect(test));
  return prerequisite(message,new Context([],"").condition(inspect(test)));
}

function requirements(checks: readonly Prerequisite[] = []): ThingPart[] {
  return compilePrograms(checks.map(checkPrerequisite));
}

export function adjustmentEntries(input: Adjustment, reserved: Set<string>, shared: Bundle,
  report?: (analysis: Analysis) => void): Thing[] {
  return withRuleContext(ruleLabel(input.id, input.source.name), () => buildAdjustment(input, reserved, shared, report));
}

function buildAdjustment(input: Adjustment, reserved: Set<string>, {things:shared,transfer}: Bundle,
  report?: (analysis: Analysis) => void): Thing[] {
  validateIdentity(input);
  checkAdjustmentGrants(input);
  if (input.editor && (input.gizmo || input.polyForm)) throw Error("Conflicting adjustment editors");
  const { rule: source, analysis } = analyzeAdjustment(input);
  if (report && analysis.conflicts.size) {
    report(analysis);
    return [];
  }
  let order: ReturnType<typeof resolve>;
  try {
    order = resolve(analysis, source.minion ? "actorSummary" : "checks");
  } catch (error) {
    if (!report) throw error;
    if (error instanceof TimingError) analysis.details.push(error.message, error.detail);
    else if (error instanceof OrderingError) analysis.conflicts.add(error.message);
    else throw error;
    report(analysis);
    return [];
  }
  const rule: Analyzed = {
    ...source, effects: order(source.effects),
    ...(source.profiles && { profiles: source.profiles.map(p => ({ ...p, effects: order(p.effects ?? []) })) }),
    grants: source.grants.map(g => "effects" in g ? { ...g, effects: order(g.effects) } : g),
  };
  if (rule.polyForm && (rule.gizmo || rule.minion || rule.profiles || rule.inputs?.length)) throw Error("PolyForm owns the form controls");
  const gizmo = rule.polyForm?.gizmo ?? rule.gizmo;
  if (!rule.effects.length && !rule.setup?.length && !rule.programs?.length && !rule.grants.length && !rule.profiles && !gizmo && !rule.editor) throw Error("Empty adjustment");
  const specials = new Map<string, NonNullable<AdjustmentFeature["special"]>>();
  const features = [...rule.grants, ...(rule.profiles ?? []).flatMap(p => p.grants ?? [])];
  for (const feature of features) {
    if (feature.kind !== "grant" || !feature.special) continue;
    const previous = specials.get(feature.id);
    if (previous && !isDeepStrictEqual(previous, feature.special)) {
      throw Error("Conflicting special: " + feature.id);
    }
    specials.set(feature.id, feature.special);
  }
  const attachments = rule.grants.flatMap(grant => grant.kind === "activation" && grant.instances
    ? instances(grant.id, grant.instances) : [bootstrap(grant)]);
  const always = checkGrantList(attachments);
  for (const profile of rule.profiles ?? []) {
    // An explicit claw count can require several identical weapon picks.
    const distinct = (profile.grants ?? []).filter(g => !(g.recordType === "weapon" && g.properties?.wMain));
    withRuleContext("Profile " + profile.name, () => checkGrantList(distinct.map(g => bootstrap(g)), always));
  }
  const ctx = new Context(inspect(rule.inputs ?? []), rule.id, undefined, rule.minion, gizmo, analysis);
  if (ctx.bindings.size && rule.programs) collectMenuReads(rule.programs, analysis.requiredMenus);
  if (rule.initiallyEnabled !== undefined) ctx.fields.push(["fieldval",{ field: "pIsOn",value: Number(rule.initiallyEnabled) }]);
  if (rule.editor && "labels" in rule.editor) {
    ctx.editor = rule.editor;
    const state = savedState(rule.editor.labels.length);
    ctx.guards.push(...state.layout.verify);
  }
  const attached = attachedActor(ctx, reserved);
  if (rule.editor) attached.push(["child", { entity: ownerEntity(rule.editor.prefix)[1].id }]);
  if (gizmo) {
    attached.push(["child", { entity: identifier(gizmo.entity) },
      ...gizmo.contents.map(ref => {
        if (ref?.kind !== "definition" || !ref.recordType || !ref.component)
          throw Error("Expected a native record for gizmo " + gizmo.entity);
        return ["bootstrap", { thing: thingId(ref.id) }] as const;
      })]);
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
  if (rule.profiles) {
    reserve(reserved, "Custom tag", rule.id);
    for (const profile of rule.profiles) reserve(reserved, "Custom tag", profile.id);
  }
  if (rule.exclusive) reserveShared(reserved, "Custom tag", rule.exclusive);
  catalog(rule, ctx, grants, children, reserved);
  // Classic requires a named tag before a bootstrap can assign it.
  // A grant can belong to one profile or be shared by several of them.
  const markers = new Set(features.flatMap(feature =>
    feature.kind === "grant" && feature.properties?.Custom ? [feature.properties.Custom] : []));
  for (const tag of markers) {
    reserveShared(reserved, "Custom tag", tag);
    if (tag !== rule.exclusive) ctx.tags.push(["tag", { group: "Custom", tag, name: tag }]);
  }
  for (const [id, { name, description, label }] of specials) {
    const scripts: ThingPart[] = [];
    if (label !== undefined) {
      // A passive special is already gated by its bootstrap requirement.
      const passive = new Context([], id);
      passive.guards.length = 0;
      passive.action({ kind: "title", label: inspect(label) });
      scripts.push(...compilePrograms(passive.programs()));
    }
    define(["thing", { id, compset: "RaceSpec", name, description },
      ["tag", { group: "Helper", tag: "ShowSpec" }], ["tag", { group: "SpecType", tag: "Attack" }],
      ["tag", { group: "Universal", tag: "Universal" }], ...scripts]);
  }
  rule.effects.forEach(action => ctx.action(action));
  if (rule.placement !== undefined && rule.placement !== "other") {
    ctx.tags.push(["tag", { group: "Helper", tag: adjustmentTag(rule.placement) }]);
  }
  const category = adjustmentCategory(rule);
  if (category) ctx.tags.push(["tag", { group: "OthAdjCat", tag: identifier(category) }]);
  const programs = ctx.programs();
  const abilities = rule.grants.map(grant =>
    grant.kind === "activation" || grant.kind === "ability" ? ctx.ability(grant, !!rule.profiles) : undefined);
  analysis.finishBatches();
  grants.push(...attachments);
  for (const [index, grant] of rule.grants.entries()) {
    const ability = abilities[index];
    if (ability) define(ability());
    if (grant.kind === "resource") {
      if (grant.daily <= 0) throw Error("Expected positive daily uses, received " + grant.daily);
      define(["thing", { id: grant.id, name: grant.name, compset: "Tracker",
        ...(grant.help ? { description: grant.help } : {}) },
        ["fieldval", { field: "trkMax", value: signedInteger(grant.daily, "daily uses") }],
        ["tag", { group: "Usage", tag: "Day" }], ["tag", { group: "User", tag: "Tracker" }],
        ...requirements(grant.requirements)]);
    }
  }
  if (rule.editor && "labels" in rule.editor)
    programs.push(scheduled("First",50,[e.allowEdits,savedState(rule.editor.labels.length).layout.init]));
  nativeForm(rule,ctx,programs,transfer);
  programs.push(...(rule.setup ?? []),...guarded(rule.programs ?? [],ctx.guards));
  const scripts = compilePrograms(programs);
  report?.(analysis);
  return [["thing", {
    id: rule.id, name: rule.source.name, compset: "InPlay", description: rule.help ?? rule.source.name,
    ...(rule.profiles || rule.minion ? { uniqueness: "useronce" } : {}),
  }, ...ctx.fields, ...ctx.tags, ...grants, ...scripts, ...requirements(rule.requirements), ...attached], ...children];
}
