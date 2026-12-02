using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Queries;

public sealed record GetCatalogLookupsQuery : IRequest<CatalogLookupDto>;
public sealed class GetCatalogLookupsHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<GetCatalogLookupsQuery, CatalogLookupDto>
{
    public async Task<CatalogLookupDto> Handle(GetCatalogLookupsQuery request, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        return await CatalogReader.LookupsAsync(db, ct);
    }
}

public sealed record GetCatalogDirectoryQuery : IRequest<PagedResponse<CatalogEntryDto>>
{
    public BankType BankType { get; init; } = BankType.Placement;
    public string? Search { get; init; }
    public string? SkillCode { get; init; }
    public string? Cefr { get; init; }
    public string? ReviewStatus { get; init; }
    public string? OriginKind { get; init; }
    public string? Format { get; init; }
    public string? Sort { get; init; }
    public int PageNumber { get; init; } = 1;
    public int PageSize { get; init; } = 20;
}

public sealed class GetCatalogDirectoryValidator : AbstractValidator<GetCatalogDirectoryQuery>
{
    public GetCatalogDirectoryValidator()
    {
        RuleFor(x => x.BankType).Must(x => x is BankType.Placement or BankType.Practice);
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.Search).MaximumLength(300);
        RuleFor(x => x.ReviewStatus).Must(x => x is null or "" or "All" or "Draft" or "Approved");
        RuleFor(x => x.SkillCode).Must(x => x is null or "" or "Grammar" or "Vocabulary" or "Reading" or "Listening");
        RuleFor(x => x.Cefr).Must(x => x is null or "" or "All" or "PreA1" or "A1" or "A2" or "B1" or "B2" or "C1" or "C2");
        RuleFor(x => x.Format).Must(x => x is null or "" or "all" or "question" or "reading" or "listening");
        RuleFor(x => x.Sort).Must(x => x is null or "" or "recent" or "code" or "relevance");
    }
}

/// <summary>Values of the directory's origin filter that are not stored origins.</summary>
public static class CatalogDirectoryOrigins
{
    public const string SelfStudyAi = "SelfStudyAi";
    public const string Reported = "Reported";
}

internal sealed record DirectoryRow(string EntryKind, long VersionId, long SortCode, DateTimeOffset UpdatedAt);

