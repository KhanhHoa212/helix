using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.ExportHopeSchoolStudents;

/// <summary>Excel export of the student-tracking list with the same filters as the screen.</summary>
public sealed record ExportHopeSchoolStudentsQuery(
    string? SearchTerm = null,
    string? PlacementStatus = null,
    long? ProgramId = null,
    long? CourseId = null,
    string? Language = null) : IRequest<HopeSchoolExportFile>;

public sealed record HopeSchoolExportFile(byte[] FileBytes, string ContentType, string FileName);
