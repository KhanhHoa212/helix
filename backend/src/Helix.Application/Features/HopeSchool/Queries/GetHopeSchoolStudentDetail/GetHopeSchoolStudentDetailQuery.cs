using Helix.Application.Features.HopeSchool.DTOs;
using MediatR;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentDetail;

public sealed record GetHopeSchoolStudentDetailQuery(long StudentId) : IRequest<HopeSchoolStudentDetailDto>;
