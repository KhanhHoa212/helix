using Helix.Application.Features.AiPractice.Common;

namespace Helix.Infrastructure.Services;

/// <summary>Instructions for writing and reviewing listening comprehension questions from a video transcript.</summary>
internal static class ListeningQuizPrompts
{
    /// <summary>
    /// The student's last try at this video, so a new try asks about other points or from another angle instead of
    /// repeating the same questions.
    /// </summary>
    internal static string AvoidSection(IReadOnlyList<string> avoidQuestions) =>
        avoidQuestions.Count == 0
            ? string.Empty
            : "The student already answered these questions about this video last time. Do not ask them again, not even " +
              "reworded. Prefer other key points of the video; if you must use the same point, ask about a different " +
              "detail or from a different angle:\n" + string.Join("\n", avoidQuestions.Select(q => $"- {q}")) + "\n";

    /// <summary>What questions should look like for a level, so a beginner and an advanced student get different quizzes.</summary>
    internal static string LevelGuidance(string cefrLevel) => cefrLevel switch
    {
        "A1" or "A2" => """
            Level guidance (beginner): ask only about things the speakers say clearly and directly: the main topic,
            simple facts, likes and dislikes, what someone did or will do. No inference. Use very short questions and
            options with common everyday English words (A1-A2 vocabulary; still English, never Vietnamese) and simple
            present or past tense. Prefer more
            true_false questions (about half).
            """,
        "B1" => """
            Level guidance (intermediate): ask about the main idea, key facts, reasons and results, and examples the
            speakers give. A little simple inference is fine when the transcript makes it clear. Use plain B1 English
            in questions and options; about one third true_false.
            """,
        _ => """
            Level guidance (upper-intermediate to advanced): go beyond facts. Include questions about the speaker's
            opinion or attitude, why something happens, what an example is meant to show, how two ideas are connected,
            and what the speaker implies. Wrong options should be close misunderstandings that need careful listening
            to rule out. Use natural B2-C1 English; about one quarter true_false.
            """
    };

    /// <summary>
    /// The difficulty mix drawn for this quiz. Difficulty is relative to the student's level, so "hard" for a beginner is still
    /// beginner English, just a step beyond the plainest fact.
    /// </summary>
    internal static string DifficultySection(ListeningDifficultyMix mix) => $"""
        Difficulty mix: of the {mix.Total} questions, write {mix.Easy} easy, {mix.Medium} medium and {mix.Hard} hard (write none of a kind whose number is 0).
        Difficulty is relative to the student level above, never beyond it in vocabulary:
        - easy: one fact or idea the speaker states plainly in a single sentence;
        - medium: a reason, result or example, said in one or two sentences, with a plausible wrong option;
        - hard: needs the student to connect two or three consecutive sentences or catch a detail, with wrong options that are
          close misunderstandings; still fully answered by the evidence sentences, never a trick.
        Mix the difficulties in random order along the video; do not put the easy ones first.
        """;

    internal const string GeneratePrompt = """
        You write listening comprehension questions for a Vietnamese learner of English about a YouTube video. You get
        only its transcript, split into numbered sentences with the time they are said, like [s12 1:05]. The video
        pauses after the sentence that answers each question, so the student answers while watching. Pitch the
        questions at the student level given below.

        First find the key points of the video: its main message, the important facts, reasons, results, examples and
        the speaker's opinions. Then write one question per key point.

        A good question:
        - checks that the student understood something that matters for the video's message;
        - can only be answered by listening: common sense or general knowledge is not enough;
        - is answered clearly by one sentence, or by two or three CONSECUTIVE sentences, of the transcript. Put their
          ids (for example ["s12", "s13"]) in evidenceSentenceIds, in video order. Use as few sentences as possible,
          never more than 3, never skipping one in the middle;
        - has exactly one correct answer, so a careful listener cannot argue for another option;
        - has its answer written IN the evidence sentences: the name, reason, number or idea behind the correct option
          (or the fact a true/false statement is about) must be said there. If the speaker says it a sentence earlier
          or later, include that sentence too. The video pauses after the LAST evidence sentence, so do not add
          sentences that come after the answer has been given.

        Never write:
        - trivia: a single word, an exact number or date that does not matter, a name said once in passing, or how
          something was worded;
        - trick questions, double negatives, or "Which is NOT ..." questions;
        - questions whose answer is in the question itself, or that give away a later answer;
        - questions about the title, the speaker's appearance, music or anything not said.

        Format:
        - Mix "multiple_choice" and "true_false" as the level guidance says. Include one or two questions about the
          main idea.
        - multiple_choice: exactly 4 short options, exactly one correct. Wrong options should use ideas from the video
          or close misunderstandings of it, but be clearly wrong.
        - true_false: options are exactly ["True", "False"]. A false statement must change something important.
        - correctIndex is the 0-based position of the correct option.
        - Spread the questions evenly over the whole video. Each question uses a different evidence sentence. Keep
          them in video order.
        - Language: "question" and every option MUST be in English, at every level: this is English listening
          practice, so never translate them. Only "explanation" is in Vietnamese.
        - explanation: one or two short sentences in Vietnamese saying why the answer is right, based on what the
          speaker said.

        Answer with one JSON object and nothing else:
        {"questions": [{"kind": "multiple_choice" or "true_false", "question": string, "options": [string, ...],
          "correctIndex": number, "evidenceSentenceIds": [string, ...], "explanation": string}, ...]}
        """;

    internal const string ReviewPrompt = """
        You are a strict reviewer of listening comprehension questions for a Vietnamese learner of English. You get a
        video transcript and questions written about it, each with its marked answer and the sentences that are
        supposed to answer it.

        Keep a question only if ALL of these are true:
        1. The marked answer is correct according to the transcript, and the evidence text (one to three sentences)
           really states it. If the answer only appears in a sentence outside the evidence, reject it.
        2. Exactly one option is correct; no other option could also be defended.
        3. It checks something that matters for understanding the video, not trivia.
        4. It cannot be answered by common sense or general knowledge without listening.
        5. It is clear, not a trick, does not contain its own answer, and its wording suits the student level below
           (a beginner must be able to read it). The quiz deliberately mixes easy, medium and hard questions around the
           level, so do not reject a question only because it is somewhat easier or harder than the level.
        6. The question and all its options are written in English (reject any that are in Vietnamese).

        Answer with one JSON object and nothing else, one item per question in the same order:
        {"reviews": [{"questionId": string, "keep": true or false, "reason": short English reason}, ...]}
        """;
}
