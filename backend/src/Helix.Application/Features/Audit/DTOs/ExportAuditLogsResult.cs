namespace Helix.Application.Features.Audit.DTOs;

public record ExportAuditLogsResult(byte[] Content, string FileName, string ContentType);
