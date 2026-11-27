// ============================================================================
// Surveyku — Logic as TEXT (pure, no React).
//
// Lets the author write/read rules as plain text, one rule per line:
//
//     Q2 = C1 => Hide Q4, Hide Q5, Hide Q6, Hide Q7
//     Q2 = C2 => Hide Q3
//     Q1 = C1 AND Q3 >= 4 => Jump Q8
//     Q5 answered => End
//
// Codes are POSITIONAL (what the author sees in the builder):
//     Q<n>  the n-th question          C<n>  the n-th choice of that question
//     E<n>  the n-th ending
//
// The canonical storage is UNCHANGED (per-question `logic[]`, see logicModel.ts);
// this module only converts text <-> LogicRule and funnels every write through
// logicModel.setRule, so the host/forward-ref invariants still hold.
//
// Actions:   Hide|Skip Qn   (→ `skip`)     Jump Qn|En   (→ `jumpTo`)
//            Show Qn        (→ `show`)      Require Qn   (→ `require`)
//            End [En]       (→ `endSurvey`)
//   `Show Qn` = Qn is HIDDEN until the condition is true, then appears in its normal
//   place (right under the question that triggers it when they are adjacent).
// Conditions (operator → schema operator):
//     =  !=  >  >=  <  <=          equals / notEquals / greaterThan / ...
//     in C1, C2                     isOneOf          contains "x" / !contains "x"
//     includes all|any|only C1, C2  excludes C1      startswith / endswith "x"
//     before / after "2026-01-31"   answered / skipped / empty / filled
//     accepted / declined / clicked
//   Several conditions are joined with AND or OR (one kind per line).
//
// ENGINE FACT that shapes the design: on a question only the FIRST matching
// NAVIGATION rule (skip / jumpTo / endSurvey) runs (evaluator.firstMatchingNavAction).
// So lines that share the SAME condition and each `Hide` something are MERGED into
// ONE skip rule (otherwise the 2nd line would silently never fire). `Show` is NOT
// navigation (like Require): several are fine; they are merged into one rule per condition.
//
// Rules the text grammar can't express (calculate actions, nested conditions,
// variable/hidden-field conditions, …) are NEVER touched: they are kept as-is.
// ============================================================================
import type { ConditionLeaf, LogicRule, Operator, Question, Survey } from "../../../lib/types";
import { validateSurvey } from "../../../lib/logic";
import {
  flattenRules,
  hostIndexForRule,
  isLeaf,
  isOperatorValidForType,
  newRuleId,
  operatorTakesValue,
  setRule,
  toFlatCondition,
  validateRuleAgainstSurvey,
  valueKind,
} from "./logicModel";

// --------------------------------------------------------------------------- //
//  Types                                                                       //
// --------------------------------------------------------------------------- //
export interface TextIssue {
  /** 1-based line number in the text the author typed. */
  line: number;
  message: string;
}

export interface ParsedRule {
  rule: LogicRule;
  line: number;
  /** Canonical text of this rule (used to keep ids stable across re-applies). */
  key: string;
}

export interface ParseResult {
  rules: ParsedRule[];
  errors: TextIssue[];
  warnings: TextIssue[];
}

export interface ApplyResult {
  ok: boolean;
  survey: Survey;
  errors: TextIssue[];
  warnings: TextIssue[];
  /** How many rules the text now defines. */
  ruleCount: number;
}

// --------------------------------------------------------------------------- //
//  Small helpers                                                               //
// --------------------------------------------------------------------------- //
function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.default === "string") return o.default;
    for (const x of Object.values(o)) if (typeof x === "string") return x;
  }
  return "";
}

/** The choices of a choice-type question, in display order (id + label). */
export function choicesOf(q: Question): { id: string; label: string }[] {
  const cfg = (q.config ?? {}) as Record<string, unknown>;
  const arr = Array.isArray(cfg.choices) ? cfg.choices : Array.isArray(cfg.options) ? cfg.options : [];
  return (arr as Record<string, unknown>[])
    .filter((c) => c && typeof c.id === "string")
    .map((c) => ({ id: c.id as string, label: textOf(c.label) }));
}

