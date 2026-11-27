// ============================================================================
// Logic-as-text tests: parse, serialize, merge, error reporting, safe apply.
// The final gate is always the REAL shared validateSurvey (same as Save).
// ============================================================================
import { describe, expect, it } from "vitest";

import { nextStep, validateSurvey } from "../../../lib/logic";
import type { LogicRule, Question, QuestionType, Survey } from "../../../lib/types";
import { flattenRules } from "./logicModel";
import { applyLogicText, buildLegend, parseLogicText, ruleToText, serializeLogic } from "./logicText";

function q(id: string, type: QuestionType, config: Record<string, unknown> = {}): Question {
  return { id, type, headline: { default: id.toUpperCase() }, config };
}
const choices = (...ids: string[]) => ({ choices: ids.map((i) => ({ id: i, label: { default: i } })) });

/** q1 single(3) · q2 single(2) · q3 openText · q4 rating · q5 multi(3) · q6 openText · q7 openText */
function fixture(extra: Partial<Survey> = {}): Survey {
  return {
    id: "s1",
    name: "t",
    questions: [
      q("q1", "singleSelect", choices("a", "b", "c")),
      q("q2", "singleSelect", choices("x", "y")),
      q("q3", "openText"),
      q("q4", "rating", { range: 5, scale: "star" }),
      q("q5", "multiSelect", choices("m", "n", "o")),
      q("q6", "openText"),
      q("q7", "openText"),
    ],
    endings: [{ id: "end1", type: "endScreen", headline: { default: "Thanks" } }],
    ...extra,
  } as unknown as Survey;
}

const logicOf = (s: Survey, qid: string): LogicRule[] => s.questions.find((x) => x.id === qid)?.logic ?? [];

describe("parseLogicText", () => {
  it("turns the screenshot rule into ONE skip rule hosted on Q2", () => {
    const s = fixture();
    const r = parseLogicText(s, "Q2 = C1 => Hide Q4, Hide Q5, Hide Q6, Hide Q7");
    expect(r.errors).toEqual([]);
    expect(r.rules).toHaveLength(1);
    expect(r.rules[0].rule.condition).toEqual({ leftQuestionId: "q2", operator: "equals", value: "x" });
    expect(r.rules[0].rule.action).toEqual({ type: "skip", target: ["q4", "q5", "q6", "q7"] });
  });

  it("a single Hide target is stored as a string (same as the visual editor)", () => {
    const r = parseLogicText(fixture(), "Q2 = C2 => Hide Q3");
    expect(r.rules[0].rule.action).toEqual({ type: "skip", target: "q3" });
  });

  it("MERGES lines with the same condition (engine only fires the first nav rule)", () => {
    const r = parseLogicText(fixture(), "Q2 = C2 => Hide Q3\nQ2 = C2 => Hide Q4, Hide Q5");
    expect(r.errors).toEqual([]);
    expect(r.rules).toHaveLength(1);
    expect(r.rules[0].rule.action).toEqual({ type: "skip", target: ["q3", "q4", "q5"] });
    expect(r.warnings.some((w) => w.line === 2)).toBe(true);
  });

  it("'Hide Q4, Q5' lets Q5 inherit the verb", () => {
    const r = parseLogicText(fixture(), "Q2 = C1 => Hide Q4, Q5");
    expect(r.rules[0].rule.action).toEqual({ type: "skip", target: ["q4", "q5"] });
  });

  it("supports jump / end / require and AND / OR", () => {
    const s = fixture();
    const r = parseLogicText(
      s,
      [
        "Q1 = C1 AND Q4 >= 4 => Jump Q6",
        "Q1 = C2 => Jump E1",
        "Q2 answered => End",
        "Q2 = C1 => End E1",
        "Q3 contains \"a, b => c\" OR Q3 = \"zzz\" => Require Q6",
      ].join("\n"),
    );
    expect(r.errors).toEqual([]);
    expect(r.rules[0].rule.condition).toEqual({
      connector: "and",
      conditions: [
        { leftQuestionId: "q1", operator: "equals", value: "a" },
        { leftQuestionId: "q4", operator: "greaterThanOrEqual", value: 4 },
      ],
    });
    expect(r.rules[0].rule.action).toEqual({ type: "jumpTo", target: "q6" });
    expect(r.rules[1].rule.action).toEqual({ type: "jumpTo", target: "end1" });
    expect(r.rules[2].rule.action).toEqual({ type: "endSurvey" });
    expect(r.rules[3].rule.action).toEqual({ type: "endSurvey", endingId: "end1" });
    expect(r.rules[4].rule.action).toEqual({ type: "require", target: "q6" });
    expect((r.rules[4].rule.condition as { connector: string }).connector).toBe("or");
  });

  it("supports multi-select and `in` operators", () => {
    const r = parseLogicText(fixture(), "Q5 includes any C1, C3 => Hide Q6\nQ1 in C1, C2 => Hide Q3");
    expect(r.errors).toEqual([]);
    expect(r.rules[0].rule.condition).toEqual({ leftQuestionId: "q5", operator: "includesAny", value: ["m", "o"] });
    expect(r.rules[1].rule.condition).toEqual({ leftQuestionId: "q1", operator: "isOneOf", value: ["a", "b"] });
  });

  it("ignores blank lines and # / // comments", () => {
    const r = parseLogicText(fixture(), "# komentar\n\n// lagi\nQ2 = C1 => Hide Q3\n");
    expect(r.errors).toEqual([]);
    expect(r.rules).toHaveLength(1);
  });

  it("reports errors WITH line numbers and keeps going", () => {
    const r = parseLogicText(
      fixture(),
      [
        "Q2 = C1 => Hide Q3", // 1 ok
        "Q9 = C1 => Hide Q3", // 2 unknown question
        "Q2 = C9 => Hide Q3", // 3 unknown choice
        "Q3 > 5 => Hide Q4", // 4 invalid operator for openText
        "Q4 = 3 AND Q4 = 4 OR Q4 = 5 => Hide Q5", // 5 mixed and/or
        "Q2 = C1 Hide Q3", // 6 no arrow
        "Q4 = 3 => Hide Q3", // 7 backward target
        'Q3 = "abc => Hide Q4', // 8 unclosed quote
        "Q2 = C1 => Fly Q4", // 9 unknown action
        "Q2 = C1 => Hide E1", // 10 hide an ending
      ].join("\n"),
    );
    const lines = r.errors.map((e) => e.line);
    expect(lines).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.errors.find((e) => e.line === 3)!.message).toMatch(/C9 tidak ada/);
    expect(r.errors.find((e) => e.line === 4)!.message).toMatch(/tidak bisa dipakai/);
    expect(r.errors.find((e) => e.line === 7)!.message).toMatch(/SETELAH Q4/);
  });
});

