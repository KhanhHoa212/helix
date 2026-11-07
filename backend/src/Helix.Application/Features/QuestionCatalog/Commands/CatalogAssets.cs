using System.Security.Cryptography;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

public sealed record UploadCatalogAudioCommand(BankType BankType,Stream Content,string FileName,long Length) : IRequest<CatalogAssetDto>;
public sealed record CatalogAssetDto(long SourceDocumentVersionId,string StorageKey,string Url);
public sealed record GetCatalogAssetAccessQuery(BankType BankType,string StorageKey) : IRequest<CatalogAssetAccessDto>;
public sealed record CatalogAssetAccessDto(string Url);

public sealed class UploadCatalogAudioHandler(IApplicationDbContext db,ICurrentUserService user,
    IFileStorageService storage,IAssetReconciliationService journal) : IRequestHandler<UploadCatalogAudioCommand,CatalogAssetDto>
{
    public async Task<CatalogAssetDto> Handle(UploadCatalogAudioCommand r,CancellationToken ct)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        var bank=await CatalogAuthoringAccess.BankAsync(db,r.BankType,ct);
        const int maxBytes=10*1024*1024;
        if(r.Length is <=0 or >maxBytes) throw new ValidationException("File","Choose an audio file up to 10 MB.");
        await using var memory=new MemoryStream();
        var buffer=new byte[81920];int count;
        while((count=await r.Content.ReadAsync(buffer,ct))>0)
        {
            if(memory.Length+count>maxBytes) throw new ValidationException("File","Choose an audio file up to 10 MB.");
            await memory.WriteAsync(buffer.AsMemory(0,count),ct);
        }
        var bytes=memory.ToArray();var extension=Path.GetExtension(r.FileName).ToLowerInvariant();
        var valid=extension switch
        {
            ".mp3"=>bytes.Length>=3 && (bytes.AsSpan(0,3).SequenceEqual("ID3"u8) || (bytes[0]==0xff && (bytes[1]&0xe0)==0xe0)),
            ".wav"=>bytes.Length>=12 && bytes.AsSpan(0,4).SequenceEqual("RIFF"u8) && bytes.AsSpan(8,4).SequenceEqual("WAVE"u8),
            ".m4a"=>bytes.Length>=12 && bytes.AsSpan(4,4).SequenceEqual("ftyp"u8),
            _=>false
        };
        if(!valid) throw new ValidationException("File","Choose a valid MP3, WAV or M4A recording.");
        var hash=Convert.ToHexStringLower(SHA256.HashData(bytes));
        var existing=await db.SourceDocumentVersions.AsNoTracking().FirstOrDefaultAsync(d=>d.BankId==bank.BankId && d.Sha256==hash && d.MediaType.StartsWith("audio/"),ct);
        if(existing is not null) return new(existing.Id,existing.StorageKey,await storage.GetPresignedUrlAsync(existing.StorageKey,TimeSpan.FromMinutes(5),ct));
        var fileName=Path.GetFileName(r.FileName);
        if(fileName.Length>240) fileName=fileName[^240..];
        var mime=extension==".mp3" ? "audio/mpeg" : extension==".wav" ? "audio/wav" : "audio/mp4";
        var key=storage.GenerateStorageKey(fileName);
        var logId=await journal.RecordOperationAsync("catalog_upload",key,null,bank.BankId,"CatalogSource",ct);
        memory.Position=0;
        await storage.UploadFileAtKeyAsync(memory,fileName,mime,key,ct);
        var source=new SourceDocumentVersion
        {
            BankId=bank.BankId,DocumentKey=$"audio:{Guid.NewGuid():N}",StorageKey=key,Sha256=hash,
            MediaType=mime,ByteSize=bytes.LongLength,Citation=fileName,UsageScope="Restricted",ExtractionStatus="NotRequired",CreatedBy=actor.Id
        };
        await db.ExecuteCatalogAuthoringAsync(async token=>{db.SourceDocumentVersions.Add(source);await db.SaveChangesAsync(token);},ct);
        await journal.MarkCompletedAsync(logId,ct);
        return new(source.Id,key,await storage.GetPresignedUrlAsync(key,TimeSpan.FromMinutes(5),ct));
    }
}

public sealed class GetCatalogAssetAccessHandler(IApplicationDbContext db,ICurrentUserService user,IFileStorageService storage)
    : IRequestHandler<GetCatalogAssetAccessQuery,CatalogAssetAccessDto>
{
    public async Task<CatalogAssetAccessDto> Handle(GetCatalogAssetAccessQuery r,CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        var bank=await CatalogAuthoringAccess.BankAsync(db,r.BankType,ct);
        if(string.IsNullOrWhiteSpace(r.StorageKey) || !await db.SourceDocumentVersions.AsNoTracking().AnyAsync(d=>d.BankId==bank.BankId && d.StorageKey==r.StorageKey,ct))
            throw new ForbiddenAccessException("The file does not belong to this catalog.");
        return new(await storage.GetPresignedUrlAsync(r.StorageKey,TimeSpan.FromMinutes(5),ct));
    }
}
