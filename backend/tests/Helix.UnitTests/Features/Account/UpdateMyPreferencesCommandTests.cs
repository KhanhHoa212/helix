using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.Commands.UpdateMyPreferences;
using Helix.Application.Features.Account.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Account;

public class UpdateMyPreferencesCommandTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();
    private readonly User _user = new()
    {
        Id = 19,
        Email = "student@helix.local",
        FullName = "Student Demo",
        Role = UserRole.Student,
        Status = UserStatus.Active,
    };

    public UpdateMyPreferencesCommandTests()
    {
        _currentUser.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUser.SetupGet(c => c.UserId).Returns(_user.Id.ToString());
        _context.SetupGet(c => c.Users).Returns(() => MockDbSetFactory.Create(new List<User> { _user }).Object);
        _context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }

    private UpdateMyPreferencesCommandHandler Handler() => new(_context.Object, _currentUser.Object);

    [Fact]
    public async Task Handle_SavesNormalizedThemeAndLayoutToUserRecord()
    {
        var result = await Handler().Handle(new UpdateMyPreferencesCommand("  Lagoon ", " SIDEBAR "), CancellationToken.None);

        Assert.Equal("lagoon", result.UiTheme);
        Assert.Equal("sidebar", result.NavLayout);
        Assert.Equal("lagoon", _user.UiTheme);
        Assert.Equal("sidebar", _user.NavLayout);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_PartialUpdate_PreservesExistingPreference()
    {
        _user.UiTheme = "dusk";
        _user.NavLayout = "sidebar";

        var result = await Handler().Handle(new UpdateMyPreferencesCommand("paper", null), CancellationToken.None);

        Assert.Equal("paper", result.UiTheme);
        Assert.Equal("sidebar", result.NavLayout);
        Assert.Equal("paper", _user.UiTheme);
        Assert.Equal("sidebar", _user.NavLayout);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_NoEffectiveChange_SkipsDatabaseWrite()
    {
        _user.UiTheme = "dusk";
        _user.NavLayout = "header";

        var result = await Handler().Handle(new UpdateMyPreferencesCommand("dusk", "header"), CancellationToken.None);

        Assert.Equal("dusk", result.UiTheme);
        Assert.Equal("header", result.NavLayout);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public void AccountProfileDto_FromUser_IncludesStoredUiPreferences()
    {
        _user.UiTheme = "lagoon";
        _user.NavLayout = "sidebar";

        var dto = AccountProfileDto.From(_user);

        Assert.Equal("lagoon", dto.UiTheme);
        Assert.Equal("sidebar", dto.NavLayout);
    }

    [Theory]
    [InlineData("light", "header", true)]
    [InlineData("paper", "sidebar", true)]
    [InlineData("dusk", null, true)]
    [InlineData(null, "sidebar", true)]
    [InlineData("LAGOON", "HEADER", true)]
    [InlineData("midnight", "header", false)]
    [InlineData("light", "drawer", false)]
    [InlineData("", "header", false)]
    public void Validator_AcceptsOnlySupportedThemesAndLayouts(string? theme, string? layout, bool expectedValid)
    {
        var result = new UpdateMyPreferencesCommandValidator().Validate(new UpdateMyPreferencesCommand(theme, layout));
        Assert.Equal(expectedValid, result.IsValid);
    }
}