describe("serializeLogic / ruleToText", () => {
  it("round-trips: text -> survey -> text is stable", () => {
    const text = [
      "Q2 = C1 => Hide Q4, Hide Q5, Hide Q6, Hide Q7",
      "Q1 = C1 AND Q4 >= 4 => Jump Q6",
      "Q2 answered => End",
      "Q5 includes all C1, C2 => Require Q6",
    ].join("\n");
    const a = applyLogicText(fixture(), text);
    expect(a.ok).toBe(true);
    const out = serializeLogic(a.survey);
    expect(out.hiddenCount).toBe(0);
    // same set of lines (order is by host question, which is what the editor shows)
    expect(out.text.split("\n").sort()).toEqual(text.split("\n").sort());
  });

  it("returns null for rules the grammar can't express (calculate)", () => {
    const s = fixture({ variables: [{ id: "score", name: "score", type: "number", value: 0 }] } as never);
    const rule: LogicRule = {
      id: "rule_calc",
      condition: { leftQuestionId: "q1", operator: "isSubmitted" },
      action: { type: "calculate", variableId: "score", operation: "add", value: { type: "literal", value: 1 } },
    };
    expect(ruleToText(s, rule)).toBeNull();
  });
});

describe("applyLogicText", () => {
  it("writes valid rules onto the right host and passes the REAL validateSurvey", () => {
    const a = applyLogicText(fixture(), "Q2 = C1 => Hide Q4, Hide Q5\nQ1 = C3 => Jump E1");
    expect(a.ok).toBe(true);
    expect(a.ruleCount).toBe(2);
    expect(logicOf(a.survey, "q2")).toHaveLength(1);
    expect(logicOf(a.survey, "q1")).toHaveLength(1);
    expect(validateSurvey(a.survey).ok).toBe(true);
  });

  it("on ANY error it changes nothing (same survey reference)", () => {
    const s = fixture();
    const a = applyLogicText(s, "Q2 = C1 => Hide Q4\nQ2 = C9 => Hide Q3");
    expect(a.ok).toBe(false);
    expect(a.survey).toBe(s);
    expect(a.errors[0].line).toBe(2);
  });

  it("empty text removes the text-representable rules", () => {
    const first = applyLogicText(fixture(), "Q2 = C1 => Hide Q4");
    const cleared = applyLogicText(first.survey, "");
    expect(cleared.ok).toBe(true);
    expect(flattenRules(cleared.survey)).toHaveLength(0);
  });

  it("KEEPS rules the grammar can't express (calculate) untouched", () => {
    const base = fixture({ variables: [{ id: "score", name: "score", type: "number", value: 0 }] } as never);
    const calc: LogicRule = {
      id: "rule_calc",
      condition: { leftQuestionId: "q1", operator: "isSubmitted" },
      action: { type: "calculate", variableId: "score", operation: "add", value: { type: "literal", value: 1 } },
    };
    const withCalc: Survey = {
      ...base,
      questions: base.questions.map((x) => (x.id === "q1" ? { ...x, logic: [calc] } : x)),
    };
    const a = applyLogicText(withCalc, "Q2 = C1 => Hide Q4");
    expect(a.ok).toBe(true);
    expect(logicOf(a.survey, "q1")).toEqual([calc]);
    expect(serializeLogic(a.survey).hiddenCount).toBe(1);
    const cleared = applyLogicText(a.survey, "");
    expect(logicOf(cleared.survey, "q1")).toEqual([calc]);
  });

  it("keeps rule ids STABLE when re-applying the same text", () => {
    const a = applyLogicText(fixture(), "Q2 = C1 => Hide Q4\nQ1 = C1 => Jump Q6");
    const ids = flattenRules(a.survey).map((f) => f.rule.id).sort();
    const b = applyLogicText(a.survey, "Q2 = C1 => Hide Q4\nQ1 = C1 => Jump Q6");
    expect(flattenRules(b.survey).map((f) => f.rule.id).sort()).toEqual(ids);
  });
});

