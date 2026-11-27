// ============================================================================
// Surveyku — matrix question (rows × columns grid of choices).
//
// Answer shape (survey-schema.json #/$defs/answerShapes):
//   selection: "single"   -> { rowId: columnId }
//   selection: "multiple" -> { rowId: [columnId] }
//   selection: "dropdown" -> { rowId: { columnId: optionId } }
//
// Each ROW is its own single-choice (radios) or multi-choice (checkboxes) group
// across the COLUMNS. The answer is an object keyed by rowId; rows with no
// selection are absent from the object. When the object empties we clear to
// undefined so the engine treats the question as unanswered.
//
// "dropdown" mode: every cell (row × column) is a <select> whose options come
// from that COLUMN's `options` list. A row's value is an object keyed by
// columnId; cells left on the placeholder are absent, and a row with no
// answered cell is dropped entirely.
// ============================================================================
import { resolveI18n } from "../i18n";
import type { MatrixConfig } from "../types";
import type { QuestionRendererProps } from "./types";

type MatrixValue = Record<string, string | string[] | Record<string, string>>;

export function Matrix({
  config,
  value,
  onChange,
  lang,
  defaultLang,
  inputId,
}: QuestionRendererProps<MatrixConfig, MatrixValue>) {
  const rows = config.rows ?? [];
  const columns = config.columns ?? [];
  const multiple = config.selection === "multiple";
  const dropdown = config.selection === "dropdown";
  const current: MatrixValue = value && typeof value === "object" ? (value as MatrixValue) : {};

  function commit(next: MatrixValue) {
    onChange(Object.keys(next).length === 0 ? undefined : next);
  }

  function pickSingle(rowId: string, columnId: string) {
    const next = { ...current };
    if (next[rowId] === columnId) {
      delete next[rowId]; // toggle off
    } else {
      next[rowId] = columnId;
    }
    commit(next);
  }

  function toggleMulti(rowId: string, columnId: string) {
    const next = { ...current };
    const prev = Array.isArray(next[rowId]) ? (next[rowId] as string[]) : [];
    const on = prev.includes(columnId);
    const updated = on ? prev.filter((c) => c !== columnId) : [...prev, columnId];
    if (updated.length === 0) {
      delete next[rowId];
    } else {
      next[rowId] = updated;
    }
    commit(next);
  }

  function pickDropdown(rowId: string, columnId: string, optionId: string) {
    const next = { ...current };
    const prevRow =
      next[rowId] && typeof next[rowId] === "object" && !Array.isArray(next[rowId])
        ? (next[rowId] as Record<string, string>)
        : {};
    const row = { ...prevRow };
    if (optionId === "") {
      delete row[columnId];
    } else {
      row[columnId] = optionId;
    }
    if (Object.keys(row).length === 0) {
      delete next[rowId];
    } else {
      next[rowId] = row;
    }
    commit(next);
  }

  function dropdownValue(rowId: string, columnId: string): string {
    const cell = current[rowId];
    if (cell && typeof cell === "object" && !Array.isArray(cell)) {
      return (cell as Record<string, string>)[columnId] ?? "";
    }
    return "";
  }

  function isChecked(rowId: string, columnId: string): boolean {
    const cell = current[rowId];
    if (multiple) return Array.isArray(cell) && cell.includes(columnId);
    return cell === columnId;
  }

  return (
    <div className="overflow-x-auto">
      <table id={inputId} className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="px-3 py-2 text-left font-medium text-slate-500" />
            {columns.map((col) => (
              <th key={col.id} scope="col" className="px-3 py-2 text-center font-medium text-slate-700">
                {resolveI18n(col.label, lang, defaultLang)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const rowLabel = resolveI18n(row.label, lang, defaultLang);
            return (
              <tr
                key={row.id}
                role={dropdown || multiple ? "group" : "radiogroup"}
                aria-label={rowLabel}
                className="border-t border-slate-200"
              >
                <th scope="row" className="px-3 py-2 text-left font-normal text-slate-900">
                  {rowLabel}
                </th>
                {columns.map((col) => {
                  if (dropdown) {
                    const colLabel = resolveI18n(col.label, lang, defaultLang);
                    return (
                      <td key={col.id} className="px-3 py-2 text-center">
                        <select
                          value={dropdownValue(row.id, col.id)}
                          aria-label={`${rowLabel} — ${colLabel}`}
                          onChange={(e) => pickDropdown(row.id, col.id, e.target.value)}
                          className="w-full min-w-[8rem] rounded-md border border-slate-400 bg-white px-2 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                        >
                          <option value="" />
                          {(col.options ?? []).map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {resolveI18n(opt.label, lang, defaultLang)}
                            </option>
                          ))}
                        </select>
                      </td>
                    );
                  }
                  const checked = isChecked(row.id, col.id);
                  return (
                    <td key={col.id} className="px-3 py-2 text-center">
                      <input
                        type={multiple ? "checkbox" : "radio"}
                        name={multiple ? undefined : `${inputId}-${row.id}`}
                        checked={checked}
                        aria-label={`${rowLabel} — ${resolveI18n(col.label, lang, defaultLang)}`}
                        onChange={() =>
                          multiple ? toggleMulti(row.id, col.id) : pickSingle(row.id, col.id)
                        }
                        className="h-4 w-4 accent-indigo-600"
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
