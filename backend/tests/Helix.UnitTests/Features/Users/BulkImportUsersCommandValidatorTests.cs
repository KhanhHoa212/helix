using Helix.Application.Features.Users.Commands.BulkImportUsers;
using Xunit;

namespace Helix.UnitTests.Features.Users;

public class BulkImportUsersCommandValidatorTests
{
    private readonly BulkImportUsersCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenRowsEmpty_Fails()
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>());
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Rows");
    }

    [Fact]
    public void Validate_WhenRowMissingFullName_Fails()
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>
        {
            new("", "student@helix.local", null)
        });
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenRowInvalidEmail_Fails()
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "invalid-email", null)
        });
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenValid_Passes()
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "student@helix.local", "0901234567")
        }, ClassId: 21);
        var result = _validator.Validate(command);
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenClassIdMissing_Fails()
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "student@helix.local", null)
        });
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e =>
            e.PropertyName == "ClassId" && e.ErrorMessage.Contains("target class is required"));
    }

    [Theory]
    [InlineData(0L)]
    [InlineData(-5L)]
    public void Validate_WhenClassIdNotPositive_Fails(long classId)
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "student@helix.local", null)
        }, ClassId: classId);
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "ClassId");
    }

    [Fact]
    public void Validate_WhenDuplicateEmailsWithinFile_Fails()
    {
        var command = new BulkImportUsersCommand(Guid.NewGuid(), new List<BulkImportUserRow>
        {
            new("Nguyen Van A", "sv1@helix.local", null),
            new("Nguyen Van B", " SV1@helix.local ", null)
        });
        var result = _validator.Validate(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e =>
            e.PropertyName == "Rows" && e.ErrorMessage.Contains("duplicate email addresses"));
    }
}
