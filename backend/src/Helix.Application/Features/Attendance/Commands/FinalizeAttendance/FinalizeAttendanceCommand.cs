using MediatR;

namespace Helix.Application.Features.Attendance.Commands.FinalizeAttendance;

// Internal worker command: deliberately not exposed through an HTTP endpoint.
public record FinalizeAttendanceCommand(long AfterSessionId = 0) : IRequest<FinalizeAttendanceResult>;
public record FinalizeAttendanceResult(long LastSessionId, int CreatedCount);
