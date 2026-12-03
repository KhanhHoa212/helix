using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class CourseLevelTextTests
{
    [Theory]
    [InlineData("nhập môn", CourseLevel.Beginner)]
    [InlineData("nhap mon", CourseLevel.Beginner)]
    [InlineData("Beginner", CourseLevel.Beginner)]
    [InlineData("khóa AI nhập môn", CourseLevel.Beginner)]
    [InlineData("sơ cấp", CourseLevel.Elementary)]
    [InlineData("SO CAP", CourseLevel.Elementary)]
    [InlineData("elementary", CourseLevel.Elementary)]
    [InlineData("trung cấp", CourseLevel.Intermediate)]
    [InlineData("trung cap", CourseLevel.Intermediate)]
    [InlineData("intermediate", CourseLevel.Intermediate)]
    public void Parse_MapsEachLevelName(string text, CourseLevel expected) =>
        Assert.Equal(expected, CourseLevelText.Parse(text));

    [Theory]
    [InlineData("cơ bản")]
    [InlineData("co ban")]
    [InlineData("basic")]
    [InlineData("advanced")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("nhập môn hoặc trung cấp")]
    [InlineData("beginners")]
    public void Parse_WhenWordIsNotALevelName_ReturnsNull(string? text) =>
        Assert.Null(CourseLevelText.Parse(text));
}
