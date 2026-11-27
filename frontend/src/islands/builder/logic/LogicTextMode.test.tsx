// ============================================================================
// Logic TEXT mode — BuilderApp-level tests (mocked API), same harness as
// LogicView.test.tsx. Covers: switch to Text, apply a rule typed as text, Save
// payload, error reporting (nothing changes), and the automatic backup + restore.
// ============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { validateSurvey } from "../../../lib/logic";
import type { Question, Survey } from "../../../lib/types";
import { BuilderApp } from "../BuilderApp";
import type { SavedSurvey } from "../api";

function makeApiStub() {
  return {
    saveSurvey: vi.fn(async (body: Record<string, unknown>) => ({ id: "sv-1", ...body }) as unknown as SavedSurvey),
    publishSurvey: vi.fn(async () => ({ id: "sv-1", status: "published" }) as unknown as SavedSurvey),
  } as unknown as import("../api").BuilderApi & {
    saveSurvey: ReturnType<typeof vi.fn>;
  };
}

function q(id: string, type: Question["type"]): Question {
  const base: Question = { id, type, headline: { default: id }, config: {} };
  if (type === "singleSelect") {
    base.config = {
      choices: [
        { id: "yes", label: { default: "Yes" } },
        { id: "no", label: { default: "No" } },
      ],
    };
  }
  return base;
}

function survey(): Survey {
  return {
    name: "Test survey",
    questions: [q("q1", "openText"), q("q2", "singleSelect"), q("q3", "openText"), q("q4", "openText")],
    languages: [{ code: "en", default: true }],
    endings: [{ id: "end1", type: "endScreen", headline: { default: "Thanks" } }],
  };
}

async function openTextMode(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("tab", { name: "Logic" }));
  await user.click(screen.getByRole("button", { name: "Text" }));
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("Logic · Text mode", () => {
  it("applies a rule typed as text and Saves it inside question.logic[] (valid)", async () => {
    const user = userEvent.setup();
    const api = makeApiStub();
    render(<BuilderApp api={api} initialSurvey={survey()} orgSlug="acme" />);
    await openTextMode(user);

    await user.type(screen.getByLabelText(/Logic \(teks\)/), "Q2 = C1 => Hide Q3, Hide Q4");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    expect(await screen.findByText(/1 aturan diterapkan/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    const body = api.saveSurvey.mock.calls[0][0] as { questions: Question[] };
    const q2 = body.questions.find((x) => x.id === "q2")!;
    expect(q2.logic).toHaveLength(1);
    expect(q2.logic![0].action).toEqual({ type: "skip", target: ["q3", "q4"] });
    expect(validateSurvey(body as unknown as Survey).ok).toBe(true);
  });

  it("shows line-numbered errors and changes NOTHING when a line is wrong", async () => {
    const user = userEvent.setup();
    const api = makeApiStub();
    render(<BuilderApp api={api} initialSurvey={survey()} orgSlug="acme" />);
    await openTextMode(user);

    await user.type(screen.getByLabelText(/Logic \(teks\)/), "Q2 = C1 => Hide Q3{Enter}Q2 = C9 => Hide Q4");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(await screen.findByText(/Baris 2:/)).toBeInTheDocument();
    expect(screen.getByText(/C9 tidak ada/)).toBeInTheDocument();
    expect(screen.getByText(/belum ada yang diubah/i)).toBeInTheDocument();
    // survey untouched → not dirty
    expect(screen.queryByTestId("unsaved-hint")).not.toBeInTheDocument();
  });

  it("takes an automatic backup before applying and can restore it", async () => {
    const user = userEvent.setup();
    const api = makeApiStub();
    render(<BuilderApp api={api} initialSurvey={survey()} orgSlug="acme" />);
    await openTextMode(user);

    const box = screen.getByLabelText(/Logic \(teks\)/);
    await user.type(box, "Q2 = C1 => Hide Q3");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    await screen.findByText(/1 aturan diterapkan/);

    // second apply: the first state is now the latest backup
    await user.clear(box);
    await user.type(box, "Q2 = C2 => Hide Q4");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    await screen.findByText(/1 aturan diterapkan/);
    expect((box as HTMLTextAreaElement).value).toBe("Q2 = C2 => Hide Q4");

    await user.click(screen.getByRole("button", { name: "Pulihkan" }));
    expect(await screen.findByText(/Logic dipulihkan/)).toBeInTheDocument();
    expect((screen.getByLabelText(/Logic \(teks\)/) as HTMLTextAreaElement).value).toBe("Q2 = C1 => Hide Q3");
  });
});