function quote(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

// operator <-> text. Order of OP_PARSE matters (longest / most specific first).
const OP_TEXT: Partial<Record<Operator, string>> = {
  equals: "=",
  notEquals: "!=",
  greaterThan: ">",
  greaterThanOrEqual: ">=",
  lessThan: "<",
  lessThanOrEqual: "<=",
  contains: "contains",
  doesNotContain: "!contains",
  startsWith: "startswith",
  endsWith: "endswith",
  before: "before",
  after: "after",
  isOneOf: "in",
  includesAll: "includes all",
  includesAny: "includes any",
  includesOnly: "includes only",
  doesNotInclude: "excludes",
  isAccepted: "accepted",
  isNotAccepted: "declined",
  isClicked: "clicked",
  isSubmitted: "answered",
  isSkipped: "skipped",
  isEmpty: "empty",
  isNotEmpty: "filled",
};

const OP_PARSE: [string, Operator][] = [
  ["includes all", "includesAll"],
  ["includes any", "includesAny"],
  ["includes only", "includesOnly"],
  [">=", "greaterThanOrEqual"],
  ["<=", "lessThanOrEqual"],
  ["!=", "notEquals"],
  ["<>", "notEquals"],
  ["==", "equals"],
  ["!contains", "doesNotContain"],
  ["contains", "contains"],
  ["startswith", "startsWith"],
  ["endswith", "endsWith"],
  ["excludes", "doesNotInclude"],
  ["answered", "isSubmitted"],
  ["skipped", "isSkipped"],
  ["empty", "isEmpty"],
  ["filled", "isNotEmpty"],
  ["accepted", "isAccepted"],
  ["declined", "isNotAccepted"],
  ["clicked", "isClicked"],
  ["before", "before"],
  ["after", "after"],
  ["in", "isOneOf"],
  ["is", "equals"],
  ["=", "equals"],
  [">", "greaterThan"],
  ["<", "lessThan"],
];

/** Operators (as typed) a question type accepts — for error messages + the legend. */
export function operatorsTextFor(qType: Question["type"], validOps: Operator[]): string[] {
  void qType;
  return validOps.map((o) => OP_TEXT[o]).filter((x): x is string => !!x);
}

// --------------------------------------------------------------------------- //
//  Serialize: LogicRule -> text                                                //
// --------------------------------------------------------------------------- //
function leafToText(survey: Survey, leaf: ConditionLeaf): string | null {
  const qi = survey.questions.findIndex((q) => q.id === leaf.leftQuestionId);
  if (qi < 0) return null; // variable / hidden-field / missing ref → not text-representable
  const q = survey.questions[qi];
  const op = leaf.operator;
  const word = OP_TEXT[op];
  if (!word) return null;
  const code = `Q${qi + 1}`;
  if (!operatorTakesValue(op)) return `${code} ${word}`;

  const vals: unknown[] = Array.isArray(leaf.value)
    ? leaf.value
    : leaf.value === undefined || leaf.value === null
      ? []
      : [leaf.value];
  const kind = valueKind(q.type, op);

  if (kind === "singleChoice" || kind === "multiChoice") {
    if (vals.length === 0) return null;
    if (kind === "singleChoice" && op !== "isOneOf" && vals.length !== 1) return null;
    const ch = choicesOf(q);
    const codes: string[] = [];
    for (const v of vals) {
      const i = ch.findIndex((c) => c.id === v);
      if (i < 0) return null;
      codes.push(`C${i + 1}`);
    }
    return `${code} ${word} ${codes.join(", ")}`;
  }
  if (kind === "number") {
    if (vals.length === 0) return null;
    if (op !== "isOneOf" && vals.length !== 1) return null;
    const nums = vals.map((v) => Number(v));
    if (nums.some((n) => !Number.isFinite(n))) return null;
    return `${code} ${word} ${nums.join(", ")}`;
  }
  if (vals.length > 1) return null;
  return `${code} ${word} ${quote(vals.length === 0 ? "" : String(vals[0]))}`;
}

function targetCode(survey: Survey, id: string, allowEnding: boolean): string | null {
  const qi = survey.questions.findIndex((q) => q.id === id);
  if (qi >= 0) return `Q${qi + 1}`;
  if (allowEnding) {
    const ei = (survey.endings ?? []).findIndex((e) => e.id === id);
    if (ei >= 0) return `E${ei + 1}`;
  }
  return null;
}

/** Text of ONE rule, or null when the text grammar can't represent it. */
export function ruleToText(survey: Survey, rule: LogicRule): string | null {
  const cond = rule.condition;
  if (!isLeaf(cond) && !cond.conditions.every((c) => isLeaf(c))) return null; // nested
  const flat = toFlatCondition(cond);
  const parts: string[] = [];
  for (const leaf of flat.leaves) {
    const t = leafToText(survey, leaf);
    if (t === null) return null;
    parts.push(t);
  }
  const condText = parts.join(flat.connector === "or" ? " OR " : " AND ");

  const a = rule.action;
  let actionText: string | null = null;
  if (a.type === "skip") {
    const targets = Array.isArray(a.target) ? a.target : [a.target];
    const codes = targets.map((t) => targetCode(survey, t, false));
    if (codes.length === 0 || codes.some((c) => c === null)) return null;
    actionText = codes.map((c) => `Hide ${c}`).join(", ");
  } else if (a.type === "show") {
    const targets = Array.isArray(a.target) ? a.target : [a.target];
    const codes = targets.map((t) => targetCode(survey, t, false));
    if (codes.length === 0 || codes.some((c) => c === null)) return null;
    actionText = codes.map((c) => `Show ${c}`).join(", ");
  } else if (a.type === "jumpTo") {
    const c = targetCode(survey, a.target, true);
    actionText = c ? `Jump ${c}` : null;
  } else if (a.type === "require") {
    const c = targetCode(survey, a.target, false);
    actionText = c ? `Require ${c}` : null;
  } else if (a.type === "endSurvey") {
    if (a.endingId === undefined) actionText = "End";
    else {
      const c = targetCode(survey, a.endingId, true);
      actionText = c && c.startsWith("E") ? `End ${c}` : null;
    }
  }
  if (actionText === null) return null;
  return `${condText} => ${actionText}`;
}

export interface SerializeResult {
  text: string;
  /** Rules left out of the text (they stay stored and untouched). */
  hiddenCount: number;
}

/** The whole survey's logic as text (one rule per line, in survey order). */
export function serializeLogic(survey: Survey): SerializeResult {
  const lines: string[] = [];
  let hidden = 0;
  for (const fr of flattenRules(survey)) {
    const t = ruleToText(survey, fr.rule);
    if (t === null) hidden++;
    else lines.push(t);
  }
  return { text: lines.join("\n"), hiddenCount: hidden };
}

// --------------------------------------------------------------------------- //
//  Parse: text -> LogicRule[]                                                  //
// --------------------------------------------------------------------------- //
const MASK = "\u0001";

/** Replace "quoted strings" by placeholders so splitting on keywords is safe. */
function maskQuotes(line: string): { masked: string; strings: string[] } | null {
  const strings: string[] = [];
  let out = "";
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '"') {
      let j = i + 1;
      let s = "";
      let closed = false;
      while (j < line.length) {
        if (line[j] === "\\" && j + 1 < line.length) {
          s += line[j + 1];
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          closed = true;
          break;
        }
        s += line[j];
        j++;
      }
      if (!closed) return null;
      strings.push(s);
      out += `${MASK}${strings.length - 1}${MASK}`;
      i = j + 1;
    } else {
      out += ch;
      i++;
    }
  }
  return { masked: out, strings };
}

