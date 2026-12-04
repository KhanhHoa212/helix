using Helix.Application.Features.QuestionCatalog.DTOs;

namespace Helix.SelfStudyAiGate;

/// <summary>Cases with known answers, run before spending any quota: a gate that judges wrongly would make the numbers useless.</summary>
public static class SelfCheck
{
    public static int Run()
    {
        var failures = new List<string>();
        void Expect(bool holds, string what)
        {
            if (!holds) failures.Add(what);
        }

        WrittenQuestion Good(string rationale = "Chủ ngữ là ngôi thứ ba số ít nên động từ thêm s.", string correct = "goes") =>
            new("She ___ to school every day.", ["go", "goes", "going", "gone"], correct, "Present simple", rationale, "");

        // Shuffling keeps the answer key on the same text, and the positions are really mixed.
        var positions = new HashSet<string>();
        var random = new Random(1);
        for (var i = 0; i < 40; i++)
        {
            var candidate = Candidate.From(i, "Grammar", "A1", 1, Good(), random);
            Expect(candidate.Options.Single(o => o.Key == candidate.CorrectKey).Content == "goes", "the key moved off the right text");
            Expect(candidate.WriterAnswerPosition == 1, "the writer's position was not kept");
            Expect(candidate.Options.Select(o => o.Key).SequenceEqual(["A", "B", "C", "D"]), "keys are not A to D in order");
            positions.Add(candidate.CorrectKey!);
        }
        Expect(positions.Count == 4, "the right answer never reaches some positions");

        string[] Problems(WrittenQuestion written) =>
            Gate.Structure(Candidate.From(1, "Grammar", "A1", 1, written, new Random(2))).ToArray();
        Expect(Problems(Good()).Length == 0, "a good question was refused: " + string.Join("; ", Problems(Good())));
        Expect(Problems(Good(correct: "went")).Any(p => p.Contains("correct answer")), "a key outside the options passed");
        Expect(Problems(Good("Đáp án B đúng vì chủ ngữ số ít.")).Any(p => p.Contains("letter")), "a letter in the explanation passed");
        Expect(Problems(Good("Chọn phương án là (C) vì chủ ngữ số ít.")).Any(p => p.Contains("letter")), "a bracketed letter passed");
        Expect(!Problems(Good("Đáp án đúng là 'goes' vì chủ ngữ số ít.")).Any(), "naming the answer by its words was refused");
        Expect(Problems(Good("She is third person singular.")).Any(p => p.Contains("Vietnamese")), "an English explanation passed");
        Expect(Problems(new("She ___.", ["go", "Go ", "going", "gone"], "going", "L", "Vì chủ ngữ số ít nên đúng.", ""))
            .Any(p => p.Contains("same")), "two equal options passed");
        Expect(Problems(new("She ___.", ["go", "goes", "going"], "goes", "L", "Vì chủ ngữ số ít nên đúng.", ""))
            .Any(p => p.Contains("four")), "three options passed");

        Candidate Judged(params (string Code, string? Evidence)[] findings)
        {
            var candidate = Candidate.From(7, "Grammar", "A2", 1, Good(), new Random(3));
            Gate.Judge(candidate, findings
                .Select(f => new CatalogQualityFinding(f.Code, "warning", "m", f.Evidence, "questions.7.targetCefr")).ToList());
            return candidate;
        }
        Expect(Judged().Passed, "no finding did not pass");
        foreach (var code in new[] { "AI_AMBIGUOUS_QUESTION", "AI_ANSWER_DISAGREEMENT", "AI_EXPLANATION_UNSUPPORTED", "AI_CLASSIFICATION_MISMATCH", "AI_SOMETHING_NEW" })
            Expect(!Judged((code, null)).Passed, $"{code} passed");
        Expect(Judged(("AI_LEVEL_DIFFERENCE", "B1")).Passed, "one level of difference was refused");
        Expect(Judged(("AI_LEVEL_DIFFERENCE", "A1")).Passed, "one level below was refused");
        Expect(Judged(("AI_LEVEL_DIFFERENCE", "Pre-A1")).Passed == false, "two levels below passed");
        Expect(!Judged(("AI_LEVEL_DIFFERENCE", "B2")).Passed, "two levels above passed");
        Expect(!Judged(("AI_LEVEL_DIFFERENCE", "A2-B1")).Passed, "an unreadable level passed");
        // A finding of question 71 must not touch question 7.
        var other = Candidate.From(7, "Grammar", "A2", 1, Good(), new Random(3));
        Gate.Judge(other, [new("AI_AMBIGUOUS_QUESTION", "warning", "m", null, "questions.71")]);
        Expect(other.Passed, "a finding of another question was applied");

        // The bare-list workaround touches only a bare list the reviewer would have asked for under a name.
        static string Reply(string text) => System.Text.Json.JsonSerializer.Serialize(new
        {
            candidates = new[] { new { content = new { parts = new[] { new { text } } }, finishReason = "STOP" } },
        });
        static string? Text(string? body) => body is null ? null : System.Text.Json.Nodes.JsonNode.Parse(body)!
            ["candidates"]![0]!["content"]!["parts"]![0]!["text"]!.GetValue<string>();
        Expect(Text(MeteringHandler.Rewrapped(Reply("""[{"questionId":1,"answerOptionKeys":["A"]}]""")))
            == """{"solutions":[{"questionId":1,"answerOptionKeys":["A"]}]}""", "a bare list of solutions was not named");
        Expect(Text(MeteringHandler.Rewrapped(Reply("""[{"questionId":1,"explanationSupported":false}]""")))
            == """{"checks":[{"questionId":1,"explanationSupported":false}]}""", "a bare list of checks was not named");
        foreach (var untouched in new[] { """{"solutions":[]}""", "[]", "[1]", """[{"questionId":1}]""", "not json" })
            Expect(MeteringHandler.Rewrapped(Reply(untouched)) is null, $"the workaround rewrote {untouched}");

        foreach (var failure in failures.Distinct()) Console.WriteLine("FAIL " + failure);
        Console.WriteLine(failures.Count == 0 ? "PASS: the gate judges every known case as expected." : "FAILED");
        return failures.Count == 0 ? 0 : 1;
    }
}
