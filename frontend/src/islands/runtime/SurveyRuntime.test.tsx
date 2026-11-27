// ============================================================================
// One-page respondent runtime tests.
// These tests verify the Google Forms-style page while keeping the existing
// navigation engine responsible for conditional visibility and final routing.
// ============================================================================
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicResponseHandle, Survey } from "../../lib/types";
import type { RuntimeApi } from "./api";
import { SurveyRuntime } from "./SurveyRuntime";

function makeFakeApi(survey: Survey) {
  const handle: PublicResponseHandle = { id: "resp-1", finished: false, edit_token: "tok-1" };
  const calls = {
    getSurvey: vi.fn<Parameters<RuntimeApi["getSurvey"]>, Promise<Survey>>(async () => survey),
    createResponse: vi.fn<Parameters<RuntimeApi["createResponse"]>, Promise<PublicResponseHandle>>(
      async () => handle,
    ),
    patchResponse: vi.fn<Parameters<RuntimeApi["patchResponse"]>, Promise<PublicResponseHandle>>(
      async () => handle,
    ),
    finalizeResponse: vi.fn<Parameters<RuntimeApi["finalizeResponse"]>, Promise<PublicResponseHandle>>(
      async () => ({ ...handle, finished: true }),
    ),
  };
  return { api: calls as unknown as RuntimeApi, calls };
}

function branchSurvey(): Survey {
  return {
    id: "s1",
    name: "Feedback",
    languages: [{ code: "en", label: "English", default: true }],
    questions: [
      {
        id: "nps",
        type: "nps",
        required: true,
        headline: { default: "How likely are you to recommend us?" },
        config: {},
        logic: [{
          id: "r1",
          condition: { leftQuestionId: "nps", operator: "lessThanOrEqual", value: 6 },
          action: { type: "jumpTo", target: "reason" },
        }],
      },
      {
        id: "rating",
        type: "rating",
        required: false,
        headline: { default: "Rate the checkout" },
        config: { range: 5, scale: "star" },
      },
      {
        id: "reason",
        type: "openText",
        required: false,
        headline: { default: "What could we do better?" },
        config: { inputType: "long" },
      },
    ],
    endings: [{ id: "end1", type: "endScreen", headline: { default: "Thanks for your feedback!" } }],
  };
}

