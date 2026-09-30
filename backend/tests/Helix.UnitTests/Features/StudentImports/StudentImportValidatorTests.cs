using Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;
using Helix.Application.Features.StudentImports.Commands.RejectImportBatch;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportValidatorTests
{
    private readonly SubmitImportBatchCommandValidator _submit = new();

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(500, true)]
    [InlineData(501, false)]
    public void Submit_RowsAtBoundaries_RequiresOneToFiveHundredRows(int count, bool expected)
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = Enumerable.Range(0, count)
                .Select(index => new SubmitImportBatchRow(index + 2, "Student", $"student{index}@example.com", null))
                .ToList()
        };

        var result = _submit.Validate(command);

        Assert.Equal(expected, result.IsValid);
    }

    [Fact]
    public void Submit_NullRows_ReturnsValidationError()
    {
        var result = _submit.Validate(StudentImportTestFixture.ValidSubmit() with { Rows = null! });

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Submit_NullRow_ReturnsValidationError()
    {
        var result = _submit.Validate(StudentImportTestFixture.ValidSubmit() with { Rows = [null!] });

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Submit_EmptyRequestId_ReturnsValidationError()
    {
        var result = _submit.Validate(StudentImportTestFixture.ValidSubmit() with { ClientRequestId = Guid.Empty });

        Assert.False(result.IsValid);
    }

    [Theory]
    [InlineData(150, true)]
    [InlineData(151, false)]
    public void Submit_NameAndEmailLength_MatchesUserStorageLimits(int length, bool expected)
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new SubmitImportBatchRow(2, new string('a', length), new string('a', length - 12) + "@example.com", null)]
        };

        Assert.Equal(expected, _submit.Validate(command).IsValid);
    }

    [Theory]
    [InlineData("", "an@example.com", null)]
    [InlineData("Student", "", null)]
    [InlineData("Student", "invalid-email", null)]
    [InlineData("Student", "an@example.com", "abc")]
    [InlineData("Student", "an@example.com", "123456789012345678901")]
    public void Submit_InvalidStudentData_RejectsWholeRequest(string name, string email, string? phone)
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Valid Student", "valid@example.com", null), new(3, name, email, phone)]
        };

        Assert.False(_submit.Validate(command).IsValid);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("0901234567")]
    [InlineData("+84901234567")]
    public void Submit_OptionalOrValidPhone_IsAccepted(string? phone)
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student", "an@example.com", phone)]
        };

        Assert.True(_submit.Validate(command).IsValid);
    }

    [Fact]
    public void Submit_DuplicateEmailsDifferingByCaseAndWhitespace_IsInvalid()
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student One", "AN@example.com", null), new(3, "Student Two", " an@example.com ", null)]
        };

        Assert.False(_submit.Validate(command).IsValid);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void Submit_HeaderOrInvalidSourceRow_IsInvalid(int sourceRowNumber)
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(sourceRowNumber, "Student", "an@example.com", null)]
        };

        Assert.False(_submit.Validate(command).IsValid);
    }

    [Fact]
    public void Submit_DuplicateSourceRowNumbers_IsInvalid()
    {
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student One", "one@example.com", null), new(2, "Student Two", "two@example.com", null)]
        };

        Assert.False(_submit.Validate(command).IsValid);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Review_NonPositiveBatchId_IsInvalid(long batchId)
    {
        Assert.False(new ApproveImportBatchCommandValidator().Validate(new ApproveImportBatchCommand(batchId, StudentImportTestFixture.Now)).IsValid);
        Assert.False(new RejectImportBatchCommandValidator().Validate(new RejectImportBatchCommand(batchId, StudentImportTestFixture.Now, "Incorrect students")).IsValid);
    }

    [Fact]
    public void Review_MissingExpectedVersion_IsInvalid()
    {
        Assert.False(new ApproveImportBatchCommandValidator().Validate(new ApproveImportBatchCommand(10, default)).IsValid);
        Assert.False(new RejectImportBatchCommandValidator().Validate(new RejectImportBatchCommand(10, default, "Incorrect students")).IsValid);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(500, true)]
    [InlineData(501, false)]
    public void Reject_ReasonAtBoundaries_RequiresOneToFiveHundredCharacters(int length, bool expected)
    {
        var result = new RejectImportBatchCommandValidator().Validate(
            new RejectImportBatchCommand(10, StudentImportTestFixture.Now, new string('a', length)));

        Assert.Equal(expected, result.IsValid);
    }

    [Fact]
    public void Reject_WhitespaceReason_IsInvalid()
    {
        Assert.False(new RejectImportBatchCommandValidator().Validate(new RejectImportBatchCommand(10, StudentImportTestFixture.Now, "   ")).IsValid);
    }
}