function unmask(s: string, strings: string[]): string {
  return s.replace(new RegExp(`${MASK}(\\d+)${MASK}`, "g"), (_m, n) => strings[Number(n)] ?? "");
}

function isWordOp(op: string): boolean {
  return /^[a-z]/i.test(op);
}

interface LeafOk {
  leaf: ConditionLeaf;
  qIndex: number;
}

function parseLeaf(
  survey: Survey,
  src: string,
  strings: string[],
): LeafOk | string /* error message */ {
  const m = /^Q(\d+)\s*(.*)$/i.exec(src.trim());
  if (!m) return `Kondisi harus diawali kode pertanyaan, mis. "Q2 = C1" (dapat: "${unmask(src.trim(), strings)}").`;
  const qNum = Number(m[1]);
  const total = survey.questions.length;
  if (qNum < 1 || qNum > total) return `Q${qNum} tidak ada (survei ini punya Q1–Q${total}).`;
  const qIndex = qNum - 1;
  const q = survey.questions[qIndex];
  const rest = m[2].replace(/\s+/g, " ").trim();
  if (rest === "") return `Q${qNum}: operator belum ditulis (mis. "Q${qNum} = C1" atau "Q${qNum} answered").`;

  const lower = rest.toLowerCase();
  let found: { token: string; op: Operator } | null = null;
  for (const [token, op] of OP_PARSE) {
    if (!lower.startsWith(token)) continue;
    if (isWordOp(token)) {
      const next = lower[token.length];
      if (next !== undefined && next !== " ") continue; // "in" must not match "includes…"
    }
    found = { token, op };
    break;
  }
  if (!found) return `Q${qNum}: operator "${unmask(rest.split(" ")[0], strings)}" tidak dikenal.`;

  const { op } = found;
  const valueStr = rest.slice(found.token.length).trim();
  if (!isOperatorValidForType(q.type, op)) {
    const allowed = operatorsTextFor(q.type, OPERATOR_FOR(q.type));
    return `Operator "${found.token}" tidak bisa dipakai di Q${qNum} (tipe ${q.type}). Yang bisa: ${allowed.length ? allowed.join(", ") : "(tidak ada)"}.`;
  }

  if (!operatorTakesValue(op)) {
    if (valueStr !== "") return `Operator "${found.token}" tidak memakai nilai (dapat: "${unmask(valueStr, strings)}").`;
    return { leaf: { leftQuestionId: q.id, operator: op }, qIndex };
  }
  if (valueStr === "") return `Q${qNum} ${found.token}: nilainya belum ditulis.`;

  const kind = valueKind(q.type, op);
  if (kind === "singleChoice" || kind === "multiChoice") {
    const ch = choicesOf(q);
    const toks = valueStr.split(",").map((t) => t.trim()).filter((t) => t !== "");
    const ids: string[] = [];
    for (const t of toks) {
      const cm = /^C(\d+)$/i.exec(t);
      if (!cm) return `Q${qNum}: pilihan harus berupa kode seperti C1, C2 (dapat: "${unmask(t, strings)}").`;
      const n = Number(cm[1]);
      if (n < 1 || n > ch.length) {
        return `C${n} tidak ada di Q${qNum} (pilihan yang ada: ${ch.length ? `C1–C${ch.length}` : "tidak ada"}).`;
      }
      ids.push(ch[n - 1].id);
    }
    if (ids.length === 0) return `Q${qNum}: pilihan belum ditulis.`;
    if (kind === "singleChoice" && op !== "isOneOf") {
      if (ids.length !== 1) return `Q${qNum}: "${found.token}" hanya menerima satu pilihan (pakai "in C1, C2" untuk beberapa).`;
      return { leaf: { leftQuestionId: q.id, operator: op, value: ids[0] }, qIndex };
    }
    return { leaf: { leftQuestionId: q.id, operator: op, value: ids }, qIndex };
  }
  if (kind === "number") {
    const toks = valueStr.split(",").map((t) => t.trim()).filter((t) => t !== "");
    const nums: number[] = [];
    for (const t of toks) {
      const n = Number(t);
      if (t === "" || !Number.isFinite(n)) return `Q${qNum}: "${unmask(t, strings)}" bukan angka.`;
      nums.push(n);
    }
    if (op === "isOneOf") return { leaf: { leftQuestionId: q.id, operator: op, value: nums }, qIndex };
    if (nums.length !== 1) return `Q${qNum}: "${found.token}" hanya menerima satu angka.`;
    return { leaf: { leftQuestionId: q.id, operator: op, value: nums[0] }, qIndex };
  }
  // text / date: a "quoted string" or a bare word
  const v = unmask(valueStr, strings).trim();
  return { leaf: { leftQuestionId: q.id, operator: op, value: v }, qIndex };
}

