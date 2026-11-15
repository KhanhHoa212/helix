using System.IO.Compression;
using System.Text;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Infrastructure.Services;
using Moq;

namespace Helix.UnitTests.Features.Exercises;

public class WordExerciseTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Extract_EmbeddedImage_PreservesPrivateEvidenceAndNeverFetchesExternalImages(bool external)
    {
        using var source = Doc("<w:p><w:r><w:t>Question with a picture</w:t><w:drawing xmlns:a='http://schemas.openxmlformats.org/drawingml/2006/main' xmlns:r='http://schemas.openxmlformats.org/officeDocument/2006/relationships'><a:blip r:embed='image1'/></w:drawing></w:r></w:p>", types: Types);
        using (var zip = new ZipArchive(source, ZipArchiveMode.Update, true))
        {
            using (var writer = new StreamWriter(zip.CreateEntry("word/_rels/document.xml.rels").Open()))
                writer.Write($"<Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='image1' Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/image' Target='{(external ? "https://external.invalid/picture.png" : "media/picture.png")}' {(external ? "TargetMode='External'" : "")}/></Relationships>");
            using var image = zip.CreateEntry("word/media/picture.png").Open();
            image.Write(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1cAAAAASUVORK5CYII="));
        }
        source.Position = 0;
        var storage = new Mock<Helix.Application.Contracts.Services.IFileStorageService>();
        storage.Setup(x => x.DownloadFileAsync("source.docx", It.IsAny<CancellationToken>())).ReturnsAsync(source);
        storage.Setup(x => x.UploadFileAsync(It.IsAny<Stream>(), "picture.png", "image/png", It.IsAny<CancellationToken>())).ReturnsAsync("private/image.png");
        var pages = await new LocalExerciseWordService(storage.Object).ExtractAsync("source.docx", default);
        Assert.Equal("docx-manual", pages[0].Method);
        Assert.Equal(external ? 1 : 2, pages.Count);
        if (!external) { Assert.Equal("docx-image", pages[1].Method); Assert.Equal("private/image.png", pages[1].ImageKey); }
        storage.Verify(x => x.UploadFileAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), external ? Times.Never : Times.Once);
        storage.Verify(x => x.DownloadFileAsync(It.Is<string>(key => key != "source.docx"), It.IsAny<CancellationToken>()), Times.Never);
    }

    private const string W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private const string Types = """
        <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>
        """;
    private static string P(string text) => $"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>";
    private static string ListP(int id, string text) => $"<w:p><w:pPr><w:numPr><w:ilvl w:val='0'/><w:numId w:val='{id}'/></w:numPr></w:pPr><w:r><w:t>{text}</w:t></w:r></w:p>";
    private static MemoryStream Doc(string body, string? numbering = null, string? extraName = null, string? types = Types, string? styles = null)
    {
        var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, true))
        {
            void Add(string path, string text) { using var writer = new StreamWriter(zip.CreateEntry(path).Open(), Encoding.UTF8); writer.Write(text); }
            Add("[Content_Types].xml", types ?? "<Types/>");
            Add("word/document.xml", $"<w:document xmlns:w='{W}'><w:body>{body}</w:body></w:document>");
            if (numbering is not null) Add("word/numbering.xml", numbering);
            if (extraName is not null) Add(extraName, "x");
            if (styles is not null) Add("word/styles.xml", styles);
        }
        stream.Position = 0;
        return stream;
    }
    private static string Numbering(string format = "upperLetter", int start = 1) => $"""
        <w:numbering xmlns:w="{W}">
        <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="{start}"/><w:numFmt w:val="{format}"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
        <w:num w:numId="2"><w:abstractNumId w:val="0"/></w:num>
        </w:numbering>
        """;
    private static ExerciseDraftDto Parse(params string[] text) => WordExerciseParser.Suggest(WordExerciseParser.Sections(text));

    private static string Cell(string value) => $"<w:tc>{P(value)}</w:tc>";
    private static string Row(params string[] values) => "<w:tr>" + string.Concat(values.Select(Cell)) + "</w:tr>";
    private static string Table(params string[] rows) => "<w:tbl>" + string.Concat(rows) + "</w:tbl>";
    private static string HopeTaskBody(string? firstPassage = null, string? thirdChoices = null,
        string? thirdKey = null, string? fifthChoices = null)
    {
        var blankTable = Table(Enumerable.Range(1, 5)
            .Select(_ => Row("", "first", "second", "third", "fourth")).ToArray());
        var passage = firstPassage ?? "A story (1) ____ (2) ____ (3) ____ (4) ____ (5) ____";
        var statements = string.Concat(Enumerable.Range(1, 5).Select(i => P($"Sentence {i}")));
        var choices = P("a-b-c-d-e") + P("b-a-c-d-e") + P("c-a-b-d-e") + P("d-a-b-c-e");
        return P("TASK 1") + P(passage) + blankTable +
            P("TASK 2") + P("A note (1) ____ (2) ____ (3) ____ (4) ____ (5) ____") + blankTable +
            P("TASK 3") + statements + (thirdChoices ?? choices) +
            P("TASK 4") + statements + choices +
            P("TASK 5") + P("Reading passage") + Table(Row("Which word?"),
                fifthChoices ?? Row("one", "two", "three", "four")) +
            P("KEY") + P("TASK 1") + P("1. A2. B3. C4. D5. A") +
            P("TASK 2") + P("1. B2. C3. D4. A5. B") +
            (thirdKey ?? P("TASK 3") + P("A")) + P("TASK 4") + P("B") +
            P("TASK 5") + P("1. C");
    }

    [Fact]
    public void VerbForm_NumberedAndUnnumberedSections_PreserveMultiblankSentences()
    {
        var body = P("Exercise 1: Put the verbs into correct form") +
            P("1. She _____ (live) there before she _____ (move).") +
            P("2. He (not/wear) that before.") +
            P("Bài 1. Chia động từ ở trong ngoặc ở thì quá khứ tiếp diễn") +
            P("I lost my keys when I ________ (walk) home.") +
            P("It was raining while we ________ (have) dinner.");
        using var source = Doc(body);
        var paragraphs = LocalExerciseWordService.ReadParagraphs(source);
        Assert.True(VerbFormWordParser.IsWorksheet(paragraphs));
        var pages = VerbFormWordParser.Sections(paragraphs);
        var draft = VerbFormWordParser.Suggest(pages);
        Assert.Equal(2, pages.Count);
        Assert.Equal(4, draft.Questions.Count);
        Assert.Equal("FillBlank", draft.Questions[0].Kind);
        Assert.Contains("before she _____", draft.Questions[0].Prompt);
        Assert.Contains("not/wear", draft.Questions[1].Prompt);
        Assert.Equal(2, draft.Questions[2].SourcePage);
        Assert.All(draft.Questions, q => Assert.Empty(q.AcceptedAnswers));
    }

    [Fact]
    public void VerbForm_PrefaceBeforeHeading_IsPreservedAsQuestionContext()
    {
        using var source = Doc(P("Past perfect practice") + P("Read each sentence carefully.") +
            P("Exercise 1: Put the verbs into correct form") + P("1. She ____ (leave)."));

        var pages = LocalExerciseWordService.ReadPages(source);
        var question = Assert.Single(VerbFormWordParser.Suggest(pages).Questions);

        Assert.Contains("Past perfect practice", question.Context);
        Assert.Contains("Read each sentence carefully.", question.Context);
        Assert.Contains("Exercise 1", question.Context);
    }

    [Fact]
    public void VerbForm_QuestionBeforeFirstHeading_FallsBackToManualSource()
    {
        using var source = Doc(P("1. An earlier question ____ (go).") +
            P("Exercise 1: Put the verbs into correct form") + P("2. She ____ (leave)."));

        var page = Assert.Single(LocalExerciseWordService.ReadPages(source));

        Assert.Equal("docx-manual", page.Method);
        Assert.Contains("An earlier question", page.Text);
        Assert.Contains("She", page.Text);
    }

    [Fact]
    public void VerbForm_BareKeyHeading_RejectsAutomaticQuestions()
    {
        var pages = VerbFormWordParser.Sections([
            "Exercise 1: Put the verbs into correct form",
            "1. She ____ (leave).",
            "KEY",
            "1. had left"
        ]);

        Assert.Throws<InvalidDataException>(() => VerbFormWordParser.Suggest(pages));
    }

    [Fact]
    public void VerbForm_OptionalLocalCorpus_HasEverySourceSentence()
    {
        var path = Environment.GetEnvironmentVariable("HELIX_QKHT_DOCX");
        if (string.IsNullOrWhiteSpace(path)) return;
        using var source = File.OpenRead(path);
        var pages = LocalExerciseWordService.ReadPages(source);
        var draft = VerbFormWordParser.Suggest(pages);
        source.Position = 0;
        var paragraphs = LocalExerciseWordService.ReadParagraphs(source);
        Assert.Equal(6, pages.Count);
        Assert.Equal(75, draft.Questions.Count);
        Assert.All(draft.Questions, q => Assert.Equal("FillBlank", q.Kind));
        Assert.Contains(draft.Questions, q => q.Prompt.Contains("Julie", StringComparison.Ordinal));
        Assert.Contains(draft.Questions, q => q.Prompt.Contains("tommorrow", StringComparison.Ordinal));
        var represented = string.Join("\n", draft.Questions.Select(q => q.Prompt));
        foreach (var paragraph in paragraphs.Where(p => !pages.Any(s => s.Text.Split('\n')[0] == p)))
            Assert.Contains(paragraph, represented, StringComparison.Ordinal);
    }

    [Fact]
    public void HopeTask_FiveTasksAndPrivateKey_KeepSourceOrderAndUnderlinedReadingText()
    {
        var blankTable = Table(Enumerable.Range(1, 5)
            .Select(_ => Row("", "first", "second", "third", "fourth")).ToArray());
        var order = string.Concat(Enumerable.Range(1, 5).Select(i => P($"Sentence {i}"))) +
            P("a-b-c-d-e") + P("b-a-c-d-e") + P("c-a-b-d-e") + P("d-a-b-c-e");
        var reading = "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Which word is </w:t></w:r>" +
            "<w:r><w:rPr><w:u w:val='single'/></w:rPr><w:t>closest</w:t></w:r>" +
            "<w:r><w:t>?</w:t></w:r></w:p></w:tc></w:tr>" + Row("one", "two", "three", "four") + "</w:tbl>";
        var body = P("TASK 1: Fill the blanks") + P("A story (1) ____ (2) ____ (3) ____ (4) ____ (5) ____") + blankTable +
            P("TASK 2: Fill the blanks") + P("A note (1) ____ (2) ____ (3) ____ (4) ____ (5) ____") + blankTable +
            P("TASK 3: Order") + order + P("TASK 4: Order") + order +
            P("TASK 5: Read") + P("A reading passage") + reading +
            P("KEY") + P("TASK 1") + P("1. A2. B3. C4. D5. A") +
            P("TASK 2") + P("1. B2. C3. D4. A5. B") +
            P("TASK 3") + P("A") + P("TASK 4") + P("B") +
            P("TASK 5") + P("1. C");
        using var source = Doc(body);
        var pages = LocalExerciseWordService.ReadPages(source);
        var draft = HopeTaskWordParser.Suggest(pages);

        Assert.Equal(6, pages.Count);
        Assert.Equal(13, draft.Questions.Count);
        Assert.Equal(["A", "B", "C", "D", "A"], draft.Questions.Take(5).Select(q => q.AcceptedAnswers.Single()));
        Assert.Equal("C", draft.Questions.Last().AcceptedAnswers.Single());
        Assert.Contains("<u>closest</u>", draft.Questions.Last().Prompt);
        Assert.All(draft.Questions, q => Assert.False(q.Reviewed));
        Assert.DoesNotContain("KEY", draft.Questions.Last().Context);
        var publicJson = System.Text.Json.JsonSerializer.Serialize(draft.Questions.Select(ExerciseRules.ForStudent));
        Assert.DoesNotContain("AcceptedAnswers", publicJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("SourceAnswerEvidence", publicJson, StringComparison.OrdinalIgnoreCase);
        var full = ExerciseRules.Evaluate(draft.Questions,
            draft.Questions.Select(q => new ExerciseAnswerDto(q.Id, q.AcceptedAnswers.Single())).ToArray());
        Assert.Equal(draft.Questions.Count, full.EarnedPoints);
        Assert.Contains("  |  ", HopeTaskWordParser.ReadableSource(pages[0].Text));
        Assert.DoesNotContain(HopeTaskWordParser.TableRow, HopeTaskWordParser.ReadableSource(pages[0].Text));
    }

    [Fact]
    public void HopeTask_AutomaticLetteredChoices_RecoversLabelsFromWordNumbering()
    {
        var blank = P("A passage (1) ____ (2) ____ (3) ____ (4) ____ (5) ____") +
            string.Concat(Enumerable.Range(1, 5).Select(i =>
                P($"A. first {i}") + ListP(2, "second") + ListP(2, "third") + ListP(2, "fourth")));
        var order = string.Concat(Enumerable.Range(1, 5).Select(i => P($"Sentence {i}"))) +
            P("a-b-c-d-e") + P("b-a-c-d-e") + P("c-a-b-d-e") + P("d-a-b-c-e");
        var body = P("TASK 1") + blank + P("TASK 2") + blank + P("TASK 3") + order +
            P("TASK 4") + order + P("TASK 5") + P("Reading") +
            Table(Row("A question?"), Row("one", "two", "three", "four")) +
            P("KEY") + P("TASK 1") + P("1. A2. B3. C4. D5. A") +
            P("TASK 2") + P("1. A2. B3. C4. D5. A") + P("TASK 3") + P("A") +
            P("TASK 4") + P("B") + P("TASK 5") + P("1. C");
        using var source = Doc(body, Numbering(start: 2));
        var pages = LocalExerciseWordService.ReadPages(source);
        Assert.Contains("B. second", pages[0].Text);
        // A single list continues beyond D, so source numbering is genuinely
        // inconsistent and import must reject rather than invent restart labels.
        Assert.Throws<WordExerciseFormatException>(() => HopeTaskWordParser.Suggest(pages));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void HopeTask_DuplicateOrderingKey_RejectsInsteadOfOverwriting(bool keyInHeading)
    {
        var thirdKey = keyInHeading ? P("TASK 3 A") + P("B") : P("TASK 3") + P("A") + P("B");
        using var source = Doc(HopeTaskBody(thirdKey: thirdKey));

        Assert.Throws<WordExerciseFormatException>(() =>
            HopeTaskWordParser.Suggest(LocalExerciseWordService.ReadPages(source)));
    }

    [Fact]
    public void HopeTask_RepeatedNumberedBlank_RejectsInsteadOfDroppingSourceBlank()
    {
        using var source = Doc(HopeTaskBody(firstPassage:
            "A story (1) ____ (1) ____ (2) ____ (3) ____ (4) ____ (5) ____"));

        Assert.Throws<WordExerciseFormatException>(() =>
            HopeTaskWordParser.Suggest(LocalExerciseWordService.ReadPages(source)));
    }

    [Fact]
    public void HopeTask_OrderedChoiceLabels_MapKeysToTheMatchingOptions()
    {
        var choices = P("A. a-b-c-d-e") + P("B. b-a-c-d-e") + P("C. c-a-b-d-e") + P("D. d-a-b-c-e");
        using var source = Doc(HopeTaskBody(thirdChoices: choices));

        var question = HopeTaskWordParser.Suggest(LocalExerciseWordService.ReadPages(source))
            .Questions.Single(q => q.Id == "t3q1");

        Assert.Equal(["a-b-c-d-e", "b-a-c-d-e", "c-a-b-d-e", "d-a-b-c-e"],
            question.Options.Select(option => option.Text));
        Assert.Equal(["A"], question.AcceptedAnswers);
    }

    [Fact]
    public void HopeTask_ReorderedChoiceLabels_RejectsInsteadOfMisgrading()
    {
        var choices = P("B. a-b-c-d-e") + P("A. b-a-c-d-e") + P("C. c-a-b-d-e") + P("D. d-a-b-c-e");
        using var source = Doc(HopeTaskBody(thirdChoices: choices));

        Assert.Throws<WordExerciseFormatException>(() =>
            HopeTaskWordParser.Suggest(LocalExerciseWordService.ReadPages(source)));
    }

    [Fact]
    public void HopeTask_ReadingTableChoiceLabels_AreNotIncludedInStudentOptionText()
    {
        using var source = Doc(HopeTaskBody(fifthChoices: Row("A. one", "B. two", "C. three", "D. four")));

        var question = HopeTaskWordParser.Suggest(LocalExerciseWordService.ReadPages(source))
            .Questions.Single(q => q.Id == "t5q1");

        Assert.Equal(["one", "two", "three", "four"], question.Options.Select(option => option.Text));
        Assert.Equal(["C"], question.AcceptedAnswers);
    }

    [Fact]
    public void HopeTask_ReorderedReadingTableLabels_RejectsInsteadOfMisgrading()
    {
        using var source = Doc(HopeTaskBody(fifthChoices: Row("B. one", "A. two", "C. three", "D. four")));

        Assert.Throws<WordExerciseFormatException>(() =>
            HopeTaskWordParser.Suggest(LocalExerciseWordService.ReadPages(source)));
    }

    [Fact]
    public void Read_AutomaticChoiceLabelWithHighlightedText_DetectsHopeAnswerAndPreservesLabels()
    {
        using var source = Doc(P("Question 13: Order the dialogue.") +
            "<w:p><w:pPr><w:numPr><w:ilvl w:val='0'/><w:numId w:val='1'/></w:numPr></w:pPr>" +
            "<w:r><w:rPr><w:highlight w:val='cyan'/></w:rPr><w:t>b-a-c</w:t></w:r>" +
            "<w:r><w:tab/><w:t>B. a-b-c C. c-b-a D. b-c-a</w:t></w:r></w:p>", Numbering());
        var question = Assert.Single(WordExerciseParser.Suggest(
            WordExerciseParser.Sections(LocalExerciseWordService.ReadParagraphs(source))).Questions);
        Assert.Equal(["A"], question.AcceptedAnswers);
        Assert.Equal(["A", "B", "C", "D"], question.Options.Select(o => o.Id));
        Assert.Equal("b-a-c", question.Options[0].Text);
        Assert.False(question.Reviewed);
    }

    [Theory]
    [InlineData("", "<u>important</u>")]
    [InlineData("<w:u w:val='none'/>", "important")]
    public void Read_CharacterStyleInheritance_PreservesUnderlineAndDirectOverride(string direct, string expected)
    {
        using var doc = Doc($"<w:p><w:r><w:rPr><w:rStyle w:val='Child'/>{direct}</w:rPr><w:t>important</w:t></w:r></w:p>",
            styles: $"<w:styles xmlns:w='{W}'><w:style w:styleId='Child'><w:basedOn w:val='Parent'/></w:style><w:style w:styleId='Parent'><w:rPr><w:u w:val='single'/></w:rPr></w:style></w:styles>");
        Assert.Equal(expected, Assert.Single(LocalExerciseWordService.ReadParagraphs(doc)));
    }

    [Fact]
    public void Read_CyclicStyle_RejectsInsteadOfHanging()
    {
        using var doc = Doc("<w:p><w:r><w:rPr><w:rStyle w:val='Loop'/></w:rPr><w:t>text</w:t></w:r></w:p>",
            styles: $"<w:styles xmlns:w='{W}'><w:style w:styleId='Loop'><w:basedOn w:val='Loop'/></w:style></w:styles>");
        Assert.Throws<InvalidDataException>(() => LocalExerciseWordService.ReadParagraphs(doc));
    }

    [Fact]
    public void Read_AutomaticChoices_RecoversLabelsAndRestartsPerList()
    {
        using var source = Doc(ListP(1, "First") + ListP(1, "Second") + ListP(2, "New"), Numbering());
        var actual = LocalExerciseWordService.ReadParagraphs(source);
        Assert.Equal(["A. First", "B. Second", "A. New"], actual);
        Assert.True(source.CanRead);
    }

    [Theory]
    [InlineData("lowerLetter", 1, "a. Line")]
    [InlineData("upperLetter", 27, "AA. Line")]
    [InlineData("decimal", 7, "7. Line")]
    [InlineData("bullet", 1, "• Line")]
    public void Read_NumberingFormats_PreservesSourceLabels(string format, int start, string expected)
    {
        using var source = Doc(ListP(1, "Line"), Numbering(format, start));
        Assert.Equal(expected, Assert.Single(LocalExerciseWordService.ReadParagraphs(source)));
    }

    [Fact]
    public void Read_UnderlineTabsAndBreaks_PreservesMeaning()
    {
        using var source = Doc("<w:p><w:r><w:rPr><w:u w:val='single'/></w:rPr><w:t>Key phrase</w:t></w:r><w:r><w:tab/><w:t>next</w:t><w:br/><w:t>line</w:t></w:r></w:p>");
        Assert.Equal("<u>Key phrase</u>\tnext\nline", Assert.Single(LocalExerciseWordService.ReadParagraphs(source)));
    }

    [Theory]
    [InlineData("cyan", true)]
    [InlineData("yellow", false)]
    [InlineData("none", false)]
    public void Read_Highlight_OnlyCyanProducesPrivateAnswerMarker(string color, bool expected)
    {
        using var source = Doc($"<w:p><w:r><w:t>Question 1:A. first </w:t></w:r><w:r><w:rPr><w:highlight w:val='{color}'/></w:rPr><w:t>B.</w:t></w:r><w:r><w:t> second C. third D. fourth</w:t></w:r></w:p>");
        var paragraphs = LocalExerciseWordService.ReadParagraphs(source);
        var question = Assert.Single(WordExerciseParser.Suggest(WordExerciseParser.Sections(paragraphs)).Questions);
        Assert.Equal(expected ? new[] { "B" } : [], question.AcceptedAnswers);
        Assert.DoesNotContain("answer-mark", question.Options[1].Text);
    }

    [Fact]
    public void Read_ReservedAnswerMarker_RejectsForgedFormattingMetadata()
    {
        using var source = Doc(P("&lt;answer-mark&gt;B. fake&lt;/answer-mark&gt;"));
        Assert.Throws<InvalidDataException>(() => LocalExerciseWordService.ReadParagraphs(source));
    }

    [Theory]
    [InlineData("../escape")]
    [InlineData("word/vbaProject.bin")]
    [InlineData("word/embeddings/object.bin")]
    [InlineData("word/document.xml")]
    public void Read_UnsafeArchive_Rejects(string entry)
    {
        using var source = Doc(P("x"), extraName: entry);
        Assert.Throws<InvalidDataException>(() => LocalExerciseWordService.ReadParagraphs(source));
    }

    [Theory]
    [InlineData("drawing")]
    [InlineData("oMath")]
    [InlineData("del")]
    [InlineData("fldChar")]
    [InlineData("footnoteReference")]
    [InlineData("tbl")]
    public void Read_UnsupportedContent_RejectsInsteadOfDropping(string tag)
    {
        using var source = Doc($"<w:p><w:r><w:{tag}/><w:t>text</w:t></w:r></w:p>");
        Assert.Throws<InvalidDataException>(() => LocalExerciseWordService.ReadParagraphs(source));
    }

    [Fact]
    public void Read_FakeDocx_RejectsWrongContentType()
    {
        using var source = Doc(P("text"), types: null);
        Assert.Throws<InvalidDataException>(() => LocalExerciseWordService.ReadParagraphs(source));
    }

    [Fact]
    public void Read_UnresolvedNumbering_RejectsMissingLabels()
    {
        using var source = Doc(ListP(1, "text"));
        Assert.Throws<InvalidDataException>(() => LocalExerciseWordService.ReadParagraphs(source));
    }

    [Fact]
    public void Parse_NoSpaceAfterQuestionColon_KeepsAllChoices()
    {
        var q = Assert.Single(Parse("Question 1:A. first\tB. second", "C. third\tD. fourth").Questions);
        Assert.Equal(["A", "B", "C", "D"], q.Options.Select(o => o.Id));
        Assert.Equal("fourth", q.Options[3].Text);
        Assert.Empty(q.AcceptedAnswers);
        Assert.False(q.Reviewed);
    }

    [Fact]
    public void Parse_StandaloneHeadingAndDialogue_KeepsLowercaseLabelsInPrompt()
    {
        var q = Assert.Single(Parse("Question 13:", "a. Hello", "b. Goodbye", "A. a-b", "B. b-a").Questions);
        Assert.Contains("a. Hello\nb. Goodbye", q.Prompt);
        Assert.Equal("q13", q.Id);
        Assert.Equal(2, q.Options.Count);
    }

    [Fact]
    public void Parse_ReadingGroups_DoesNotAppendNextPassageToPreviousAnswer()
    {
        var draft = Parse("Read the following passage and answer questions from 1 to 2.", "Passage ONE",
            "Question 1: Pick.", "A. yes B. no", "Question 2: Pick.", "A. x B. y",
            "Read the following passage and answer questions from 3 to 4.", "Passage TWO",
            "Question 3: Pick.", "A. one B. two", "Question 4: Pick.", "A. x B. y");
        Assert.Equal(4, draft.Questions.Count);
        Assert.Equal("y", draft.Questions[1].Options[1].Text);
        Assert.Contains("Passage ONE", draft.Questions[1].Context);
        Assert.DoesNotContain("Passage ONE", draft.Questions[2].Context);
        Assert.Contains("Passage TWO", draft.Questions[2].Context);
        Assert.Equal(2, draft.Questions[2].SourcePage);
    }

    [Fact]
    public void Parse_WrappedLastChoice_DoesNotLoseContinuation()
    {
        var q = Assert.Single(Parse("Question 1:", "A. first B. second C. third D. long", "continuation").Questions);
        Assert.Equal("long\ncontinuation", q.Options[3].Text);
    }

    [Fact]
    public void Parse_BareKeyHeading_DoesNotLeakKeyIntoLastChoice()
    {
        var question = Assert.Single(Parse("Question 1: Choose.", "A. one B. two", "KEY", "1. B").Questions);

        Assert.Equal(["B"], question.AcceptedAnswers);
        Assert.Equal("two", question.Options[1].Text);
        Assert.DoesNotContain("KEY", question.Prompt + question.Context + string.Join(" ", question.Options.Select(o => o.Text)));
    }

    [Theory]
    [InlineData("Giải Thích: answer is B")]
    [InlineData("Tạm Dịch: translated answer")]
    [InlineData("Explanation: secret")]
    public void Parse_TeacherSource_ExcludesExplanationFromStudentContent(string teacherLine)
    {
        var q = Assert.Single(Parse("Question 1: Pick", "A. one B. two", teacherLine).Questions);
        Assert.Equal("two", q.Options[1].Text);
        Assert.DoesNotContain(teacherLine, q.Prompt + q.Context);
        Assert.Empty(q.AcceptedAnswers);
    }

    [Theory]
    [InlineData("A. one A. duplicate")]
    [InlineData("A. one C. missing B")]
    [InlineData("A. one")]
    public void Parse_AmbiguousOptions_Rejects(string choices)
    {
        Assert.Throws<WordExerciseFormatException>(() => Parse("Question 1: Pick", choices));
    }

    [Fact]
    public void Parse_DuplicateNumbers_Rejects()
    {
        Assert.Throws<InvalidDataException>(() => Parse("Question 1: Pick", "A. x B. y", "Question 1: Pick again", "A. x B. y"));
    }

    [Fact]
    public void Validate_CorruptWord_ReturnsSafeValidationAndRewinds()
    {
        using var source = new MemoryStream("not a zip archive"u8.ToArray());
        var service = new LocalExerciseWordService(Moq.Mock.Of<Helix.Application.Contracts.Services.IFileStorageService>());
        var exception = Assert.Throws<Helix.Application.Common.Exceptions.ValidationException>(() => service.Validate(source));
        Assert.DoesNotContain("not a zip archive", exception.Message);
        Assert.Equal(0, source.Position);
    }

    [Fact]
    public void ReadPages_ValidWordWithUnsupportedDrawing_ProvidesManualAuthoringSource()
    {
        using var source = Doc(P("Question 1: Look at the picture") +
            "<w:p><w:r><w:drawing/></w:r></w:p>");
        var service = new LocalExerciseWordService(Mock.Of<Helix.Application.Contracts.Services.IFileStorageService>());

        service.Validate(source);
        Assert.Equal(0, source.Position);
        var page = Assert.Single(LocalExerciseWordService.ReadPages(source));

        Assert.Equal("docx-manual", page.Method);
        Assert.Contains("Question 1: Look at the picture", page.Text);
        Assert.Contains("Text-only preview", page.Warnings.Single());
    }

    [Fact]
    public void ReadPages_UnsupportedTable_KeepsTextInSourceOrderWithoutCreatingQuestions()
    {
        using var source = Doc(P("Instructions") + Table(Row("First cell", "Second cell")) + P("Answer key: B"));

        var page = Assert.Single(LocalExerciseWordService.ReadPages(source));

        Assert.Equal("docx-manual", page.Method);
        Assert.True(page.Text.IndexOf("Instructions", StringComparison.Ordinal) <
            page.Text.IndexOf("First cell", StringComparison.Ordinal));
        Assert.True(page.Text.IndexOf("First cell", StringComparison.Ordinal) <
            page.Text.IndexOf("Second cell", StringComparison.Ordinal));
        Assert.True(page.Text.IndexOf("Second cell", StringComparison.Ordinal) <
            page.Text.IndexOf("Answer key: B", StringComparison.Ordinal));
    }

    [Fact]
    public void ReadPages_ManualPreview_IsBoundedAndReportsTruncation()
    {
        using var source = Doc(P(new string('x', 35000)) + Table(Row("Later content")));

        var page = Assert.Single(LocalExerciseWordService.ReadPages(source));

        Assert.Equal("docx-manual", page.Method);
        Assert.True(page.Text.Length < 31000);
        Assert.Contains("Text preview truncated", page.Text);
        Assert.DoesNotContain("Later content", page.Text);
    }

    [Fact]
    public void Validate_AmbiguousChoices_AllowsManualCorrectionWithoutGuessingKey()
    {
        using var source = Doc(P("Question 1: Pick") + P("A. one A. duplicate"));
        var service = new LocalExerciseWordService(Mock.Of<Helix.Application.Contracts.Services.IFileStorageService>());

        service.Validate(source);

        Assert.Equal(0, source.Position);
        Assert.Throws<WordExerciseFormatException>(() =>
            WordExerciseParser.Suggest(WordExerciseParser.Sections(LocalExerciseWordService.ReadParagraphs(source))));
    }

    [Fact]
    public void Validate_UnsafeWordArchive_StillRejects()
    {
        using var source = Doc(P("Question 1: Pick"), extraName: "word/vbaProject.bin");
        var service = new LocalExerciseWordService(Mock.Of<Helix.Application.Contracts.Services.IFileStorageService>());

        Assert.Throws<Helix.Application.Common.Exceptions.ValidationException>(() => service.Validate(source));
        Assert.Equal(0, source.Position);
    }

    [Fact]
    public void Read_XmlEntities_RejectsDoctypeWithoutResolvingExternalContent()
    {
        using var source = new MemoryStream();
        using (var zip = new ZipArchive(source, ZipArchiveMode.Create, true))
        {
            using (var writer = new StreamWriter(zip.CreateEntry("[Content_Types].xml").Open())) writer.Write(Types);
            using (var writer = new StreamWriter(zip.CreateEntry("word/document.xml").Open()))
                writer.Write($"<!DOCTYPE x [<!ENTITY external SYSTEM 'file:///must-not-read'>]><w:document xmlns:w='{W}'><w:body><w:p><w:r><w:t>&external;</w:t></w:r></w:p></w:body></w:document>");
        }
        source.Position = 0;
        Assert.Throws<System.Xml.XmlException>(() => LocalExerciseWordService.ReadParagraphs(source));
    }

    [Fact]
    public async Task Extract_WordFromPrivateStorage_ProducesTextSectionsWithoutUploadingImages()
    {
        var storage = new Moq.Mock<Helix.Application.Contracts.Services.IFileStorageService>();
        storage.Setup(s => s.DownloadFileAsync("private/word", Moq.It.IsAny<CancellationToken>()))
            .ReturnsAsync(Doc(P("Question 1:A. first B. second")));
        var pages = await new LocalExerciseWordService(storage.Object).ExtractAsync("private/word", CancellationToken.None);
        var page = Assert.Single(pages);
        Assert.Equal("docx-native", page.Method);
        Assert.Empty(page.ImageKey);
        Assert.Single(WordExerciseParser.Suggest(pages).Questions);
    }

    [Fact]
    public void Parse_ImportedUnreviewedQuestions_CannotPublishOrInventKeys()
    {
        var draft = Parse("Question 1: Pick", "A. x B. y");
        Assert.NotEmpty(ExerciseRules.PublicationErrors(draft, 1, 1));
        var approved = draft with { ReviewedPages = [1], CoverageNotes = "All content checked",
            Questions = [draft.Questions[0] with { Reviewed = true, AcceptedAnswers = ["B"] }] };
        Assert.Empty(ExerciseRules.PublicationErrors(approved, 1, 1));
        Assert.Equal(1, ExerciseRules.Evaluate(approved.Questions, [new("q1", "B")]).EarnedPoints);
        Assert.Equal(0, ExerciseRules.Evaluate(approved.Questions, [new("q1", "A")]).EarnedPoints);
        Assert.Equal(0, ExerciseRules.Evaluate(approved.Questions, []).EarnedPoints);
    }
}
