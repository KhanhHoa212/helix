using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

/// <summary>
/// The text the Gemini service sends for the two practice generators, pinned. The expected texts below were recorded from the code as it was
/// before the prompt building moved into <c>PracticePrompts</c>, so moving it (and any later change) cannot alter what Gemini is asked without
/// this test saying so. Line endings are compared as line feeds: the recorded text came from a file with Windows line endings.
/// </summary>
public class PracticePromptGoldenTests
{
    private static string Lf(string text) => text.Replace("\r\n", "\n");

    private static readonly Dictionary<string, string> Golden = new()
    {
        ["default-level-no-state|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level: not measured yet - start with easy tasks and adjust to the student's answers
            - Provisional placement evidence: No structured adaptive-placement evidence is available.
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
            - Target Weak Skill: Grammar
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["measured-level-no-state|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level: B1 (Intermediate)
            - Provisional placement evidence: No structured adaptive-placement evidence is available.
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
            - Target Weak Skill: Grammar & Vocabulary
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["measured-level-no-state|mistake"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Generate exactly 5 multiple-choice workout questions targeted at these student mistakes:
            - Student level: B1 (Intermediate)
            - Provisional placement evidence: No structured adaptive-placement evidence is available.
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
            - Practice Mode: direct_errors (Create questions directly testing the student's ability to spot and fix their exact past mistakes.)
            - Target Mistakes to address:
            - [ID: m1] Rule: be-verb-misuse (Grammar). Student said: "I am agree" -> Correct: "I agree". Note: Do not use 'am' before the verb 'agree'.
            - [ID: m2] Rule: collocation-photo (Vocabulary). Student said: "make a photo" -> Correct: "take a photo". Note: The verb that goes with 'photo' is 'take'.

            Rules:
            1. Return exactly 5 questions.
            2. Each question has:
               - id: a unique string like "q_1", "q_2", etc.
               - mistakeId: the exact [ID: ...] from the target mistake this question addresses (or null if it's a general question).
               - grammarRuleTag: the relevant rule slug (e.g. "past-simple-irregular").
               - skillAreaName: e.g. "Grammar" or "Vocabulary" or "Speaking".
               - type: "SingleChoice".
               - prompt: the question prompt (e.g. "Choose the correct sentence to complete the sentence: ...").
               - options: array of 4 options with id "A", "B", "C", "D" and content string.
               - acceptedAnswers: array with the 1 correct option id like ["A"].
               - explanation: a warm, clear explanation of why the correct option is right.
            """,
        ["no-state-with-placement-evidence|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level: not measured yet - start with easy tasks and adjust to the student's answers
            - Provisional placement evidence: {"EstimationStatus":"Provisional","MethodVersion":"adaptive-placement-rule-v3","meaning":"Provisional question-level evidence; never reuse protected Placement content for practice.","currentLevel":null,"newestResultNotYetConfirmed":false,"skills":[{"SkillCode":"Grammar","Count":10,"SupportedQuestionLevel":"B2","Bands":[{"Level":"B2","Count":4,"Earned":3,"Maximum":4}]}]}
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
            - Target Weak Skill: Reading
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["no-state-with-placement-evidence|mistake"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Generate exactly 5 multiple-choice workout questions targeted at these student mistakes:
            - Student level: not measured yet - start with easy tasks and adjust to the student's answers
            - Provisional placement evidence: {"EstimationStatus":"Provisional","MethodVersion":"adaptive-placement-rule-v3","meaning":"Provisional question-level evidence; never reuse protected Placement content for practice.","currentLevel":null,"newestResultNotYetConfirmed":false,"skills":[{"SkillCode":"Grammar","Count":10,"SupportedQuestionLevel":"B2","Bands":[{"Level":"B2","Count":4,"Earned":3,"Maximum":4}]}]}
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
            - Practice Mode: similar_patterns (Create fresh, new questions that test the same grammar/vocabulary rules (grammarRuleTag) in new everyday contexts.)
            - Target Mistakes to address:
            - [ID: m1] Rule: be-verb-misuse (Grammar). Student said: "I am agree" -> Correct: "I agree". Note: Do not use 'am' before the verb 'agree'.
            - [ID: m2] Rule: collocation-photo (Vocabulary). Student said: "make a photo" -> Correct: "take a photo". Note: The verb that goes with 'photo' is 'take'.

            Rules:
            1. Return exactly 5 questions.
            2. Each question has:
               - id: a unique string like "q_1", "q_2", etc.
               - mistakeId: the exact [ID: ...] from the target mistake this question addresses (or null if it's a general question).
               - grammarRuleTag: the relevant rule slug (e.g. "past-simple-irregular").
               - skillAreaName: e.g. "Grammar" or "Vocabulary" or "Speaking".
               - type: "SingleChoice".
               - prompt: the question prompt (e.g. "Choose the correct sentence to complete the sentence: ...").
               - options: array of 4 options with id "A", "B", "C", "D" and content string.
               - acceptedAnswers: array with the 1 correct option id like ["A"].
               - explanation: a warm, clear explanation of why the correct option is right.
            """,
        ["state-grammar-measured|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              Grammar: B2 (question level, measured 2026-11-18)
              Other skills with a measured level: Reading C1
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Target Weak Skill: Grammar
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["state-grammar-measured|mistake"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Generate exactly 5 multiple-choice workout questions targeted at these student mistakes:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              Grammar: B2 (question level, measured 2026-11-18)
              Vocabulary: not measured yet - start with easy tasks and adjust to the student's answers
              Other skills with a measured level: Reading C1
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Practice Mode: adaptive_mix (Combine both: 2-3 questions directly reviewing the student's mistakes and 2-3 questions testing similar patterns in new situations.)
            - Target Mistakes to address:
            - [ID: m1] Rule: be-verb-misuse (Grammar). Student said: "I am agree" -> Correct: "I agree". Note: Do not use 'am' before the verb 'agree'.
            - [ID: m2] Rule: collocation-photo (Vocabulary). Student said: "make a photo" -> Correct: "take a photo". Note: The verb that goes with 'photo' is 'take'.

            Rules:
            1. Return exactly 5 questions.
            2. Each question has:
               - id: a unique string like "q_1", "q_2", etc.
               - mistakeId: the exact [ID: ...] from the target mistake this question addresses (or null if it's a general question).
               - grammarRuleTag: the relevant rule slug (e.g. "past-simple-irregular").
               - skillAreaName: e.g. "Grammar" or "Vocabulary" or "Speaking".
               - type: "SingleChoice".
               - prompt: the question prompt (e.g. "Choose the correct sentence to complete the sentence: ...").
               - options: array of 4 options with id "A", "B", "C", "D" and content string.
               - acceptedAnswers: array with the 1 correct option id like ["A"].
               - explanation: a warm, clear explanation of why the correct option is right.
            """,
        ["state-combined-target|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              Grammar: B2 (question level, measured 2026-11-18)
              Vocabulary: not measured yet - start with easy tasks and adjust to the student's answers
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Target Weak Skill: Grammar & Vocabulary
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["state-held-level|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              Vocabulary: B1 (question level, measured 2026-11-18)
              Other skills with a measured level: Grammar B2
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Target Weak Skill: Vocabulary
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["state-held-level|mistake"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Generate exactly 5 multiple-choice workout questions targeted at these student mistakes:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              Grammar: B2 (question level, measured 2026-11-18); the newest result (B1) was lower and is not confirmed yet, so do not assume a lower level
              Vocabulary: B1 (question level, measured 2026-11-18)
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Practice Mode: direct_errors (Create questions directly testing the student's ability to spot and fix their exact past mistakes.)
            - Target Mistakes to address:
            - [ID: m1] Rule: be-verb-misuse (Grammar). Student said: "I am agree" -> Correct: "I agree". Note: Do not use 'am' before the verb 'agree'.
            - [ID: m2] Rule: collocation-photo (Vocabulary). Student said: "make a photo" -> Correct: "take a photo". Note: The verb that goes with 'photo' is 'take'.

            Rules:
            1. Return exactly 5 questions.
            2. Each question has:
               - id: a unique string like "q_1", "q_2", etc.
               - mistakeId: the exact [ID: ...] from the target mistake this question addresses (or null if it's a general question).
               - grammarRuleTag: the relevant rule slug (e.g. "past-simple-irregular").
               - skillAreaName: e.g. "Grammar" or "Vocabulary" or "Speaking".
               - type: "SingleChoice".
               - prompt: the question prompt (e.g. "Choose the correct sentence to complete the sentence: ...").
               - options: array of 4 options with id "A", "B", "C", "D" and content string.
               - acceptedAnswers: array with the 1 correct option id like ["A"].
               - explanation: a warm, clear explanation of why the correct option is right.
            """,
        ["state-unknown-skill|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              The skill of this task: not measured yet - start with easy tasks and adjust to the student's answers
              Other skills with a measured level: Grammar B2
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Target Weak Skill: Cooking
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
        ["state-empty|skill"] = """
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level by skill (provisional question-level estimates from the student's own placement tests, not certified CEFR levels):
              Reading: not measured yet - start with easy tasks and adjust to the student's answers
            Use these levels only for the skills they name. Do not infer Speaking, Pronunciation or Writing ability from them,
            and do not treat them as a certified overall level.
            - Target Weak Skill: Reading
            - Student Interests/Goals: Travel, Everyday conversation
            - Recurring Mistakes to target: Past tense; Articles

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """,
    };

    private static async Task<string> SentAsync(Func<GeminiPersonalizationService, Task> call)
    {
        string? body = null;
        var handler = new Responder(request =>
        {
            body = request.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"candidates":[{"content":{"parts":[{"text":"[]"}]}}]}""", Encoding.UTF8, "application/json") };
        });
        var service = new GeminiPersonalizationService(new HttpClient(handler),
            Options.Create(new GeminiOptions { ApiKey = "test-key", Model = "gemini-2.5-flash" }), NullLogger<GeminiPersonalizationService>.Instance);
        try { await call(service); }
        catch (Exception) { /* the reply is empty on purpose: only the request is looked at */ }
        using var json = JsonDocument.Parse(body!);
        return json.RootElement.GetProperty("system_instruction").GetProperty("parts")[0].GetProperty("text").GetString()!;
    }

    private sealed class Responder(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => Task.FromResult(respond(request));
    }

    public static IEnumerable<object[]> Cases() =>
        PracticePromptScenarios.All.SelectMany(s => new[] { "skill", "mistake" }
            .Where(kind => kind == "skill" || s.WithMistakes).Select(kind => new object[] { s.Name, kind }));

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task GeminiPrompt_IsTheOneRecordedBeforeThePromptsWereMoved(string scenario, string kind)
    {
        var s = PracticePromptScenarios.All.Single(x => x.Name == scenario);

        var prompt = kind == "skill"
            ? await SentAsync(service => service.GenerateSkillWorkoutAsync(s.Student, s.TargetSkill))
            : await SentAsync(service => service.GenerateMistakeWorkoutAsync(s.Student, s.Mode, PracticePromptScenarios.Mistakes));

        Assert.Equal(Lf(Golden[scenario + "|" + kind]), Lf(prompt));
    }

    [Fact]
    public void EveryScenarioHasItsRecordedText() =>
        Assert.Equal(Cases().Select(c => c[0] + "|" + c[1]).Order(), Golden.Keys.Order());
}