/** Valid operators for a question type (via logicModel's mirrored validity table). */
function OPERATOR_FOR(qType: Question["type"]): Operator[] {
  return (Object.keys(OP_TEXT) as Operator[]).filter((o) => isOperatorValidForType(qType, o));
}

type NavKind = "skip" | "show" | "jump" | "end" | "require";
interface PendingAction {
  kind: NavKind;
  /** question/ending id (undefined for a bare `End`). */
  target?: string;
}

function parseActions(
  survey: Survey,
  src: string,
  strings: string[],
): PendingAction[] | string {
  const items = src.split(",").map((s) => s.trim()).filter((s) => s !== "");
  if (items.length === 0) return `Aksi belum ditulis (mis. "Hide Q4", "Show Q4", "Jump Q8" atau "End").`;
  const out: PendingAction[] = [];
  let lastKind: NavKind | null = null;
  for (const raw of items) {
    const item = raw.replace(/\s+/g, " ");
    let kind: NavKind;
    let targetStr: string;
    const vm = /^(hide|skip|show|jump|goto|end|require|required)\b\s*(.*)$/i.exec(item);
    if (vm) {
      const verb = vm[1].toLowerCase();
      kind =
        verb === "hide" || verb === "skip"
          ? "skip"
          : verb === "show"
            ? "show"
            : verb === "jump" || verb === "goto"
              ? "jump"
              : verb === "end"
                ? "end"
                : "require";
      targetStr = vm[2].trim();
    } else if (/^[QE]\d+$/i.test(item) && lastKind) {
      kind = lastKind; // "Hide Q4, Q5" → Q5 inherits Hide
      targetStr = item;
    } else {
      return `Aksi "${unmask(item, strings)}" tidak dikenal. Pakai: Hide Qn, Show Qn, Jump Qn/En, End [En], Require Qn.`;
    }
    lastKind = kind;

    if (kind === "end" && targetStr === "") {
      out.push({ kind });
      continue;
    }
    const qm = /^Q(\d+)$/i.exec(targetStr);
    const em = /^E(\d+)$/i.exec(targetStr);
    if (!qm && !em) {
      return `Aksi "${unmask(item, strings)}": target harus berupa kode seperti Q4${kind === "jump" || kind === "end" ? " atau E1" : ""}.`;
    }
    if (qm) {
      if (kind === "end") return `"End" hanya bisa menuju ending (E1, E2, …), bukan pertanyaan.`;
      const n = Number(qm[1]);
      const q = survey.questions[n - 1];
      if (!q) return `Q${n} tidak ada (survei ini punya Q1–Q${survey.questions.length}).`;
      out.push({ kind, target: q.id });
    } else if (em) {
      if (kind === "skip" || kind === "show" || kind === "require") {
        const label = kind === "skip" ? "Hide" : kind === "show" ? "Show" : "Require";
        return `"${label}" hanya untuk pertanyaan (Qn), bukan ending.`;
      }
      const n = Number(em![1]);
      const e = (survey.endings ?? [])[n - 1];
      if (!e) return `E${n} tidak ada (survei ini punya ${(survey.endings ?? []).length} ending).`;
      out.push({ kind, target: e.id });
    }
  }
  return out;
}

