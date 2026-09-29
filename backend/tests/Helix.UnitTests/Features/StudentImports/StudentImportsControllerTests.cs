using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;
using Helix.Application.Features.Users.DTOs;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportsControllerTests
{
    [Theory]
    [InlineData("students.csv", 100)]
    [InlineData("students.xls", 100)]
    [InlineData("students.xlsx.exe", 100)]
    [InlineData("students.xlsx", 0)]
    [InlineData("students.xlsx", 5 * 1024 * 1024 + 1)]
    public async Task ValidateFile_UnsupportedOrOversizedUpload_IsRejectedBeforeParsing(string name, long size)
    {
        var sender = new Mock<ISender>(MockBehavior.Strict);
        var file = new Mock<IFormFile>(MockBehavior.Strict);
        file.SetupGet(upload => upload.FileName).Returns(name);
        file.SetupGet(upload => upload.Length).Returns(size);

        await Assert.ThrowsAsync<ValidationException>(() => new StudentImportsController(sender.Object)
            .ValidateFile(file.Object, CancellationToken.None));

        sender.VerifyNoOtherCalls();
        file.Verify(upload => upload.OpenReadStream(), Times.Never);
    }

    [Fact]
    public async Task ValidateFile_MissingUpload_ReturnsValidationError()
    {
        var sender = new Mock<ISender>(MockBehavior.Strict);

        await Assert.ThrowsAsync<ValidationException>(() => new StudentImportsController(sender.Object)
            .ValidateFile(null, CancellationToken.None));

        sender.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData("students.xlsx", 1)]
    [InlineData("students.XLSX", 5 * 1024 * 1024)]
    public async Task ValidateFile_AllowedExtensionAndSize_PassesStreamToValidation(string name, long size)
    {
        var sender = new Mock<ISender>();
        var preview = new BulkImportValidationResultDto(1, 1, 0,
            [new ImportRowDto(2, "Student", "an@example.com", null, true, [])]);
        sender.Setup(service => service.Send(It.IsAny<ValidateStudentImportQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(preview);
        var file = new Mock<IFormFile>();
        file.SetupGet(upload => upload.FileName).Returns(name);
        file.SetupGet(upload => upload.Length).Returns(size);
        file.Setup(upload => upload.OpenReadStream()).Returns(new MemoryStream([1]));

        var result = await new StudentImportsController(sender.Object).ValidateFile(file.Object, CancellationToken.None);

        Assert.Same(preview, Assert.IsType<OkObjectResult>(result).Value);
    }
}