describe("SurveyRuntime — one-page form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders all questions on the active path together", async () => {
    const { api } = makeFakeApi(branchSurvey());
    render(<SurveyRuntime api={api} />);

    expect(await screen.findByText("How likely are you to recommend us?")).toBeInTheDocument();
    expect(screen.getByText("Rate the checkout")).toBeInTheDocument();
    expect(screen.getByText("What could we do better?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /kirim jawaban/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^next$/i })).not.toBeInTheDocument();
  });

  it("updates the visible question path when a branching answer changes", async () => {
    const { api } = makeFakeApi(branchSurvey());
    render(<SurveyRuntime api={api} />);

    await screen.findByText("How likely are you to recommend us?");
    const npsCard = document.getElementById("survey-question-nps");
    expect(npsCard).not.toBeNull();
    await userEvent.click(within(npsCard as HTMLElement).getByRole("radio", { name: "3" }));

    await waitFor(() => {
      expect(screen.getByText("What could we do better?")).toBeInTheDocument();
      expect(screen.queryByText("Rate the checkout")).not.toBeInTheDocument();
    });
  });

  it("blocks submission when a visible required question is unanswered", async () => {
    const { api, calls } = makeFakeApi(branchSurvey());
    render(<SurveyRuntime api={api} />);

    await screen.findByText("How likely are you to recommend us?");
    await userEvent.click(screen.getByRole("button", { name: /kirim jawaban/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/periksa pertanyaan/i);
    expect(calls.createResponse).not.toHaveBeenCalled();
  });

  it("persists all answers and finalizes once when the form is submitted", async () => {
    const { api, calls } = makeFakeApi(branchSurvey());
    render(<SurveyRuntime api={api} />);

    await screen.findByText("How likely are you to recommend us?");
    const npsCard = document.getElementById("survey-question-nps") as HTMLElement;
    await userEvent.click(within(npsCard).getByRole("radio", { name: "3" }));
    const reasonCard = document.getElementById("survey-question-reason") as HTMLElement;
    await userEvent.type(within(reasonCard).getByRole("textbox"), "Slow checkout");
    await userEvent.click(screen.getByRole("button", { name: /kirim jawaban/i }));

    await waitFor(() => expect(calls.createResponse).toHaveBeenCalledTimes(1));
    expect(calls.createResponse.mock.calls[0][0]).toEqual({ nps: 3, reason: "Slow checkout" });
    await waitFor(() => expect(calls.finalizeResponse).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Thanks for your feedback!")).toBeInTheDocument();
  });

  it("shows the welcome card before the one-page form when enabled", async () => {
    const survey = branchSurvey();
    survey.welcomeCard = {
      enabled: true,
      headline: { default: "Welcome!" },
      buttonLabel: { default: "Begin" },
    };
    const { api } = makeFakeApi(survey);
    render(<SurveyRuntime api={api} />);

    expect(await screen.findByText("Welcome!")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Begin" }));
    expect(await screen.findByText("How likely are you to recommend us?")).toBeInTheDocument();
    expect(screen.getByText("Rate the checkout")).toBeInTheDocument();
  });

  it("shows a closed state when the public survey is unavailable", async () => {
    const { ApiError } = await import("./api");
    const api = {
      getSurvey: vi.fn(async () => { throw new ApiError(404, "not_found"); }),
      createResponse: vi.fn(),
      patchResponse: vi.fn(),
      finalizeResponse: vi.fn(),
    } as unknown as RuntimeApi;
    render(<SurveyRuntime api={api} />);
    expect(await screen.findByText(/this survey is closed/i)).toBeInTheDocument();
  });
});


describe("SurveyRuntime — multiple pages", () => {
  it("shows all questions on a page, preserves answers when going back, and submits on the last page", async () => {
    const survey: Survey = {
      id: "multi-page",
      name: "Multi-page feedback",
      languages: [{ code: "en", label: "English", default: true }],
      questions: [
        { id: "name", type: "openText", required: true, headline: { default: "Your name" }, config: { inputType: "short" } },
        { id: "email", type: "openText", required: true, headline: { default: "Your email" }, config: { inputType: "short" } },
        { id: "feedback", type: "openText", required: true, headline: { default: "Your feedback" }, config: { inputType: "long" } },
      ],
      pages: [
        { id: "intro", title: "About you", questionIds: ["name", "email"] },
        { id: "details", title: "Feedback details", questionIds: ["feedback"] },
      ],
      endings: [{ id: "done", type: "endScreen", headline: { default: "Submitted!" } }],
    };
    const { api, calls } = makeFakeApi(survey);
    const user = userEvent.setup();
    render(<SurveyRuntime api={api} />);

    expect(await screen.findByText("Your name")).toBeInTheDocument();
    expect(screen.getByText("Your email")).toBeInTheDocument();
    expect(screen.queryByText("Your feedback")).not.toBeInTheDocument();
    expect(screen.getByText("Halaman 1 dari 2")).toBeInTheDocument();

    const textboxes = screen.getAllByRole("textbox");
    await user.type(textboxes[0], "Agis");
    await user.type(textboxes[1], "agis@example.com");
    await user.click(screen.getByRole("button", { name: "Berikutnya" }));

    expect(await screen.findByText("Feedback details")).toBeInTheDocument();
    expect(screen.getByText("Your feedback")).toBeInTheDocument();
    expect(screen.queryByText("Your name")).not.toBeInTheDocument();
    expect(screen.getByText("Halaman 2 dari 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sebelumnya" }));
    expect(await screen.findByDisplayValue("Agis")).toBeInTheDocument();
    expect(screen.getByDisplayValue("agis@example.com")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Berikutnya" }));
    const feedback = await screen.findByRole("textbox");
    await user.type(feedback, "The experience was clear.");
    await user.click(screen.getByRole("button", { name: /kirim jawaban/i }));

    expect(await screen.findByText("Submitted!")).toBeInTheDocument();
    expect(calls.createResponse).toHaveBeenCalledTimes(1);
    expect(calls.finalizeResponse).toHaveBeenCalledTimes(1);
    expect(calls.createResponse.mock.calls[0][0]).toEqual({
      name: "Agis",
      email: "agis@example.com",
    });
    expect(calls.patchResponse).toHaveBeenCalled();
  });

  it("does not advance when a required question on the current page is unanswered", async () => {
    const survey: Survey = {
      id: "multi-page-required",
      name: "Required gate",
      languages: [{ code: "en", label: "English", default: true }],
      questions: [
        { id: "first", type: "openText", required: true, headline: { default: "Required first" }, config: { inputType: "short" } },
        { id: "second", type: "openText", required: true, headline: { default: "Required second" }, config: { inputType: "short" } },
      ],
      pages: [
        { id: "p1", title: "First page", questionIds: ["first"] },
        { id: "p2", title: "Second page", questionIds: ["second"] },
      ],
    };
    const { api, calls } = makeFakeApi(survey);
    render(<SurveyRuntime api={api} />);

    await screen.findByText("Required first");
    await userEvent.click(screen.getByRole("button", { name: "Berikutnya" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/periksa pertanyaan/i);
    expect(screen.queryByText("Required second")).not.toBeInTheDocument();
    expect(calls.createResponse).not.toHaveBeenCalled();
  });
});
