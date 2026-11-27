import type React from "react";
import { defaultLanguageCode, resolveI18n } from "../../lib/i18n";
import type { Question, Survey } from "../../lib/types";
import { normalizedPages } from "./surveyModel";

interface PagesPanelProps {
  renderQuestionEditor: (question: Question) => React.ReactNode;
  survey: Survey;
  selectedId: string | null;
  onEdit: (id: string) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onDelete: (id: string) => void;
  onAddPage: () => void;
  onDeletePage: (id: string) => void;
  onRenamePage: (id: string, title: string) => void;
  onMoveQuestionToPage: (questionId: string, pageId: string) => void;
}

const TYPE_LABEL: Record<string, string> = {
  openText: "Text", singleSelect: "Single select", multiSelect: "Multi select",
  pictureChoice: "Picture selection", rating: "Rating", nps: "NPS",
  cta: "Statement / CTA", consent: "Consent", date: "Date", number: "Number",
  ranking: "Ranking", matrix: "Matrix", contactInfo: "Contact info",
  address: "Address", scheduleMeeting: "Schedule meeting", fileUpload: "File upload",
};

export function PagesPanel(props: PagesPanelProps) {
  const pages = normalizedPages(props.survey);
  const defaultLang = defaultLanguageCode(props.survey.languages);
  return (
    <div className="space-y-4" data-testid="pages-panel">
      {pages.map((page, pageIndex) => {
        const questions = page.questionIds
          .map((id) => props.survey.questions.find((q) => q.id === id))
          .filter((q): q is Question => !!q);
        return (
          <section key={page.id} className="rounded-xl border border-hairline bg-panel/40 p-3 sm:p-4" data-page-id={page.id}>
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">{pageIndex + 1}</span>
              <input
                aria-label={`Page ${pageIndex + 1} title`}
                value={page.title}
                onChange={(e) => props.onRenamePage(page.id, e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-hairline bg-white px-3 py-2 text-sm font-semibold text-ink"
              />
              <span className="text-xs text-muted">{questions.length} pertanyaan</span>
              <button type="button" onClick={() => props.onDeletePage(page.id)} disabled={pages.length <= 1}
                className="rounded-lg px-2 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                aria-label={`Delete ${page.title}`}>Hapus</button>
            </div>
            <div className="space-y-3">
              {questions.map((q) => {
                const index = props.survey.questions.findIndex((item) => item.id === q.id);
                const pageQuestionIndex = page.questionIds.indexOf(q.id);
                const headline = resolveI18n(q.headline, defaultLang, defaultLang) || "(Pertanyaan tanpa judul)";
                return (
                  <article key={q.id} className={"rounded-xl border bg-white p-4 shadow-sm " + (q.id === props.selectedId ? "border-brand ring-1 ring-brand/20" : "border-hairline")}>
                    <div className="block w-full text-left">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Pertanyaan {index + 1}</span>
                        <span className="rounded bg-panel px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">{TYPE_LABEL[q.type] ?? q.type}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-ink">{headline}</h3>
                      <p className="mt-1 text-xs text-muted">{q.required ? "Wajib diisi" : "Opsional"}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <button type="button" onClick={() => props.onEdit(q.id)} className="mr-2 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90" aria-label={`Edit question ${headline}`}>Edit</button>
                        <button type="button" onClick={() => props.onMoveUp(index)} disabled={pageQuestionIndex === 0} className="rounded border border-hairline px-2 py-1 text-xs disabled:opacity-30" aria-label={`Move ${headline} up`}>↑</button>
                        <button type="button" onClick={() => props.onMoveDown(index)} disabled={pageQuestionIndex === page.questionIds.length - 1} className="rounded border border-hairline px-2 py-1 text-xs disabled:opacity-30" aria-label={`Move ${headline} down`}>↓</button>
                        <select aria-label={`Move ${headline} to page`} value={page.id} onChange={(e) => props.onMoveQuestionToPage(q.id, e.target.value)} className="ml-2 rounded border border-hairline bg-white px-2 py-1 text-xs">
                          {pages.map((p, i) => <option key={p.id} value={p.id}>Halaman {i + 1}</option>)}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => props.onDelete(q.id)}
                        aria-label={`Delete question ${headline}`}
                        className="rounded px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Hapus pertanyaan
                      </button>
                    </div>
                    {q.id === props.selectedId && (
                      <div className="mt-4 border-t border-hairline pt-4" aria-label={`Question settings ${headline}`}>
                        {props.renderQuestionEditor(q)}
                      </div>
                    )}
                  </article>
                );
              })}
              {questions.length === 0 && (
                <div className="rounded-lg border border-dashed border-hairline bg-white px-4 py-6 text-center text-sm text-muted">
                  Belum ada pertanyaan di halaman ini. Tambahkan pertanyaan dari pilihan tipe di atas.
                </div>
              )}
            </div>
          </section>
        );
      })}
      <button type="button" onClick={props.onAddPage} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand/40 bg-brand/5 px-4 py-4 text-sm font-semibold text-brand hover:border-brand hover:bg-brand/10">
        <span aria-hidden="true">＋</span> Tambah halaman
      </button>
    </div>
  );
}