describe("Show (hidden until the condition is true)", () => {
  it("parses Show into a `show` rule; several Shows on one condition merge", () => {
    const r = parseLogicText(fixture(), "Q2 = C1 => Show Q3\nQ2 = C1 => Show Q4, Show Q5");
    expect(r.errors).toEqual([]);
    expect(r.rules).toHaveLength(1);
    expect(r.rules[0].rule.action).toEqual({ type: "show", target: ["q3", "q4", "q5"] });
  });

  it("'Show Q3, Q4' lets Q4 inherit the verb", () => {
    const r = parseLogicText(fixture(), "Q2 = C1 => Show Q3, Q4");
    expect(r.rules[0].rule.action).toEqual({ type: "show", target: ["q3", "q4"] });
  });

  it("round-trips through serialize", () => {
    const a = applyLogicText(fixture(), "Q2 = C1 => Show Q3, Show Q4");
    expect(a.ok).toBe(true);
    expect(serializeLogic(a.survey).text).toBe("Q2 = C1 => Show Q3, Show Q4");
    expect(serializeLogic(a.survey).hiddenCount).toBe(0);
  });

  it("warns when the same question is both Hidden and Shown by one condition", () => {
    const r = parseLogicText(fixture(), "Q2 = C1 => Hide Q3, Show Q3");
    expect(r.errors).toEqual([]);
    expect(r.warnings.some((w) => /Hide yang menang/.test(w.message))).toBe(true);
  });

  it("rejects Show on an ending and Show to an earlier question", () => {
    const r = parseLogicText(fixture(), "Q2 = C1 => Show E1\nQ4 = 3 => Show Q3");
    expect(r.errors.map((e) => e.line)).toEqual([1, 2]);
    expect(r.errors[1].message).toMatch(/SETELAH Q4/);
  });

  it("with the REAL engine: the target is hidden by default and appears after picking the choice", () => {
    const a = applyLogicText(fixture(), "Q2 = C1 => Show Q3");
    expect(a.ok).toBe(true);
    expect(validateSurvey(a.survey).ok).toBe(true);
    // nothing about Q2 yet: Q3 is not on the path (Q1 -> Q2 -> Q4)
    expect(nextStep(a.survey, { q1: "a" }, "q1")).toEqual({ type: "question", id: "q2" });
    // pick C1 (= "x"): Q3 appears right after Q2
    expect(nextStep(a.survey, { q1: "a", q2: "x" }, "q2")).toEqual({ type: "question", id: "q3" });
    // pick C2 (= "y"): Q3 stays hidden
    expect(nextStep(a.survey, { q1: "a", q2: "y" }, "q2")).toEqual({ type: "question", id: "q4" });
  });
});

describe("buildLegend", () => {
  it("maps Q/C/E codes to what the author sees", () => {
    const l = buildLegend(fixture());
    expect(l.questions[1]).toMatchObject({ code: "Q2", headline: "Q2" });
    expect(l.questions[0].choices.map((c) => c.code)).toEqual(["C1", "C2", "C3"]);
    expect(l.endings).toEqual([{ code: "E1", label: "Thanks" }]);
  });
});
