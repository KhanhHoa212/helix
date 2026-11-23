using Helix.Application.Common.Exceptions;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.Assessments;

public sealed class CatalogDetailLabelTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   \t\r\n  ")]
    [InlineData("\u0007\u0008")]
    public void NormalizeDisplay_EmptyOrControlOnly_ReturnsNull(string? input)
    {
        Assert.Null(CatalogDetailLabel.NormalizeDisplay(input));
    }

    [Fact]
    public void NormalizeDisplay_CollapsesWhitespaceStripsControlsAndNormalizesFormC()
    {
        var decomposed = "  Thì\t\nhiện   tại\u0007  đơn  " + "e\u0301";
        var normalized = CatalogDetailLabel.NormalizeDisplay(decomposed);
        Assert.Equal("Thì hiện tại đơn é", normalized);
    }

    [Theory]
    [InlineData("Past perfect", "pastperfect")]
    [InlineData("  Past-Perfect / (Tense)  ", "pastperfecttense")]
    [InlineData("Thì hiện tại hoàn thành", "thihientaihoanthanh")]
    [InlineData("Đọc hiểu — Điểm chính!", "dochieudiemchinh")]
    [InlineData("đánh giá", "danhgia")]
    public void ToKey_NormalizesVietnameseDiacriticsAndPunctuation(string raw, string expectedKey)
    {
        Assert.Equal(expectedKey, CatalogDetailLabel.ToKey(raw));
    }

    [Fact]
    public void ToKey_CapsLengthAtMaxLength()
    {
        var longText = new string('a', CatalogDetailLabel.MaxLength + 15);
        var key = CatalogDetailLabel.ToKey(longText);
        Assert.Equal(CatalogDetailLabel.MaxLength, key.Length);
    }

    [Fact]
    public void NormalizeManualOrThrow_OptionalEmptyAndBoundaryLength_BehaveAsSpecified()
    {
        Assert.Null(CatalogDetailLabel.NormalizeManualOrThrow("   "));

        var exact60 = "  " + new string('x', 29) + "  " + new string('y', 30) + "  ";
        var valid = CatalogDetailLabel.NormalizeManualOrThrow(exact60);
        Assert.NotNull(valid);
        Assert.Equal(60, valid.Label.Length);
        Assert.Equal(59, valid.Key.Length);

        var over60 = new string('a', 61);
        var lengthEx = Assert.Throws<ValidationException>(() => CatalogDetailLabel.NormalizeManualOrThrow(over60));
        Assert.Equal("CATALOG_DETAIL_LABEL_TOO_LONG", Assert.Single(lengthEx.Issues).Code);

        var punctuationOnly = Assert.Throws<ValidationException>(() => CatalogDetailLabel.NormalizeManualOrThrow("--- / !!!"));
        Assert.Equal("CATALOG_DETAIL_LABEL_INVALID", Assert.Single(punctuationOnly.Issues).Code);
    }

    [Fact]
    public void NormalizeForAi_TruncatesCleanlyAtWordBoundaryAndDropsEmpty()
    {
        Assert.Null(CatalogDetailLabel.NormalizeForAi("   "));
        Assert.Null(CatalogDetailLabel.NormalizeForAi("---"));

        var shortLabel = CatalogDetailLabel.NormalizeForAi("  Past   simple vs continuous ");
        Assert.NotNull(shortLabel);
        Assert.Equal("Past simple vs continuous", shortLabel.Label);

        const string longAi = "Present perfect continuous tense usage in academic essays";
        var truncated = CatalogDetailLabel.NormalizeForAi(longAi);
        Assert.NotNull(truncated);
        Assert.Equal("Present perfect continuous tense usage", truncated.Label);
        Assert.True(truncated.Label.Length <= CatalogDetailLabel.AiMaxLength);

        var singleLongWord = new string('z', 50);
        var hardCut = CatalogDetailLabel.NormalizeForAi(singleLongWord);
        Assert.NotNull(hardCut);
        Assert.Equal(CatalogDetailLabel.AiMaxLength, hardCut.Label.Length);
    }

    [Fact]
    public void ResolveCanonicalSpelling_ReusesEarliestMatchingKeyWithinSkill()
    {
        var t0 = new DateTimeOffset(2026, 1, 1, 8, 0, 0, TimeSpan.Zero);
        var existing = new[]
        {
            new QuestionDetailLabel
            {
                QuestionId = 20,
                BankId = 1,
                SkillAreaId = 3,
                Label = "PAST PERFECT",
                LabelKey = "pastperfect",
                CreatedAt = t0.AddHours(2),
                UpdatedAt = t0.AddHours(2)
            },
            new QuestionDetailLabel
            {
                QuestionId = 10,
                BankId = 1,
                SkillAreaId = 3,
                Label = "Past perfect",
                LabelKey = "pastperfect",
                CreatedAt = t0,
                UpdatedAt = t0
            }
        };

        Assert.Equal("Past perfect", CatalogDetailLabel.ResolveCanonicalSpelling(existing, "past-perfect!", "pastperfect"));
        Assert.Equal("Relative clauses", CatalogDetailLabel.ResolveCanonicalSpelling(existing, "Relative clauses", "relativeclauses"));
    }
}
