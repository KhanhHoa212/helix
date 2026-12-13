using System.Text.Json.Serialization;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.AdoptDolphin;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record AdoptDolphinCommand(string Species, string Name) : IRequest<PondStateDto>;

public sealed class AdoptDolphinCommandValidator : AbstractValidator<AdoptDolphinCommand>
{
    public AdoptDolphinCommandValidator()
    {
        RuleFor(x => x.Species)
            .Must(PondCatalog.IsSpecies).WithMessage("Choose one of the dolphin species.");
        RuleFor(x => x.Name)
            .Must(name => !string.IsNullOrWhiteSpace(name)).WithMessage("Give your dolphin a name.")
            .Must(name => (name ?? string.Empty).Trim().Length <= 20).WithMessage("Use 20 characters or fewer.");
    }
}

public sealed class AdoptDolphinCommandHandler : IRequestHandler<AdoptDolphinCommand, PondStateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public AdoptDolphinCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PondStateDto> Handle(AdoptDolphinCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(_currentUser);
        await _context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            if (await _context.StudentDolphins.AnyAsync(d => d.StudentId == studentId, token))
                throw new ConflictException("You already have a dolphin.", "DOLPHIN_ALREADY_ADOPTED");

            var dolphin = new StudentDolphin
            {
                StudentId = studentId,
                Name = request.Name.Trim(),
                Species = request.Species,
                WeightGrams = PondCatalog.StartWeightGrams,
                GrowthLevel = 1,
                WeightUpdatedOn = PondCatalog.VietnamDate(_clock.UtcNow),
            };
            _context.StudentDolphins.Add(dolphin);
            await _context.SaveChangesAsync(token);
            await PondLoginRewards.RecordAsync(_context, studentId, new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero), token);
            await PondLoginRewards.PayAsync(_context, dolphin, [], token);
            await Helix.Application.Features.Vocabulary.VocabRewards.PayAsync(_context, dolphin, [], token);
            await ArcadeRewards.PayAsync(_context, dolphin, [], token);
            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        return await PondStateReader.ReadAsync(_context, studentId, PondCatalog.VietnamDate(_clock.UtcNow), cancellationToken);
    }
}
