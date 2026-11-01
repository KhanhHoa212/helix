using FluentValidation;
using Helix.Application.Common.Security;
using Helix.Application.Features.Attendance.DTOs;
using MediatR;

namespace Helix.Application.Features.Attendance.Commands.VoidAttendance;

public record VoidAttendanceCommand(long SessionId, long StudentId, string Reason, DateTimeOffset ExpectedUpdatedAt)
    : IRequest<AttendanceDto>, IAuditableCommand
{
    public string AuditAction => "Attendance.Voided";
    public string AuditEntityType => "Attendance";
    public string AuditEntityId => $"{SessionId}:{StudentId}";
    public string AuditDetails => "Attendance decision invalidated; original result retained.";
}

public sealed class VoidAttendanceCommandValidator : AbstractValidator<VoidAttendanceCommand>
{
    public VoidAttendanceCommandValidator()
    {
        RuleFor(r => r.SessionId).GreaterThan(0);
        RuleFor(r => r.StudentId).GreaterThan(0);
        RuleFor(r => r.Reason).NotEmpty().MaximumLength(255);
        RuleFor(r => r.ExpectedUpdatedAt).NotEmpty();
    }
}
