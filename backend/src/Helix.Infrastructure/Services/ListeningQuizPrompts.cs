using Helix.Application.Features.AiPractice.Common;

namespace Helix.Infrastructure.Services;

/// <summary>Instructions for writing and reviewing listening questions from a video transcript.</summary>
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
              "reworded, and do not use the same sentence again for the same kind of question. Prefer other key points " +
              "and other sentences of the video; if you must use the same point, ask about a different detail or from a " +
              "different angle:\n" + string.Join("\n", avoidQuestions.Select(q => $"- {q}")) + "\n";

    /// <summary>What questions should look like for a level, so a beginner and an advanced student get different quizzes.</summary>
    internal static string LevelGuidance(string cefrLevel) => cefrLevel switch
    {
        "A1" or "A2" => """
            Level guidance (beginner): ask only about things the speakers say clearly and directly: the main topic,
            simple facts, likes and dislikes, what someone did or will do. No inference. Use very short questions and
            options with common everyday English words (A1-A2 vocabulary; still English, never Vietnamese) and simple
            present or past tense. For the kinds about exact words, pick common words said clearly and slowly, and
            short sentences.
            """,
        "B1" => """
            Level guidance (intermediate): ask about the main idea, key facts, reasons and results, and examples the
            speakers give. A little simple inference is fine when the transcript makes it clear. Use plain B1 English
            in questions and options. For the kinds about exact words, pick useful words that carry meaning.
            """,
        _ => """
            Level guidance (upper-intermediate to advanced): go beyond facts. Include questions about the speaker's
            opinion or attitude, why something happens, what an example is meant to show, how two ideas are connected,
            and what the speaker implies. Wrong options should be close misunderstandings that need careful listening
            to rule out. Use natural B2-C1 English. For the kinds about exact words, pick words that are easy to
            mishear at natural speed (linked or reduced sounds, similar-sounding words).
            """
    };

    /// <summary>
    /// The difficulty mix drawn for this quiz. Difficulty is relative to the student's level, so "hard" for a beginner is still
    /// beginner English, just a step beyond the plainest fact.
    /// </summary>
    internal static string DifficultySection(ListeningDifficultyMix mix) => $"""
        Difficulty mix: of the {mix.Total} questions, write {mix.Easy} easy, {mix.Medium} medium and {mix.Hard} hard (write none of a kind whose number is 0).
        Difficulty is relative to the student level above, never beyond it in vocabulary:
        - easy: one fact or idea the speaker states plainly in a single sentence, or a common word said clearly;
        - medium: a reason, result or example, said in one or two sentences, with a plausible wrong option, or a word that
          is a little harder to catch;
        - hard: needs the student to connect two or three consecutive sentences or catch a detail, with wrong options that are
          close misunderstandings, or words said fast or easy to mishear; still fully answered by the evidence sentences,
          never a trick.
        Mix the difficulties in random order along the video; do not put the easy ones first.
        """;

    /// <summary>The kinds drawn for this quiz.</summary>
    internal static string KindSection(ListeningKindMix kinds) => $"""
        Kinds: of the {kinds.Total} questions, write {kinds.MultipleChoice} multiple_choice, {kinds.WordChoice} word_choice,
        {kinds.GapFill} gap_fill, {kinds.Dictation} dictation and {kinds.Order} order (write none of a kind whose number is 0).
        Mix the kinds along the video.
        """;

    internal const string GeneratePrompt = """
        You write listening questions for a Vietnamese learner of English about a YouTube video. You get only its
        transcript, split into numbered sentences with the time they are said, like [s12 1:05]. The video pauses after
        the last evidence sentence of each question, so the student answers right after hearing it. Pitch the questions
        at the student level given below.

        First find the key points of the video: its main message, the important facts, reasons, results, examples and
        the speaker's opinions. Then write the questions, of these kinds:

        1. multiple_choice: understanding what is meant.
           - "question": a question in English; "options": exactly 4 short options, exactly one correct; "correctIndex":
             the 0-based position of the correct option.
           - It checks something that matters for the video's message, can only be answered by listening (common sense
             or general knowledge is not enough), and has exactly one answer a careful listener cannot argue with.
           - Its answer is said IN the evidence sentences: one sentence, or two or three CONSECUTIVE sentences.
           - Wrong options use ideas from the video or close misunderstandings of it, but are clearly wrong.
           - Include one or two multiple_choice questions about the main idea when you write any.
        2. word_choice: hearing the exact word.
           - Evidence: exactly ONE sentence. "options": exactly 4 single words (or very short phrases of at most 3 words);
             the correct one is said word for word in that sentence; the other 3 SOUND SIMILAR to it but are NOT in the
             sentence (thirteen / thirty / thirsty / thirty-three, live / leave / leaf / lived, can / can't / come / cat).
             "correctIndex": the position of the correct one. The student sees the sentence with that word blanked.
           - Pick a word that carries meaning, not "the" or "a". "question" may be "".
        3. gap_fill: typing the exact words.
           - Evidence: exactly ONE sentence of at least 4 words. "answerWords": 1 or 2 words copied exactly from that
             sentence, in the order they are said; the student sees the sentence with them blanked and types them.
           - Each is a single word that carries meaning (a noun, verb, adjective, adverb or number), at least 3 letters,
             never a name said once, a contraction like "don't", or "the", "and", "of". Use 1 word at beginner level.
           - "options": []; "correctIndex": -1; "question" may be "".
        4. dictation: typing a whole short sentence.
           - Evidence: exactly ONE sentence of 4 to 15 words that is clear, complete and useful to remember, said
             clearly. No sentence that is mostly names, numbers or filler ("you know", "um").
           - "options": []; "correctIndex": -1; "question" may be "".
        5. order: following the sequence of what is said.
           - Evidence: exactly THREE consecutive sentences, each saying something different.
           - "options": exactly 3 short statements in English, each a PARAPHRASE (not a copy) of a different one of the
             three sentences. "optionSentenceIds": for each option, in the same order as the options, the id of the
             sentence it restates. The student puts the statements in the order they are said.
           - "correctIndex": -1; "question" may be "".

        For every kind:
        - Put the evidence sentence ids (for example ["s12", "s13"]) in evidenceSentenceIds, in video order, never
          skipping one in the middle. The video pauses after the LAST evidence sentence, so do not add sentences that
          come after the answer has been given.
        - Spread the questions evenly over the whole video. Each question uses different evidence sentences. Keep them
          in video order.
        - Language: "question", every option and every answer word MUST be in English, at every level: this is English
          listening practice, so never translate them. Only "explanation" is in Vietnamese.
        - explanation: one or two short sentences in Vietnamese: why the answer is right (multiple_choice, order), or
          what the word or sentence means and what makes it easy to mishear (word_choice, gap_fill, dictation).

        Never write:
        - trivia: an exact number or date that does not matter, a name said once in passing, or how something was
          worded (except that word_choice, gap_fill and dictation are about the exact words, on purpose);
        - true/false questions, trick questions, double negatives, or "Which is NOT ..." questions;
        - questions whose answer is in the question itself, or that give away a later answer;
        - questions about the title, the speaker's appearance, music or anything not said.

        Answer with one JSON object and nothing else:
        {"questions": [{"kind": "multiple_choice" | "word_choice" | "gap_fill" | "dictation" | "order",
          "question": string, "options": [string, ...], "correctIndex": number, "evidenceSentenceIds": [string, ...],
          "answerWords": [string, ...], "optionSentenceIds": [string, ...], "explanation": string}, ...]}
        Leave "answerWords" and "optionSentenceIds" as [] for the kinds that do not use them.
        """;

    internal const string ReviewPrompt = """
        You are a strict reviewer of listening questions for a Vietnamese learner of English. You get a video transcript
        and questions written about it, each with its kind, its marked answer and the evidence sentences it is about.

        Keep a multiple_choice question only if ALL of these are true:
        1. The marked answer is correct according to the transcript, and the evidence text (one to three sentences)
           really states it. If the answer only appears in a sentence outside the evidence, reject it.
        2. Exactly one option is correct; no other option could also be defended.
        3. It checks something that matters for understanding the video, not trivia.
        4. It cannot be answered by common sense or general knowledge without listening.
        5. It is clear, not a trick, and does not contain its own answer.

        Keep a word_choice question only if the marked word is what is said in the gap, the other options sound similar
        enough to be a real listening test but none of them fits the gap as well as the marked word, and the word carries
        meaning.

        Keep a gap_fill question only if the missing words carry meaning, can be caught by a careful listener at this
        level, and are not names or words only a specialist would know how to spell.

        Keep a dictation question only if the sentence is clear, complete, worth remembering, not mostly names or
        numbers, and fair to type at this level.

        Keep an order question only if the three statements each restate a different evidence sentence correctly, the
        marked order is the order they are said in, and the statements are paraphrases rather than copies.

        For every kind: the wording must suit the student level below (a beginner must be able to read it), and the
        question, options and words must be in English (reject any that are in Vietnamese). The quiz deliberately mixes
        easy, medium and hard questions around the level, so do not reject a question only because it is somewhat easier
        or harder than the level.

        Answer with one JSON object and nothing else, one item per question in the same order:
        {"reviews": [{"questionId": string, "keep": true or false, "reason": short English reason}, ...]}
        """;
}
