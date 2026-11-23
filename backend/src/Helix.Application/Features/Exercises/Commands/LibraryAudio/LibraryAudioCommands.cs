using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Exercises.Commands.UploadExerciseAudio;
using Helix.Application.Features.Materials.Commands.CreateMaterial;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises.Commands.LibraryAudio;

public record UseLibraryAudioCommand(long AssignmentId, long MaterialId) : IRequest<ExerciseAudioDto>;
public record SaveAudioToLibraryCommand(long AssignmentId, string StorageKey) : IRequest<MaterialDto>;
public class UseLibraryAudioValidator : AbstractValidator<UseLibraryAudioCommand>
{
    public UseLibraryAudioValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.MaterialId).GreaterThan(0);
    }
}
public class SaveAudioToLibraryValidator : AbstractValidator<SaveAudioToLibraryCommand>
{
    public SaveAudioToLibraryValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.StorageKey).NotEmpty().MaximumLength(500);
    }
}
internal static class LibraryAudioContent
{
    public static async Task<MemoryStream> ReadAsync(IFileStorageService storage, string key, CancellationToken token)
    {
        await using var source = await storage.DownloadFileAsync(key, token) ?? throw new NotFoundException("Audio", "file");
        var buffer = new MemoryStream();
        try
        {
            var chunk = new byte[81920];
            int read;
            while ((read = await source.ReadAsync(chunk, token)) > 0)
            {
                if (buffer.Length + read > ExerciseAudio.MaxBytes)
                    throw new ConflictException("The audio exceeds the 10 MB limit.");
                await buffer.WriteAsync(chunk.AsMemory(0, read), token);
            }
            buffer.Position = 0;
            return buffer;
        }
        catch
        {
            buffer.Dispose();
            throw;
        }
    }
}
public class UseLibraryAudioHandler(IApplicationDbContext context, ICurrentUserService user, IFileStorageService storage, IMediator mediator)
    : IRequestHandler<UseLibraryAudioCommand, ExerciseAudioDto>
{
    public async Task<ExerciseAudioDto> Handle(UseLibraryAudioCommand request, CancellationToken token)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, true, token);
        ExerciseAccess.RequireDraft(assignment);
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        var material = await context.Materials.AsNoTracking().SingleOrDefaultAsync(m => m.Id == request.MaterialId
            && (m.LibraryOwnerId == actor.Id || m.LibraryOwnerId == 0), token)
            ?? throw new NotFoundException("Material", request.MaterialId);
        if (material.FileType != FileType.Audio || material.ArchivedAt != null)
            throw new ConflictException("Choose an active audio file from your library.");
        var extension = Path.GetExtension(material.FileUrl).ToLowerInvariant();
        if (ExerciseAudio.ContentType(material.FileUrl) is null)
            throw new ConflictException("The library audio filename is invalid.");
        var title = material.Title.EndsWith(extension, StringComparison.OrdinalIgnoreCase)
            ? material.Title[..^extension.Length]
            : material.Title;
        var name = title[..Math.Min(title.Length, 255 - extension.Length)] + extension;
        using var content = await LibraryAudioContent.ReadAsync(storage, material.FileUrl, token);
        // The existing upload handler rechecks assignment permissions and publication
        // under its transaction lock, and journals an independent storage object.
        return await mediator.Send(new UploadExerciseAudioCommand(request.AssignmentId, name, content.Length, content), token);
    }
}
public class SaveAudioToLibraryHandler(IApplicationDbContext context, ICurrentUserService user, IFileStorageService storage, IMediator mediator)
    : IRequestHandler<SaveAudioToLibraryCommand, MaterialDto>
{
    public async Task<MaterialDto> Handle(SaveAudioToLibraryCommand request, CancellationToken token)
    {
        var assignment = await ExerciseAccess.MentorAsync(context, user, request.AssignmentId, true, token);
        var audio = await context.AssignmentAttachments.AsNoTracking()
            .SingleOrDefaultAsync(a => a.AssignmentId == assignment.Id && a.FileUrl == request.StorageKey, token)
            ?? throw new NotFoundException("Assignment audio", "file");
        if (ExerciseAudio.ContentType(audio.FileName) is not { } mime)
            throw new ConflictException("Only question audio can be saved to the audio library.");
        using var content = await LibraryAudioContent.ReadAsync(storage, audio.FileUrl, token);
        return await mediator.Send(new CreateMaterialCommand(null, audio.FileName, null, FileType.Audio,
            assignment.SkillAreaId, MaterialLevel.All, content, audio.FileName, mime, content.Length, null), token);
    }
}
