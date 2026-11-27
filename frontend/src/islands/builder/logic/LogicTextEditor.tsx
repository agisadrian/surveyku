// ============================================================================
// Surveyku — Logic TEXT editor (the "Text" mode of the Logic tab).
//
// One rule per line, e.g.   Q2 = C1 => Hide Q4, Hide Q5, Hide Q6, Hide Q7
// Nothing is changed until "Terapkan" is pressed, and NOTHING changes at all if any
// line has an error (errors are listed with their line number). Before every
// successful apply the previous logic is snapshotted (localStorage, last 10) so it can
// be restored in one click; a .json backup can also be downloaded / uploaded.
// ============================================================================
import { useEffect, useMemo, useRef, useState } from "react";

import { validateSurvey } from "../../../lib/logic";
import type { Survey } from "../../../lib/types";
import {
  backupFileContent,
  backupFileName,
  loadSnapshots,
  parseBackupFile,
  restoreLogic,
  saveSnapshot,
  snapshotLogic,
  snapshotRuleCount,
  type LogicSnapshot,
} from "./logicBackup";
import { applyLogicText, buildLegend, serializeLogic, type TextIssue } from "./logicText";

export interface LogicTextEditorProps {
  survey: Survey;
  onSurveyChange: (next: Survey) => void;
}