function findArrow(masked: string): { idx: number; len: number } | null {
  const m = /=>|->|→/.exec(masked);
  return m ? { idx: m.index, len: m[0].length } : null;
}

/** Parse the whole text. Pure: never mutates the survey. */
export function parseLogicText(survey: Survey, text: string): ParseResult {
  const errors: TextIssue[] = [];
  const warnings: TextIssue[] = [];
  type Draft = { line: number; condKey: string; leaves: ConditionLeaf[]; connector: "and" | "or"; actions: PendingAction[] };
  const drafts: Draft[] = [];

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const line = i + 1;
    const trimmed = rawLine.trim();
    if (trimmed === "" || trimmed.startsWith("#") || trimmed.startsWith("//")) return;

    const mq = maskQuotes(trimmed);
    if (!mq) {
      errors.push({ line, message: 'Tanda kutip " belum ditutup.' });
      return;
    }
    const { masked, strings } = mq;
    const arrow = findArrow(masked);
    if (!arrow) {
      errors.push({ line, message: 'Format: <kondisi> => <aksi>, mis. "Q2 = C1 => Hide Q4". Tanda "=>" tidak ditemukan.' });
      return;
    }
    const condSrc = masked.slice(0, arrow.idx).trim();
    const actSrc = masked.slice(arrow.idx + arrow.len).trim();
    if (condSrc === "") {
      errors.push({ line, message: "Kondisi di kiri tanda => masih kosong." });
      return;
    }

    // conditions joined by AND / OR (one kind per line)
    const hasAnd = /\sand\s/i.test(condSrc);
    const hasOr = /\sor\s/i.test(condSrc);
    if (hasAnd && hasOr) {
      errors.push({ line, message: "Satu baris hanya boleh AND atau OR, jangan dicampur. Pecah jadi beberapa aturan." });
      return;
    }
    const connector: "and" | "or" = hasOr ? "or" : "and";
    const condParts = condSrc.split(/\s+(?:and|or)\s+/i);

    const leaves: ConditionLeaf[] = [];
    let bad = false;
    for (const part of condParts) {
      const r = parseLeaf(survey, part, strings);
      if (typeof r === "string") {
        errors.push({ line, message: r });
        bad = true;
        break;
      }
      leaves.push(r.leaf);
    }
    if (bad) return;

    const acts = parseActions(survey, actSrc, strings);
    if (typeof acts === "string") {
      errors.push({ line, message: acts });
      return;
    }

    const condTexts = leaves.map((l) => leafToText(survey, l));
    if (condTexts.some((t) => t === null)) {
      errors.push({ line, message: "Kondisi ini tidak bisa diterjemahkan. Cek pilihan/nilainya." });
      return;
    }
    drafts.push({
      line,
      condKey: condTexts.join(connector === "or" ? " OR " : " AND "),
      leaves,
      connector,
      actions: acts,
    });
  });

  // ---- group by identical condition, merge `Hide`s (engine: first nav rule wins) ----
  const rules: ParsedRule[] = [];
  const byCond = new Map<string, Draft[]>();
  const orderKeys: string[] = [];
  for (const d of drafts) {
    if (!byCond.has(d.condKey)) {
      byCond.set(d.condKey, []);
      orderKeys.push(d.condKey);
    }
    byCond.get(d.condKey)!.push(d);
  }

  const usedIds = new Set<string>();
  for (const key of orderKeys) {
    const group = byCond.get(key)!;
    const first = group[0];
    const condition = first.leaves.length === 1 ? first.leaves[0] : { connector: first.connector, conditions: first.leaves };
    const skipTargets: string[] = [];
    const showTargets: string[] = [];
    const others: PendingAction[] = [];
    let skipLine = first.line;
    let showLine = first.line;
    let sawSkip = false;
    let sawShow = false;
    for (const d of group) {
      for (const a of d.actions) {
        if (a.kind === "skip") {
          if (!sawSkip) {
            sawSkip = true;
            skipLine = d.line;
          }
          if (a.target && !skipTargets.includes(a.target)) skipTargets.push(a.target);
        } else if (a.kind === "show") {
          if (!sawShow) {
            sawShow = true;
            showLine = d.line;
          }
          if (a.target && !showTargets.includes(a.target)) showTargets.push(a.target);
        } else {
          others.push(a);
        }
      }
    }
    const both = skipTargets.filter((t) => showTargets.includes(t));
    if (both.length > 0) {
      warnings.push({
        line: first.line,
        message: "Pertanyaan yang sama di-Hide DAN di-Show oleh kondisi yang sama: Hide yang menang (pertanyaannya tetap tersembunyi).",
      });
    }
    if (group.length > 1) {
      warnings.push({
        line: group[1].line,
        message: `Baris ini punya kondisi yang sama dengan baris ${first.line}, jadi aksinya digabung jadi satu aturan.`,
      });
    }
    const emit = (action: LogicRule["action"], line: number) => {
      const rule: LogicRule = { id: "", condition, action };
      rules.push({ rule, line, key: "" });
    };
    if (sawSkip) emit({ type: "skip", target: skipTargets.length === 1 ? skipTargets[0] : skipTargets }, skipLine);
    if (sawShow) emit({ type: "show", target: showTargets.length === 1 ? showTargets[0] : showTargets }, showLine);
    for (const a of others) {
      if (a.kind === "jump") emit({ type: "jumpTo", target: a.target! }, first.line);
      else if (a.kind === "require") emit({ type: "require", target: a.target! }, first.line);
      else emit(a.target ? { type: "endSurvey", endingId: a.target } : { type: "endSurvey" }, first.line);
    }
    const navCount = (sawSkip ? 1 : 0) + others.filter((a) => a.kind === "jump" || a.kind === "end").length;
    if (navCount > 1) {
      warnings.push({
        line: first.line,
        message: "Satu kondisi punya lebih dari satu aksi navigasi (Hide/Jump/End). Survei hanya menjalankan yang PERTAMA.",
      });
    }
  }

  // ---- per-rule validation against the survey (forward-only targets, etc.) ----
  for (const pr of rules) {
    pr.rule.id = "rule_tmp"; // placeholder; real ids are assigned in applyLogicText
    for (const is of validateRuleAgainstSurvey(survey, pr.rule)) {
      errors.push({ line: pr.line, message: friendlyIssue(survey, pr.rule, is.code, is.message) });
    }
    pr.key = ruleToText(survey, pr.rule) ?? "";
  }

  return { rules, errors: dedupeIssues(errors), warnings };
}

