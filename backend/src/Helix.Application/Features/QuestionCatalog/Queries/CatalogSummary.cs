using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Queries;

public sealed record CatalogGroupSummary(string Id,string GroupKey,int SkillAreaId,string SkillCode,string AxisKind,
    string Code,string Name,string? Description,long? ObjectiveId,long? TopicId,int TotalCount,int ApprovedCount,
    int InReviewCount,int DraftCount,int NeedsChangesCount,int StimulusSetCount,
    IReadOnlyDictionary<string,int> CefrCounts,IReadOnlyDictionary<string,int> ApprovedCefrCounts,
    int EligibleCount,int PilotCount,string ReadinessStatus,IReadOnlyList<string> MissingCefrBands);
public sealed record CatalogBranchSummary(int SkillAreaId,string SkillCode,string SkillName,string AxisKind,
    string ItemFormat,int TotalCount,int ApprovedCount,int NeedsReviewCount,int StimulusSetCount,IReadOnlyList<CatalogGroupSummary> Groups);
public sealed record CatalogSummaryDto(long BankId,BankType BankType,string BankName,string ProtectedPurpose,
    int TotalItems,int StimulusSetCount,IReadOnlyDictionary<string,int> CefrCounts,IReadOnlyDictionary<string,int> ApprovedCefrCounts,
    int ApprovedCount,int InReviewCount,int DraftCount,int NeedsChangesCount,int UncategorizedCount,int EligibleCount,int PilotCount,
    bool StudentVisibilityReady,IReadOnlyList<CatalogBranchSummary> Skills,IReadOnlyList<CatalogObjectiveDto> Objectives,IReadOnlyList<CatalogTopicDto> Topics);
public sealed record GetCatalogSummaryQuery(BankType BankType) : IRequest<CatalogSummaryDto>;

public sealed class GetCatalogSummaryHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetCatalogSummaryQuery,CatalogSummaryDto>
{
    private static readonly string[] Bands=["PreA1","A1","A2","B1","B2","C1","C2"];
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
        var current=db.QuestionContentVersions.AsNoTracking().Where(q=>q.BankId==bank.BankId && q.DeletedAt==null &&
            !db.QuestionContentVersions.Any(v=>v.QuestionId==q.QuestionId && v.DeletedAt==null && v.VersionNumber>q.VersionNumber));
        var grouped=await current.GroupBy(q=>new{q.SkillAreaId,q.ReviewStatus,q.TargetCefr})
            .Select(g=>new{g.Key.SkillAreaId,g.Key.ReviewStatus,g.Key.TargetCefr,Count=g.Count()}).ToArrayAsync(ct);
        var activeSets=db.QuestionSetVersions.AsNoTracking().Where(s=>s.BankId==bank.BankId && s.DeletedAt==null && s.StimulusVersionId!=null &&
            !db.QuestionSetVersions.Any(v=>v.SetKey==s.SetKey && v.DeletedAt==null && v.VersionNumber>s.VersionNumber));
        var branches=new List<CatalogBranchSummary>();
        foreach(var skill in lookups.Skills)
        {
            var roots=lookups.Objectives.Where(o=>o.SkillCode==skill.SkillCode).ToArray();
            var groups=new List<CatalogGroupSummary>();
            var definitions=skill.SkillCode=="Vocabulary"
                ? lookups.Topics.Select(t=>(t.Code,t.Name,ObjectiveId:(long?)null,TopicId:(long?)t.Id)).ToArray()
                : roots.Select(o=>(o.Code,o.Name,ObjectiveId:(long?)o.Id,TopicId:(long?)null)).ToArray();
            foreach(var definition in definitions)
            {
                var objectiveIds=roots.Where(o=>o.Id==definition.ObjectiveId).SelectMany(o=>new[]{o.Id}.Concat(o.Children?.Select(c=>c.Id) ?? [])).ToArray();
                var questions=current.Where(q=>q.SkillAreaId==skill.SkillAreaId);
                questions=definition.TopicId is long topic
                    ? questions.Where(q=>db.QuestionTopicLinks.Any(t=>t.QuestionVersionId==q.Id && t.TopicId==topic))
                    : questions.Where(q=>q.Objectives.Any(o=>o.IsPrimary && objectiveIds.Contains(o.ObjectiveId)));
                var counts=await questions.GroupBy(q=>new{q.ReviewStatus,q.TargetCefr})
                    .Select(g=>new{g.Key.ReviewStatus,g.Key.TargetCefr,Count=g.Count()}).ToArrayAsync(ct);
                var total=counts.Sum(x=>x.Count); var approved=counts.Where(x=>x.ReviewStatus=="Approved").Sum(x=>x.Count);
                var setCount=await activeSets.CountAsync(s=>s.Items.Any(i=>questions.Select(q=>q.Id).Contains(i.QuestionVersionId)),ct);
                groups.Add(new(definition.Code,definition.Code,skill.SkillAreaId,skill.SkillCode,skill.AxisKind,definition.Code,definition.Name,
                    null,definition.ObjectiveId,definition.TopicId,total,approved,0,total-approved,0,setCount,
                    Counts(counts.Select(x=>(x.TargetCefr,x.Count))),Counts(counts.Where(x=>x.ReviewStatus=="Approved").Select(x=>(x.TargetCefr,x.Count))),
                    approved,0,approved>0 ? "ready" : "empty",[]));
            }
            var rows=grouped.Where(x=>x.SkillAreaId==skill.SkillAreaId).ToArray();
            var skillApproved=rows.Where(x=>x.ReviewStatus=="Approved").Sum(x=>x.Count);
            var skillTotal=rows.Sum(x=>x.Count);
            var skillSets=await activeSets.CountAsync(s=>s.Items.Any(i=>i.QuestionVersion.SkillAreaId==skill.SkillAreaId),ct);
            branches.Add(new(skill.SkillAreaId,skill.SkillCode,skill.SkillName,skill.AxisKind,skill.ItemFormat,
                skillTotal,skillApproved,skillTotal-skillApproved,skillSets,groups));
        }
        var all=grouped.Sum(x=>x.Count); var allApproved=grouped.Where(x=>x.ReviewStatus=="Approved").Sum(x=>x.Count);
        var eligible=await db.QuestionContentVersions.CountAsync(q=>q.BankId==bank.BankId && q.DeletedAt==null && q.IsCurrentForSelection && q.ReviewStatus=="Approved" && q.EligibilityStatus=="Eligible",ct);
        return new(bank.BankId,r.BankType,bank.Bank.Name,r.BankType==BankType.Placement ? "Placement" : "None",
            all,await activeSets.CountAsync(ct),Counts(grouped.Select(x=>(x.TargetCefr,x.Count))),
            Counts(grouped.Where(x=>x.ReviewStatus=="Approved").Select(x=>(x.TargetCefr,x.Count))),allApproved,0,all-allApproved,0,
            await current.CountAsync(q=>!q.Objectives.Any(o=>o.IsPrimary) || !db.QuestionTopicLinks.Any(t=>t.QuestionVersionId==q.Id),ct),eligible,0,false,branches,lookups.Objectives,lookups.Topics);
    }
}
