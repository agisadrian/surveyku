import { describe, expect, it } from "vitest";

import type { Survey } from "../../lib/types";
import {
  addQuestion,
  addSurveyPage,
  deleteSurveyPage,
  makeQuestion,
  moveQuestionToPage,
  normalizedPages,
} from "./surveyModel";

function emptySurvey(): Survey {
  return { questions: [], languages: [{ code: "en", default: true }] };
}

describe("survey pages", () => {
  it("normalizes legacy surveys into one page", () => {
    const survey = emptySurvey();
    const question = makeQuestion("openText", []);
    const withQuestion = addQuestion(survey, question);
    expect(normalizedPages(withQuestion)).toHaveLength(1);
    expect(normalizedPages(withQuestion)[0].questionIds).toEqual([question.id]);
  });

  it("creates pages and moves questions between them", () => {
    const first = makeQuestion("openText", []);
    const second = makeQuestion("singleSelect", [first.id]);
    let survey = addQuestion(emptySurvey(), first);
    survey = addQuestion(survey, second);
    survey = addSurveyPage(survey);
    const secondPage = normalizedPages(survey)[1];
    survey = moveQuestionToPage(survey, second.id, secondPage.id);
    expect(normalizedPages(survey)[0].questionIds).toEqual([first.id]);
    expect(normalizedPages(survey)[1].questionIds).toEqual([second.id]);
  });

  it("moves questions to a neighboring page when a page is deleted", () => {
    const question = makeQuestion("openText", []);
    let survey = addQuestion(emptySurvey(), question);
    survey = addSurveyPage(survey);
    const secondPage = normalizedPages(survey)[1];
    survey = moveQuestionToPage(survey, question.id, secondPage.id);
    survey = deleteSurveyPage(survey, secondPage.id);
    expect(normalizedPages(survey)).toHaveLength(1);
    expect(normalizedPages(survey)[0].questionIds).toContain(question.id);
  });
});
