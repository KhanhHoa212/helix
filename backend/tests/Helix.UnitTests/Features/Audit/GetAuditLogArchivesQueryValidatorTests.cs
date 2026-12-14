using Helix.Application.Features.Audit.Queries.GetAuditLogArchives;

namespace Helix.UnitTests.Features.Audit;

public class GetAuditLogArchivesQueryValidatorTests
{
    private readonly GetAuditLogArchivesQueryValidator _validator = new();

    [Theory]
    [InlineData(1, 1)]
    [InlineData(1, 100)]
    public void Validate_ValidPaging_IsValid(int page, int size) =>
        Assert.True(_validator.Validate(new GetAuditLogArchivesQuery(page, size)).IsValid);

    [Theory]
    [InlineData(0)]
    [InlineData(101)]
    public void Validate_PageSizeOutOfRange_IsInvalid(int size) =>
        Assert.False(_validator.Validate(new GetAuditLogArchivesQuery(1, size)).IsValid);

    [Fact]
    public void Validate_PageNumberZero_IsInvalid() =>
        Assert.False(_validator.Validate(new GetAuditLogArchivesQuery(0, 10)).IsValid);
}
