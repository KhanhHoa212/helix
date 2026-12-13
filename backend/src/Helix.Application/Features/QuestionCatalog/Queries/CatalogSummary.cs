using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Queries;

public sealed record CatalogBranchSummary(int SkillAreaId,string SkillCode,string SkillName,
    string ItemFormat,int TotalCount,int ApprovedCount,int NeedsReviewCount,int StimulusSetCount,
    IReadOnlyDictionary<string,int>? CefrCounts=null,IReadOnlyDictionary<string,int>? ApprovedCefrCounts=null,
    IReadOnlyList<string>? MissingCefrBands=null,IReadOnlyList<CatalogDetailLabelCountDto>? DetailLabels=null);
public sealed record CatalogSummaryDto(long BankId,BankType BankType,string BankName,string ProtectedPurpose,
    int TotalItems,int StimulusSetCount,IReadOnlyDictionary<string,int> CefrCounts,IReadOnlyDictionary<string,int> ApprovedCefrCounts,
    int ApprovedCount,int InReviewCount,int DraftCount,int NeedsChangesCount,int EligibleCount,int PilotCount,
    bool StudentVisibilityReady,IReadOnlyList<CatalogBranchSummary> Skills,
    // Skills the placement test draws on, so the catalog only warns about content it actually needs.
    IReadOnlyList<string> PlacementSkills);
public sealed record GetCatalogSummaryQuery(BankType BankType) : IRequest<CatalogSummaryDto>;

public sealed class GetCatalogSummaryHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetCatalogSummaryQuery,CatalogSummaryDto>
{
    private static readonly string[] Bands=["PreA1","A1","A2","B1","B2","C1","C2"];
    private static readonly string[] CorePlacementBands=["A1","A2","B1","B2"];
    private static Dictionary<string,int> Counts(IEnumerable<(string? Level,int Count)> rows)
    {
        var result=Bands.ToDictionary(b=>b,_=>0);
        foreach(var row in rows) if(row.Level is not null && result.ContainsKey(row.Level)) result[row.Level]+=row.Count;
        return result;
    }
    public async Task<CatalogSummaryDto> Handle(GetCatalogSummaryQuery r,CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        var bank=await CatalogAuthoringAccess.BankAsync(db,r.BankType,ct);
        var lookups=await CatalogReader.LookupsAsync(db,ct);
        var currentQuestions = await db.QuestionContentVersions.AsNoTracking()
            .Where(q => q.BankId == bank.BankId && q.DeletedAt == null &&
                !db.QuestionContentVersions.Any(v => v.QuestionId == q.QuestionId && v.DeletedAt == null && v.VersionNumber > q.VersionNumber))
            .Select(q => new { q.Id, q.QuestionId, q.SkillAreaId, q.ReviewStatus, q.TargetCefr })
            .ToArrayAsync(ct);

        var currentBaseQuestionIds = currentQuestions.Select(q => q.QuestionId).Distinct().ToArray();
        var detailLabelsByQuestion = currentBaseQuestionIds.Length == 0
            ? new Dictionary<long, string>()
            : (await db.QuestionDetailLabels.AsNoTracking()
                .Where(l => l.BankId == bank.BankId && currentBaseQuestionIds.Contains(l.QuestionId))
                .Select(l => new { l.QuestionId, l.Label })
                .ToArrayAsync(ct))
                .GroupBy(l => l.QuestionId)
                .ToDictionary(g => g.Key, g => g.First().Label);

        var activeSetItems = await db.QuestionSetVersions.AsNoTracking()
            .Where(s => s.BankId == bank.BankId && s.DeletedAt == null && s.StimulusVersionId != null &&
                !db.QuestionSetVersions.Any(v => v.SetKey == s.SetKey && v.DeletedAt == null && v.VersionNumber > s.VersionNumber))
            .Select(s => new
            {
                s.Id,
                QuestionIds = s.Items.Select(i => i.QuestionVersionId).ToArray(),
                SkillAreaIds = s.Items.Select(i => i.QuestionVersion.SkillAreaId).ToArray()
            })
            .ToArrayAsync(ct);

        var grouped = currentQuestions
            .GroupBy(q => new { q.SkillAreaId, q.ReviewStatus, q.TargetCefr })
            .Select(g => new { g.Key.SkillAreaId, g.Key.ReviewStatus, g.Key.TargetCefr, Count = g.Count() })
            .ToArray();

        var branches=new List<CatalogBranchSummary>();
        foreach(var skill in lookups.Skills)
        {
            var skillQuestions = currentQuestions.Where(q => q.SkillAreaId == skill.SkillAreaId).ToArray();
            var rows=grouped.Where(x=>x.SkillAreaId==skill.SkillAreaId).ToArray();
            var skillApproved=rows.Where(x=>x.ReviewStatus=="Approved").Sum(x=>x.Count);
            var skillTotal=rows.Sum(x=>x.Count);
            var skillSets = activeSetItems.Count(s => s.SkillAreaIds.Contains(skill.SkillAreaId));
            var skillCefrCounts = Counts(rows.Select(x => (x.TargetCefr, x.Count)));
            var skillApprovedCefrCounts = Counts(rows.Where(x => x.ReviewStatus == "Approved").Select(x => (x.TargetCefr, x.Count)));
            var missingCefrBands = CorePlacementBands.Where(band => skillApprovedCefrCounts.GetValueOrDefault(band) == 0).ToArray();
            var skillDetailLabels = skillQuestions
                .Select(q => detailLabelsByQuestion.GetValueOrDefault(q.QuestionId))
                .Where(label => !string.IsNullOrWhiteSpace(label))
                .GroupBy(label => label!, StringComparer.Ordinal)
                // The learning topic of the label (learning-profile plan 6.1): an "other" topic tells the coordinator the topic table does
                // not know the label yet; null for a skill without topics.
                .Select(g => new CatalogDetailLabelCountDto(g.Key, g.Count(), LearningTopics.Of(skill.SkillName, g.Key)))
                .OrderByDescending(x => x.Count)
                .ThenBy(x => x.Label, StringComparer.OrdinalIgnoreCase)
                .Take(50)
                .ToArray();
            branches.Add(new(skill.SkillAreaId,skill.SkillCode,skill.SkillName,skill.ItemFormat,
                skillTotal,skillApproved,skillTotal-skillApproved,skillSets,
                skillCefrCounts,skillApprovedCefrCounts,missingCefrBands,skillDetailLabels));
        }
        var all=grouped.Sum(x=>x.Count); var allApproved=grouped.Where(x=>x.ReviewStatus=="Approved").Sum(x=>x.Count);
        var eligible=await db.QuestionContentVersions.CountAsync(q=>q.BankId==bank.BankId && q.DeletedAt==null && q.IsCurrentForSelection && q.ReviewStatus=="Approved" && q.EligibilityStatus=="Eligible",ct);
        return new(bank.BankId,r.BankType,bank.Bank.Name,r.BankType==BankType.Placement ? "Placement" : "None",
            all,activeSetItems.Length,Counts(grouped.Select(x=>(x.TargetCefr,x.Count))),
            Counts(grouped.Where(x=>x.ReviewStatus=="Approved").Select(x=>(x.TargetCefr,x.Count))),allApproved,0,all-allApproved,0,
            eligible,0,false,branches,AdaptivePlacementPolicy.Skills);
    }
}
