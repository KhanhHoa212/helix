using MediatR;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Students.Queries.GetStudents;

public record GetStudentsQuery(int PageNumber = 1, int PageSize = 10) : IRequest<PagedResponse<StudentDto>>;

public record StudentDto(
    Guid Id,
    string StudentCode,
    string FirstName,
    string LastName,
    string Email,
    string? PhoneNumber);

public class GetStudentsQueryHandler : IRequestHandler<GetStudentsQuery, PagedResponse<StudentDto>>
{
    private readonly IApplicationDbContext _context;

    public GetStudentsQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<StudentDto>> Handle(GetStudentsQuery request, CancellationToken cancellationToken)
    {
        var totalCount = await _context.Students.CountAsync(cancellationToken);

        var students = await _context.Students
            .OrderBy(s => s.LastName)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(s => new StudentDto(
                s.Id,
                s.StudentCode,
                s.FirstName,
                s.LastName,
                s.Email,
                s.PhoneNumber))
            .ToListAsync(cancellationToken);

        return new PagedResponse<StudentDto>
        {
            Items = students,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
