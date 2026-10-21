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
            .ValidateFile(new ValidateStudentImportFileRequest { File = file.Object }, CancellationToken.None));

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

        var result = await new StudentImportsController(sender.Object).ValidateFile(
            new ValidateStudentImportFileRequest { File = file.Object }, CancellationToken.None);

        Assert.Same(preview, Assert.IsType<OkObjectResult>(result).Value);
    }

    [Fact]
    public async Task ValidateFile_EmptyForm_ReturnsValidationError()
    {
        var sender = new Mock<ISender>(MockBehavior.Strict);
        await Assert.ThrowsAsync<ValidationException>(() => new StudentImportsController(sender.Object)
            .ValidateFile(new ValidateStudentImportFileRequest(), CancellationToken.None));
        sender.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Cancel_SendsCancelCommandToMediator()
    {
        var sender = new Mock<ISender>();
        var time = DateTimeOffset.UtcNow;
        var controller = new StudentImportsController(sender.Object);
        var responseDto = new Helix.Application.Features.StudentImports.DTOs.ImportBatchDetailDto(
            1, null, Helix.Domain.Enums.ImportBatchStatus.Cancelled, 5, 42, "Rep", time, time, null, null, null, null, []);
        sender.Setup(s => s.Send(It.Is<Helix.Application.Features.StudentImports.Commands.CancelImportBatch.CancelImportBatchCommand>(
            c => c.BatchId == 1 && c.ExpectedUpdatedAt == time), It.IsAny<CancellationToken>()))
            .ReturnsAsync(responseDto);

        var result = await controller.Cancel(1, new CancelStudentImportRequest(time), CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Same(responseDto, okResult.Value);
    }
}
