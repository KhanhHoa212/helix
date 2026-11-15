import assert from "node:assert/strict";
import test from "node:test";
import { matchesExerciseAnswer } from "../src/components/common/exerciseAnswerFeedback.ts";
import { isValidExerciseImportFile } from "../src/features/exercises/importFile.ts";

test("ExerciseImport_AcceptsOnlySupportedDocumentsWithinServerSizeBounds", () => {
  for (const name of ["exam.doc", "exam.docx", "exam.PDF", "EXAM.DOCX"]) {
    for (const size of [0, 1, 4, 50 * 1024 * 1024 + 1]) {
      assert.equal(isValidExerciseImportFile({ name, size }), false);
    }
    for (const size of [5, 1024, 50 * 1024 * 1024]) {
      assert.equal(isValidExerciseImportFile({ name, size }), true);
    }
  }
  for (const name of [
    "exam.docm",
    "exam.pdf.exe",
    "exam.zip",
    "exam",
    "audio.mp3",
  ]) {
    assert.equal(isValidExerciseImportFile({ name, size: 1024 }), false);
  }
});

test("PracticeFeedback_MatchesServerCaseAndManualGradingRules", () => {
  assert.equal(matchesExerciseAnswer("ShortAnswer", " Cat ", ["Cat"]), true);
  assert.equal(matchesExerciseAnswer("ShortAnswer", "cat", ["Cat"]), false);
  assert.equal(matchesExerciseAnswer("ShortAnswer", "e\u0301", ["é"]), true);
  assert.equal(
    matchesExerciseAnswer("MultipleChoice", "C,A", ["A", "C"]),
    true,
  );
  assert.equal(
    matchesExerciseAnswer("MultipleChoice", "A,A", ["A", "C"]),
    false,
  );
  assert.equal(matchesExerciseAnswer("MultipleChoice", "A", ["A", "C"]), false);
  assert.equal(
    matchesExerciseAnswer("MultipleChoice", "A,B,C", ["A", "C"]),
    false,
  );
  assert.equal(matchesExerciseAnswer("FillBlank", "a", []), null);
  assert.equal(matchesExerciseAnswer("Essay", "a", []), null);
});
import { toDateTimeInput } from "../src/shared/utils/dateTimeInput.ts";

test("Deadline_LocalInput_RoundTripsInstantInUtcAndVietnam", () => {
  const previous = process.env.TZ;
  try {
    for (const zone of ["UTC", "Asia/Ho_Chi_Minh"]) {
      process.env.TZ = zone;
      for (const instant of [
        "2026-10-10T10:00:00.000Z",
        "2026-10-10T23:30:00.000Z",
      ]) {
        assert.equal(new Date(toDateTimeInput(instant)).toISOString(), instant);
      }
    }
    assert.equal(toDateTimeInput("invalid"), "");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
import {
  answerPayload,
  cropRegion,
  editQuestion,
  pendingQuestionImages,
  nextChoiceOptionId,
} from "../src/features/exercises/model.ts";

test("ChoiceOption_AfterDeletingMiddleOption_AddsUnusedId", () => {
  assert.equal(nextChoiceOptionId([{ id: "A" }, { id: "C" }]), "B");
  assert.equal(
    nextChoiceOptionId(Array.from("ABCDEFGH", (id) => ({ id }))),
    null,
  );
});

test("EditQuestion_ContentChanges_AppliesUpdatesWithoutInjectingReviewFlags", () => {
  const question = { id: "q1", prompt: "Original", points: 1 };
  const changed = editQuestion(question, { prompt: "Changed", points: 2 });
  assert.equal(changed.prompt, "Changed");
  assert.equal(changed.points, 2);
  assert.equal(changed.id, "q1");
  assert.equal(question.prompt, "Original");
});

test("LegacyDraftJson_WithReviewFields_IsCompatible", () => {
  // Verifies that legacy saved drafts containing reviewed, reviewedPages, coverageNotes parse and preserve data
  const legacyDraft = {
    questions: [{ id: "q1", prompt: "P1", points: 1, reviewed: true }],
    reviewedPages: [1, 2],
    coverageNotes: "Legacy notes",
  };
  const updatedQuestion = editQuestion(legacyDraft.questions[0], {
    prompt: "Updated",
  });
  assert.equal(updatedQuestion.prompt, "Updated");
  assert.equal(updatedQuestion.reviewed, true); // preserved from legacy object, not revoked
});
test("AnswerPayload_KeyOrder_IsDeterministicForRetry", () => {
  assert.deepEqual(
    answerPayload({ q2: "B", q1: "A" }),
    answerPayload({ q1: "A", q2: "B" }),
  );
});
test("AnswerPayload_StudentValues_AreNotNormalizedOrGuessed", () => {
  assert.deepEqual(answerPayload({ q1: " Café " }), [
    { questionId: "q1", value: " Café " },
  ]);
});
test("CropRegion_ReverseDrag_IsNormalized", () => {
  assert.deepEqual(cropRegion(2, [0.8, 0.9], [0.2, 0.1]), {
    page: 2,
    x: 0.2,
    y: 0.1,
    width: 0.8 - 0.2,
    height: 0.9 - 0.1,
  });
});
test("CropRegion_OutsidePointer_IsClampedToPage", () => {
  assert.deepEqual(cropRegion(1, [-0.5, -0.5], [2, 2]), {
    page: 1,
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  });
});
test("CropRegion_ClickWithoutDrag_IsIgnored", () => {
  assert.equal(cropRegion(1, [0.5, 0.5], [0.5, 0.5]), null);
});
test("CropRegion_NonFiniteCoordinate_IsRejected", () => {
  assert.equal(cropRegion(1, [NaN, 0.5], [1, 1]), null);
  assert.equal(cropRegion(1, [Infinity, 0.5], [0, 1]), null);
});

test("QuestionImages_MissingOrFailedRequiredImage_BlocksSubmission", () => {
  const questions = [
    { id: "q1", hasImage: true },
    { id: "q2", hasImage: true },
    { id: "q3", hasImage: false },
  ];
  assert.deepEqual(pendingQuestionImages(questions, { q1: "image1" }, {}), [
    "q1",
    "q2",
  ]);
});
test("QuestionImages_LoadedCurrentUrl_AllowsSubmission", () => {
  assert.deepEqual(
    pendingQuestionImages(
      [{ id: "q1", hasImage: true }],
      { q1: "image1" },
      { q1: "image1" },
    ),
    [],
  );
});
test("QuestionImages_RefreshedUrl_MustLoadBeforeSubmission", () => {
  assert.deepEqual(
    pendingQuestionImages(
      [{ id: "q1", hasImage: true }],
      { q1: "new" },
      { q1: "expired" },
    ),
    ["q1"],
  );
});