function dedupeIssues(xs: TextIssue[]): TextIssue[] {
  const seen = new Set<string>();
  const out: TextIssue[] = [];
  for (const x of xs) {
    const k = `${x.line}|${x.message}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out.sort((a, b) => a.line - b.line);
}

function friendlyIssue(survey: Survey, rule: LogicRule, code: string, fallback: string): string {
  if (code === "backward_jump") {
    const host = hostIndexForRule(survey, rule);
    return `Target harus SETELAH Q${host + 1} (pertanyaan terakhir yang dipakai di kondisi). Aturan hanya bisa mengatur pertanyaan di depannya.`;
  }
  return fallback;
}

// --------------------------------------------------------------------------- //
//  Apply: replace every text-representable rule with the parsed ones           //
// --------------------------------------------------------------------------- //
/**
 * Returns a NEW survey where all rules the text grammar can express have been replaced
 * by the rules parsed from `text`. Rules it can't express (calculate, nested, …) are kept.
 * On ANY error nothing is changed (`ok: false`, `survey` is the input, same reference).
 */
export function applyLogicText(survey: Survey, text: string): ApplyResult {
  const parsed = parseLogicText(survey, text);
  if (parsed.errors.length > 0) {
    return { ok: false, survey, errors: parsed.errors, warnings: parsed.warnings, ruleCount: 0 };
  }

  // existing representable rules → remember their ids by canonical text (stable ids)
  const reusable = new Map<string, string[]>();
  const representableIds = new Set<string>();
  for (const fr of flattenRules(survey)) {
    const t = ruleToText(survey, fr.rule);
    if (t === null) continue;
    representableIds.add(fr.rule.id);
    const arr = reusable.get(t) ?? [];
    arr.push(fr.rule.id);
    reusable.set(t, arr);
  }

  // 1) strip every representable rule
  let next: Survey = {
    ...survey,
    questions: survey.questions.map((q) => {
      const logic = q.logic ?? [];
      if (!logic.some((r) => representableIds.has(r.id))) return q;
      const kept = logic.filter((r) => !representableIds.has(r.id));
      if (kept.length === 0) {
        const { logic: _drop, ...rest } = q;
        void _drop;
        return rest as Question;
      }
      return { ...q, logic: kept };
    }),
  };

  // 2) add parsed rules (setRule re-hosts onto the right question)
  const used = new Set<string>();
  for (const pr of parsed.rules) {
    const candidates = reusable.get(pr.key) ?? [];
    let id = candidates.find((c) => !used.has(c));
    if (!id) {
      id = newRuleId(next);
      while (used.has(id)) id = newRuleId(next);
    }
    used.add(id);
    next = setRule(next, { ...pr.rule, id });
  }

  // 3) final gate: the shared validator (what Save/Publish run)
  const result = validateSurvey(next);
  if (!result.ok) {
    const errs: TextIssue[] = [];
    for (const e of result.errors) {
      const ruleId = (e as { ruleId?: string }).ruleId;
      if (ruleId && !used.has(ruleId)) continue; // pre-existing problem elsewhere
      errs.push({ line: 0, message: e.message });
    }
    if (errs.length > 0) {
      return { ok: false, survey, errors: errs, warnings: parsed.warnings, ruleCount: 0 };
    }
  }
  return { ok: true, survey: next, errors: [], warnings: parsed.warnings, ruleCount: parsed.rules.length };
}

// --------------------------------------------------------------------------- //
//  Legend (Q/C/E codes → what the author sees)                                 //
// --------------------------------------------------------------------------- //
export interface LegendQuestion {
  code: string;
  headline: string;
  type: Question["type"];
  choices: { code: string; label: string }[];
}

export function buildLegend(survey: Survey): { questions: LegendQuestion[]; endings: { code: string; label: string }[] } {
  return {
    questions: survey.questions.map((q, i) => ({
      code: `Q${i + 1}`,
      headline: textOf(q.headline) || "(tanpa judul)",
      type: q.type,
      choices: choicesOf(q).map((c, j) => ({ code: `C${j + 1}`, label: c.label || "(kosong)" })),
    })),
    endings: (survey.endings ?? []).map((e, i) => ({
      code: `E${i + 1}`,
      label: textOf(e.headline) || (e.type === "redirect" ? "Redirect" : "Ending"),
    })),
  };
}
