using System.Text;
using Helix.Application.Features.ClassAssistant.Replies;

namespace Helix.UnitTests.Features.ClassAssistant;

public class AssistantReplySanitizerTests
{
    [Fact]
    public void ToPlainText_WhenTextHasBoldMarkers_RemovesThem()
    {
        Assert.Equal("Chương trình Fa26 bắt đầu 1/12", AssistantReplySanitizer.ToPlainText("**Chương trình** __Fa26__ bắt đầu 1/12"));
    }

    [Fact]
    public void ToPlainText_WhenLinesAreHeadingsAndBullets_ConvertsThem()
    {
        var input = "## Tóm tắt\n* Lớp A\n+ Lớp B\n  * Lớp C\n- Lớp D".Replace("\n", "\n");

        var result = AssistantReplySanitizer.ToPlainText(input);

        Assert.Equal("Tóm tắt\n- Lớp A\n- Lớp B\n- Lớp C\n- Lớp D", result);
    }

    [Fact]
    public void ToPlainText_WhenDoubleUnderscoresAreNotEmphasis_KeepsThem()
    {
        Assert.Equal("dùng my__var__x và a__b", AssistantReplySanitizer.ToPlainText("dùng my__var__x và a__b"));
        Assert.Equal("a b", AssistantReplySanitizer.ToPlainText("a __b__"));
        Assert.Equal("a b", AssistantReplySanitizer.ToPlainText("a **b**"));
        Assert.Equal("a  b", AssistantReplySanitizer.ToPlainText("a ** b"));
    }

    [Fact]
    public void ToPlainText_WhenTextHasCodeFences_RemovesThem()
    {
        Assert.Equal("a\nb", AssistantReplySanitizer.ToPlainText("```\na\nb\n```"));
    }

    [Fact]
    public void ToPlainText_WhenManyBlankLines_CollapsesToOneBlankLine()
    {
        Assert.Equal("a\n\nb", AssistantReplySanitizer.ToPlainText("  a\n\n\n\n\nb  \n"));
    }

    [Theory]
    [InlineData("Học lúc 19:00 ngày 1/12, sĩ số 30 (tối đa).")]
    [InlineData("Giá trị 2 * 3 = 6 và #1 là ưu tiên.")]
    [InlineData("Một dấu * giữa câu vẫn giữ nguyên.")]
    public void ToPlainText_WhenTextIsPlain_LeavesItUntouched(string text)
    {
        Assert.Equal(text, AssistantReplySanitizer.ToPlainText(text));
    }

    [Fact]
    public void ToPlainText_WhenEmpty_ReturnsEmpty()
    {
        Assert.Equal(string.Empty, AssistantReplySanitizer.ToPlainText(string.Empty));
    }

    [Theory]
    [InlineData("Mình đã tạo chương trình Fa26.")]
    [InlineData("Khóa học đã được tạo xong.")]
    [InlineData("Lớp học tạo thành công!")]
    [InlineData("Chương trình đã khởi tạo.")]
    [InlineData("The program has been created.")]
    [InlineData("The class was created for you.")]
    [InlineData("Successfully created the course.")]
    [InlineData("I created the program Fa26.")]
    [InlineData("ĐÃ TẠO lớp rồi")]
    [InlineData("Lớp AI-01 đã được tạo")]
    [InlineData("Đã tạo chương trình Fa26 thành công")]
    [InlineData("The class has been created")]
    [InlineData("Đây là bản nháp. Lớp AI-01 đã được tạo")]
    public void ClaimsCreation_WhenReplyStatesSomethingWasCreated_ReturnsTrue(string text)
    {
        Assert.True(AssistantReplySanitizer.ClaimsCreation(text));
    }

    [Theory]
    [InlineData("Mình đã tạo bản nháp lớp cho bạn")]
    [InlineData("Đã tạo bản nháp chương trình Fa26")]
    [InlineData("I created a draft")]
    [InlineData("The draft has been created")]
    [InlineData("Bản nháp đã được tạo")]
    [InlineData("Bấm Tạo để tạo lớp.")]
    [InlineData("Click Create to create the class.")]
    [InlineData("Bạn muốn tạo khóa học mới không?")]
    [InlineData("Chưa tạo gì cả, bạn kiểm tra bảng xác nhận nhé.")]
    [InlineData("")]
    public void ClaimsCreation_WhenReplyOnlyInstructsOrAsks_ReturnsFalse(string text)
    {
        Assert.False(AssistantReplySanitizer.ClaimsCreation(text));
    }

    [Fact]
    public void ClaimsCreation_WhenVietnameseIsDecomposed_StillDetectsClaim()
    {
        var decomposed = "Mình đã tạo chương trình".Normalize(NormalizationForm.FormD);

        Assert.NotEqual("Mình đã tạo chương trình", decomposed);
        Assert.True(AssistantReplySanitizer.ClaimsCreation(decomposed));
    }
}