public sealed class GetCatalogDirectoryHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<GetCatalogDirectoryQuery, PagedResponse<CatalogEntryDto>>
{
    public async Task<PagedResponse<CatalogEntryDto>> Handle(GetCatalogDirectoryQuery r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        var questions = db.QuestionContentVersions.AsNoTracking().Where(q => q.BankId == bank.BankId && q.DeletedAt == null);
        if (!string.IsNullOrWhiteSpace(r.SkillCode))
        {
            var skillId = await db.SkillAreas.Where(x => x.Name == r.SkillCode).Select(x => x.Id).SingleOrDefaultAsync(ct);
            questions = questions.Where(q => q.SkillAreaId == skillId);
        }
        if (!string.IsNullOrWhiteSpace(r.Cefr) && r.Cefr != "All") questions = questions.Where(q => q.TargetCefr == r.Cefr);
        // Two filters that are not an origin but sit beside it: questions the AI wrote for self-study (a coordinator's own AI drafts
        // are "AI" too), and questions students reported from self-study that nobody has closed.
        if (r.OriginKind == CatalogDirectoryOrigins.SelfStudyAi)
            questions = questions.Where(q => db.ContentJobs.Any(j => j.Id == q.ContentJobId && j.Kind == SelfStudy.Ai.SelfStudyAiNames.JobKind));
        else if (r.OriginKind == CatalogDirectoryOrigins.Reported)
            questions = questions.Where(q => db.SelfStudyQuestionReports.Any(x => x.QuestionVersionId == q.Id &&
                                                                                  x.Status == SelfStudy.SelfStudyReportStatuses.Open));
        else if (!string.IsNullOrWhiteSpace(r.OriginKind) && r.OriginKind != "All") questions = questions.Where(q => q.OriginKind == r.OriginKind);
        var term = r.Search?.Trim().ToLowerInvariant() ?? "";
        var termKey = CatalogDetailLabel.ToKey(r.Search);
        var questionCode = term.StartsWith("q-",StringComparison.Ordinal) && long.TryParse(term.AsSpan(2),out var qCode) ? (long?)qCode : null;
        var setCode = term.StartsWith("set-",StringComparison.Ordinal) && long.TryParse(term.AsSpan(4),out var sCode) ? (long?)sCode : null;
        if(questionCode is long code) questions=questions.Where(q=>q.QuestionId==code);
        else if (term.Length > 0 && setCode is null)
            questions = questions.Where(q => q.Prompt.ToLower().Contains(term) || q.Options.Any(o => o.Content.ToLower().Contains(term)) ||
                db.QuestionDetailLabels.Any(l => l.BankId == bank.BankId && l.QuestionId == q.QuestionId &&
                    (l.Label.ToLower().Contains(term) || (termKey.Length > 0 && l.LabelKey.Contains(termKey)))) ||
                db.SourceSegments.Any(s => s.Id == q.SourceSegmentId && (s.ExtractedText.ToLower().Contains(term) ||
                    db.SourceDocumentVersions.Any(d=>d.Id==s.DocumentVersionId && d.Citation.ToLower().Contains(term)))) ||
                db.QuestionSetItems.Any(i => i.QuestionVersionId == q.Id &&
                    (i.SetVersion.Title.ToLower().Contains(term) || db.ContentStimulusVersions.Any(s => s.Id == i.SetVersion.StimulusVersionId &&
                        ((s.Text != null && s.Text.ToLower().Contains(term)) || (s.Transcript != null && s.Transcript.ToLower().Contains(term)))))));

        var standalone = questions.Where(q => q.StimulusVersionId == null &&
            !db.QuestionContentVersions.Any(v => v.QuestionId == q.QuestionId && v.DeletedAt == null && v.VersionNumber > q.VersionNumber));
        var groups = db.QuestionSetVersions.AsNoTracking().Where(s => s.BankId == bank.BankId && s.DeletedAt == null &&
            s.StimulusVersionId != null && !db.QuestionSetVersions.Any(v => v.SetKey == s.SetKey && v.DeletedAt == null && v.VersionNumber > s.VersionNumber) &&
            s.Items.Any(i => questions.Select(q => q.Id).Contains(i.QuestionVersionId)));
        if (r.ReviewStatus is "Draft" or "Approved")
        {
            standalone = standalone.Where(q => q.ReviewStatus == r.ReviewStatus);
            groups = groups.Where(s => s.ReviewStatus == r.ReviewStatus);
        }
        if (r.Format is "reading" or "listening")
        {
            standalone = standalone.Where(q => false);
            var kind = r.Format == "reading" ? "Reading" : "Listening";
            groups = groups.Where(s => db.ContentStimulusVersions.Any(v => v.Id == s.StimulusVersionId && v.Kind == kind));
        }
        if (r.Format == "question") groups = groups.Where(s => false);
        if(setCode is long setId) { standalone=standalone.Where(q=>false);groups=groups.Where(s=>s.Id==setId); }
        var rows = standalone.Select(q => new { EntryKind="question", VersionId=q.Id, SortCode=q.QuestionId, q.UpdatedAt,
            Relevance=term.Length>0 && q.Prompt.ToLower().StartsWith(term) ? 3 : term.Length>0 && q.Prompt.ToLower().Contains(term) ? 2 : 0 })
            .Concat(groups.Select(s => new { EntryKind="questionSet", VersionId=s.Id, SortCode=s.Id, s.UpdatedAt,
                Relevance=term.Length>0 && s.Title.ToLower().StartsWith(term) ? 3 : term.Length>0 && (s.Title.ToLower().Contains(term) || s.Items.Any(i=>i.QuestionVersion.Prompt.ToLower().Contains(term))) ? 2 : 0 }));
        var count = await rows.CountAsync(ct);
        var ordered = r.Sort == "code"
            ? rows.OrderBy(x => x.SortCode).ThenBy(x => x.EntryKind).ThenBy(x => x.VersionId)
            : r.Sort=="relevance" && term.Length>0
                ? rows.OrderByDescending(x=>x.Relevance).ThenByDescending(x=>x.UpdatedAt).ThenBy(x=>x.EntryKind).ThenBy(x=>x.VersionId)
                : rows.OrderByDescending(x => x.UpdatedAt).ThenBy(x => x.EntryKind).ThenBy(x => x.VersionId);
        var pageRows = await ordered.Skip((r.PageNumber - 1) * r.PageSize).Take(r.PageSize).ToArrayAsync(ct);
        var page = pageRows.Select(x => new DirectoryRow(x.EntryKind,x.VersionId,x.SortCode,x.UpdatedAt)).ToArray();
        return new PagedResponse<CatalogEntryDto>
        {
            Items = await CatalogReader.EntriesAsync(db, bank.Bank, page, ct),
            PageNumber = r.PageNumber, PageSize = r.PageSize, TotalCount = count
        };
    }
}

public sealed record GetCatalogEntryQuery(BankType BankType, string EntryId) : IRequest<CatalogEntryDto>;
public sealed class GetCatalogEntryHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<GetCatalogEntryQuery, CatalogEntryDto>
{
    public async Task<CatalogEntryDto> Handle(GetCatalogEntryQuery r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        var (kind, id) = CatalogReader.ParseId(r.EntryId);
        var rows = new[] { new DirectoryRow(kind, id, id, DateTimeOffset.MinValue) };
        var result = await CatalogReader.EntriesAsync(db, bank.Bank, rows, ct);
        return result.SingleOrDefault() ?? throw new NotFoundException("Catalog entry", id);
    }
}
