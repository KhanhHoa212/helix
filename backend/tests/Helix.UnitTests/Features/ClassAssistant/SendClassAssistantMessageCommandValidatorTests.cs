using Helix.Application.Features.ClassAssistant.Commands.SendMessage;

namespace Helix.UnitTests.Features.ClassAssistant;

public class SendClassAssistantMessageCommandValidatorTests
{
    private static SendClassAssistantMessageCommand Valid() => new(null, Guid.NewGuid(), "tạo lớp", "vi");

    private readonly SendClassAssistantMessageCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenCommandIsValid_Passes() => Assert.True(_validator.Validate(Valid()).IsValid);

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Validate_WhenTextBlank_Fails(string text) =>
        Assert.False(_validator.Validate(Valid() with { Text = text }).IsValid);

    [Fact]
    public void Validate_WhenTextOver1000Chars_Fails()
    {
        Assert.True(_validator.Validate(Valid() with { Text = new string('a', 1000) }).IsValid);
        Assert.False(_validator.Validate(Valid() with { Text = new string('a', 1001) }).IsValid);
    }

    [Theory]
    [InlineData("fr")]
    [InlineData("")]
    [InlineData("VI ")]
    public void Validate_WhenLanguageNotViOrEn_Fails(string language) =>
        Assert.False(_validator.Validate(Valid() with { Language = language }).IsValid);

    [Fact]
    public void Validate_WhenLanguageIsEn_Passes() =>
        Assert.True(_validator.Validate(Valid() with { Language = "en" }).IsValid);

    [Fact]
    public void Validate_WhenClientMessageIdEmpty_Fails() =>
        Assert.False(_validator.Validate(Valid() with { ClientMessageId = Guid.Empty }).IsValid);

    [Theory]
    [InlineData(0L)]
    [InlineData(-3L)]
    public void Validate_WhenConversationIdNotPositive_Fails(long id) =>
        Assert.False(_validator.Validate(Valid() with { ConversationId = id }).IsValid);
}
