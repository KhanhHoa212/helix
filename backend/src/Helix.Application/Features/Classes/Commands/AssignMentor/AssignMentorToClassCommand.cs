using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.AssignMentor;

public record AssignMentorToClassCommand(long ClassId, long MentorId) : IRequest<ClassDto>;
