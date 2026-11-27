import { describe, expect, it } from "vitest";

import type { LogicRule, Question, Survey } from "../../../lib/types";
import {
  backupFileContent,
  backupFileName,
  parseBackupFile,
  restoreLogic,
  snapshotLogic,
  snapshotRuleCount,
} from "./logicBackup";

const rule: LogicRule = {
  id: "rule_1",
  condition: { leftQuestionId: "q1", operator: "equals", value: "a" },
  action: { type: "skip", target: "q3" },
};
function survey(): Survey {
  const qs: Question[] = [
    { id: "q1", type: "singleSelect", headline: { default: "1" }, logic: [rule] },
    { id: "q2", type: "openText", headline: { default: "2" } },
    { id: "q3", type: "openText", headline: { default: "3" } },
  ];
  return { id: "abcdef123456", name: "t", questions: qs } as unknown as Survey;
}

describe("logic backup", () => {
  it("snapshot is a deep copy and counts rules", () => {
    const s = survey();
    const snap = snapshotLogic(s, "x");
    expect(snapshotRuleCount(snap)).toBe(1);
    (s.questions[0].logic as LogicRule[])[0].id = "changed";
    expect(snap.logic.q1[0].id).toBe("rule_1");
  });

  it("restore puts logic back and removes logic added later", () => {
    const s = survey();
    const snap = snapshotLogic(s, "x");
    const changed: Survey = {
      ...s,
      questions: s.questions.map((q) => (q.id === "q2" ? { ...q, logic: [rule] } : { ...q, logic: [] })),
    };
    const back = restoreLogic(changed, snap);
    expect(back.questions[0].logic).toEqual([rule]);
    expect(back.questions[1].logic).toBeUndefined();
    expect(back.questions[2].logic).toBeUndefined();
  });

  it("file round-trip", () => {
    const s = survey();
    const parsed = parseBackupFile(backupFileContent(s));
    expect(parsed).not.toBeNull();
    expect(parsed!.logic.q1).toEqual([rule]);
    expect(backupFileName(s, new Date("2026-11-25T10:00:00Z"))).toBe("surveyku-logic-backup-abcdef12-2026-11-25T10-00-00.json");
  });

  it("rejects files that aren't a logic backup", () => {
    expect(parseBackupFile("not json")).toBeNull();
    expect(parseBackupFile('{"hello":1}')).toBeNull();
  });
});
