namespace Helix.Application.Features.Assignments.DTOs;

public record AssignmentAttachmentDto(long Id, long AssignmentId, string FileName, DateTimeOffset CreatedAt);
