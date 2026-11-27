// ============================================================================
// Surveyku — Logic BACKUP helpers (pure, plus guarded localStorage).
//
// A snapshot is just "every question's logic[] at a moment in time". It is taken
// automatically BEFORE each text-apply, kept in localStorage (last 10 per survey,
// survives a page reload), and can also be downloaded/uploaded as a .json file.
// Restoring only touches `logic` — never questions, choices or anything else.
// ============================================================================
import type { LogicRule, Survey } from "../../../lib/types";

export interface LogicSnapshot {
  takenAt: string; // ISO time
  label: string;
  /** questionId -> that question's logic[] (only questions that had rules). */
  logic: Record<string, LogicRule[]>;
}

export const BACKUP_FILE_VERSION = 1;
const MAX_SNAPSHOTS = 10;

export function snapshotLogic(survey: Survey, label: string, now: Date = new Date()): LogicSnapshot {
  const logic: Record<string, LogicRule[]> = {};
  for (const q of survey.questions) {
    if (q.logic && q.logic.length > 0) logic[q.id] = JSON.parse(JSON.stringify(q.logic)) as LogicRule[];
  }
  return { takenAt: now.toISOString(), label, logic };
}

export function snapshotRuleCount(snap: LogicSnapshot): number {
  return Object.values(snap.logic).reduce((n, rules) => n + rules.length, 0);
}

/** Put the snapshot's logic back. Questions NOT in the snapshot end up with no logic. */
export function restoreLogic(survey: Survey, snap: LogicSnapshot): Survey {
  return {
    ...survey,
    questions: survey.questions.map((q) => {
      const rules = snap.logic[q.id];
      if (rules && rules.length > 0) return { ...q, logic: JSON.parse(JSON.stringify(rules)) as LogicRule[] };
      if (q.logic === undefined) return q;
      const { logic: _drop, ...rest } = q;
      void _drop;
      return rest as typeof q;
    }),
  };
}

// ---- file export / import ------------------------------------------------- //
export function backupFileContent(survey: Survey, now: Date = new Date()): string {
  const snap = snapshotLogic(survey, "Backup file", now);
  return JSON.stringify(
    { surveyku: "logic-backup", version: BACKUP_FILE_VERSION, surveyId: survey.id, ...snap },
    null,
    2,
  );
}

export function backupFileName(survey: Survey, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `surveyku-logic-backup-${String(survey.id).slice(0, 8)}-${stamp}.json`;
}

/** Parse an uploaded backup file; null when it isn't a Surveyku logic backup. */
export function parseBackupFile(text: string): LogicSnapshot | null {
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    if (!o || o.surveyku !== "logic-backup" || typeof o.logic !== "object" || o.logic === null) return null;
    const logic: Record<string, LogicRule[]> = {};
    for (const [qid, rules] of Object.entries(o.logic as Record<string, unknown>)) {
      if (Array.isArray(rules)) logic[qid] = rules as LogicRule[];
    }
    return {
      takenAt: typeof o.takenAt === "string" ? o.takenAt : new Date().toISOString(),
      label: typeof o.label === "string" ? o.label : "Backup file",
      logic,
    };
  } catch {
    return null;
  }
}

// ---- localStorage history (every call is guarded: storage may be unavailable) -- //
const key = (surveyId: string) => `surveyku.logicBackups.${surveyId}`;

export function loadSnapshots(surveyId: string): LogicSnapshot[] {
  try {
    const raw = window.localStorage.getItem(key(surveyId));
    if (!raw) return [];
    const arr = JSON.parse(raw) as LogicSnapshot[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** Newest first, capped. Returns the stored list. */
export function saveSnapshot(surveyId: string, snap: LogicSnapshot): LogicSnapshot[] {
  const next = [snap, ...loadSnapshots(surveyId)].slice(0, MAX_SNAPSHOTS);
  try {
    window.localStorage.setItem(key(surveyId), JSON.stringify(next));
  } catch {
    /* storage full/blocked: the in-memory list still works for this session */
  }
  return next;
}
