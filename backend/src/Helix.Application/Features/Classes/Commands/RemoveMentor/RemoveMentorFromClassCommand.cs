using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.RemoveMentor;

public record RemoveMentorFromClassCommand(long ClassId) : IRequest<ClassDto>;