const PLACEHOLDER = `# Satu aturan per baris:  <kondisi> => <aksi>
Q2 = C1 => Show Q3
Q2 = C2 => Hide Q4, Hide Q5, Hide Q6, Hide Q7
Q1 = C1 AND Q4 >= 4 => Jump Q6`;

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function LogicTextEditor({ survey, onSurveyChange }: LogicTextEditorProps) {
  // A brand-new (unsaved) survey has no id yet; backups then live under a shared "new" key.
  const surveyKey = survey.id ?? "new";
  const serialized = useMemo(() => serializeLogic(survey), [survey]);
  const legend = useMemo(() => buildLegend(survey), [survey]);

  const [text, setText] = useState(serialized.text);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<TextIssue[]>([]);
  const [warnings, setWarnings] = useState<TextIssue[]>([]);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);
  const [snaps, setSnaps] = useState<LogicSnapshot[]>(() => loadSnapshots(surveyKey));
  const [pick, setPick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  // Follow edits made elsewhere (visual mode / restore) while the textbox is untouched.
  useEffect(() => {
    if (!dirty) setText(serialized.text);
  }, [serialized.text, dirty]);

  const apply = () => {
    const res = applyLogicText(survey, text);
    setErrors(res.errors);
    setWarnings(res.warnings);
    if (!res.ok) {
      setNotice({ kind: "err", msg: `Ada ${res.errors.length} kesalahan — belum ada yang diubah.` });
      return;
    }
    // BACKUP FIRST, then change.
    setSnaps(saveSnapshot(surveyKey, snapshotLogic(survey, "Sebelum Terapkan teks")));
    setPick(0);
    onSurveyChange(res.survey);
    setDirty(false);
    setText(serializeLogic(res.survey).text);
    setNotice({ kind: "ok", msg: `${res.ruleCount} aturan diterapkan. Klik Save untuk menyimpan ke server.` });
  };

  const restore = (snap: LogicSnapshot) => {
    const restored = restoreLogic(survey, snap);
    const check = validateSurvey(restored);
    if (!check.ok) {
      setNotice({
        kind: "err",
        msg: `Backup ini tidak cocok dengan susunan pertanyaan sekarang (${check.errors[0]?.message ?? "tidak valid"}). Tidak ada yang diubah.`,
      });
      return;
    }
    // keep a way back from the restore itself
    setSnaps(saveSnapshot(surveyKey, snapshotLogic(survey, "Sebelum Pulihkan")));
    setPick(0);
    onSurveyChange(restored);
    setDirty(false);
    setErrors([]);
    setWarnings([]);
    setNotice({ kind: "ok", msg: `Logic dipulihkan (${snapshotRuleCount(snap)} aturan). Klik Save untuk menyimpan.` });
  };

  const download = () => {
    const blob = new Blob([backupFileContent(survey)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(survey);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const snap = parseBackupFile(await file.text());
    if (!snap) {
      setNotice({ kind: "err", msg: "File ini bukan backup logic Surveyku." });
    } else {
      restore(snap);
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const lineCount = text === "" ? 0 : text.split(/\r?\n/).length;

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="logic-text" className="mb-1 block text-sm font-medium text-ink">
          Logic (teks) <span className="font-normal text-muted">— satu aturan per baris</span>
        </label>
        <textarea
          id="logic-text"
          value={text}
          spellCheck={false}
          rows={Math.min(Math.max(lineCount + 2, 8), 22)}
          placeholder={PLACEHOLDER}
          onChange={(e) => {
            setText(e.target.value);
            setDirty(true);
            setNotice(null);
          }}
          className="w-full rounded-lg border border-hairline bg-white px-3 py-2 font-mono text-sm leading-6 text-ink shadow-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={apply}
            disabled={!dirty && errors.length === 0}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Terapkan
          </button>
          <button
            type="button"
            onClick={() => {
              setText(serialized.text);
              setDirty(false);
              setErrors([]);
              setWarnings([]);
              setNotice(null);
            }}
            disabled={!dirty}
            className="rounded-lg border border-hairline bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-panel disabled:cursor-not-allowed disabled:opacity-50"
          >
            Batalkan perubahan teks
          </button>
          {dirty && <span className="text-xs text-amber-600">Belum diterapkan</span>}
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-lg border px-3 py-2 text-sm ${
            notice.kind === "ok"
              ? "border-sky-200 bg-sky-50 text-sky-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {notice.msg}
        </p>
      )}

      {errors.length > 0 && (
        <ul aria-label="Kesalahan" className="space-y-1 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {errors.map((e, i) => (
            <li key={`${e.line}-${i}`}>
              <strong>{e.line > 0 ? `Baris ${e.line}:` : "Validasi:"}</strong> {e.message}
            </li>
          ))}
        </ul>
      )}

      {warnings.length > 0 && (
        <ul aria-label="Peringatan" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {warnings.map((w, i) => (
            <li key={`${w.line}-${i}`}>
              <strong>Baris {w.line}:</strong> {w.message}
            </li>
          ))}
        </ul>
      )}

      {serialized.hiddenCount > 0 && (
        <p className="rounded-lg border border-hairline bg-panel px-3 py-2 text-xs text-muted">
          {serialized.hiddenCount} aturan lain (mis. Calculate atau kondisi bersarang) tidak ditampilkan di teks. Aturan itu tetap
          tersimpan dan tidak akan terhapus; ubah lewat mode Visual.
        </p>
      )}

      {/* Backup / restore */}
      <section className="rounded-lg border border-hairline bg-white p-3" aria-label="Backup logic">
        <h3 className="text-sm font-semibold text-ink">Backup</h3>
        <p className="mt-0.5 text-xs text-muted">
          Logic lama otomatis disimpan sebelum setiap “Terapkan”. Kalau hasilnya tidak sesuai, pulihkan di sini.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Pilih backup"
            value={pick}
            onChange={(e) => setPick(Number(e.target.value))}
            disabled={snaps.length === 0}
            className="min-w-[14rem] rounded-lg border border-hairline bg-white px-2 py-1.5 text-sm text-ink disabled:opacity-50"
          >
            {snaps.length === 0 && <option value={0}>(belum ada backup otomatis)</option>}
            {snaps.map((s, i) => (
              <option key={s.takenAt + i} value={i}>
                {fmtTime(s.takenAt)} — {snapshotRuleCount(s)} aturan — {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => snaps[pick] && restore(snaps[pick])}
            disabled={snaps.length === 0}
            className="rounded-lg border border-hairline bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-panel disabled:cursor-not-allowed disabled:opacity-50"
          >
            Pulihkan
          </button>
          <span className="mx-1 hidden h-5 w-px bg-hairline sm:inline-block" aria-hidden="true" />
          <button
            type="button"
            onClick={download}
            className="rounded-lg border border-hairline bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-panel"
          >
            Unduh backup (.json)
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-lg border border-hairline bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-panel"
          >
            Muat dari file…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Muat backup dari file"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
      </section>

      {/* Cheat sheet + legend */}
      <details className="rounded-lg border border-hairline bg-white p-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ink">Daftar kode &amp; cara menulis</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Kode di survei ini</h4>
            <ul className="space-y-1 font-mono text-xs text-ink">
              {legend.questions.map((lq) => (
                <li key={lq.code}>
                  <span className="font-semibold">{lq.code}</span> {lq.headline} <span className="text-muted">({lq.type})</span>
                  {lq.choices.length > 0 && (
                    <ul className="ml-4 text-muted">
                      {lq.choices.map((c) => (
                        <li key={c.code}>
                          {c.code} {c.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
              {legend.endings.map((le) => (
                <li key={le.code}>
                  <span className="font-semibold">{le.code}</span> {le.label} <span className="text-muted">(ending)</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2 text-xs text-ink">
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Cara menulis</h4>
            <p>
              <code className="font-mono">Q2 = C1 =&gt; Show Q3</code> — Q3 <strong>tersembunyi</strong> sampai Q2 menjawab C1, lalu langsung
              muncul di tempatnya (tepat di bawah Q2 kalau berurutan).
            </p>
            <p>
              <code className="font-mono">Q2 = C1 =&gt; Hide Q4, Hide Q5</code> — kebalikannya: tampil dulu, disembunyikan setelah Q2 menjawab C1.
            </p>
            <p>
              <code className="font-mono">Q1 = C1 AND Q4 &gt;= 4 =&gt; Jump Q6</code> — gabung kondisi dengan AND / OR (jangan dicampur).
            </p>
            <p>
              Aksi: <code className="font-mono">Show Qn</code>, <code className="font-mono">Hide Qn</code>,{" "}
              <code className="font-mono">Jump Qn / En</code>,{" "}
              <code className="font-mono">End [En]</code>, <code className="font-mono">Require Qn</code>.
            </p>
            <p>
              Operator: <code className="font-mono">= != &gt; &gt;= &lt; &lt;=</code>,{" "}
              <code className="font-mono">in C1, C2</code>, <code className="font-mono">includes any|all|only C1, C2</code>,{" "}
              <code className="font-mono">excludes</code>, <code className="font-mono">contains "teks"</code>,{" "}
              <code className="font-mono">answered</code>, <code className="font-mono">skipped</code>, <code className="font-mono">empty</code>,{" "}
              <code className="font-mono">filled</code>.
            </p>
            <p className="text-muted">
              Aturan hanya bisa mengatur pertanyaan SETELAH pertanyaan terakhir di kondisinya. Baris dengan kondisi yang sama digabung
              otomatis, karena survei hanya menjalankan aturan navigasi pertama yang cocok.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}
