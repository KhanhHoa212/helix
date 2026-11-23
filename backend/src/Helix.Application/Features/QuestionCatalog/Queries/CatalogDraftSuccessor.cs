using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Queries;

public sealed record GetCatalogDraftSuccessorQuery(BankType BankType,string EntryId) : IRequest<CatalogEntryDto?>;
public sealed class GetCatalogDraftSuccessorHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetCatalogDraftSuccessorQuery,CatalogEntryDto?>
{
    public async Task<CatalogEntryDto?> Handle(GetCatalogDraftSuccessorQuery r,CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db,user,ct);var bank=await CatalogAuthoringAccess.BankAsync(db,r.BankType,ct);
        var (kind,id)=CatalogReader.ParseId(r.EntryId);DirectoryRow? row;
        if(kind=="question")
        {
            var original=await db.QuestionContentVersions.AsNoTracking().SingleOrDefaultAsync(q=>q.Id==id && q.BankId==bank.BankId && q.DeletedAt==null,ct)
                ?? throw new NotFoundException("Question version",id);
            var draft=await db.QuestionContentVersions.AsNoTracking().Where(q=>q.QuestionId==original.QuestionId && q.DeletedAt==null && q.ReviewStatus=="Draft" && q.SealedAt==null)
                .OrderByDescending(q=>q.VersionNumber).FirstOrDefaultAsync(ct);
            row=draft is null ? null : new("question",draft.Id,draft.QuestionId,draft.UpdatedAt);
        }
        else
        {
            var original=await db.QuestionSetVersions.AsNoTracking().SingleOrDefaultAsync(q=>q.Id==id && q.BankId==bank.BankId && q.DeletedAt==null,ct)
                ?? throw new NotFoundException("Question set",id);
            var draft=await db.QuestionSetVersions.AsNoTracking().Where(q=>q.SetKey==original.SetKey && q.DeletedAt==null && q.ReviewStatus=="Draft" && q.SealedAt==null)
                .OrderByDescending(q=>q.VersionNumber).FirstOrDefaultAsync(ct);
            row=draft is null ? null : new("questionSet",draft.Id,draft.Id,draft.UpdatedAt);
        }
        return row is null ? null : (await CatalogReader.EntriesAsync(db,bank.Bank,[row],ct)).Single();
    }
}
