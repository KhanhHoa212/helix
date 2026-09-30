using System.IO.Compression;
using System.Text;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Infrastructure.Services;
using Moq;

namespace Helix.UnitTests.Features.Exercises;

public class WordExerciseTests
{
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
