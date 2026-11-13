using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

internal static class NativeCatalogAuthoringAcceptance
{
    private sealed class Actor(long id) : ICurrentUserService
    {
        public string? UserId=>id.ToString(System.Globalization.CultureInfo.InvariantCulture);
        public string? Email=>null;public bool IsAuthenticated=>true;public string? IpAddress=>null;public string? UserAgent=>null;
    }
    private sealed class Reviewer : ICatalogAiReviewer
    {
        public Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions,CancellationToken cancellationToken=default)
            =>Task.FromResult(new CatalogAiCheckResult("Succeeded","synthetic-test","test-v1",[]));
    }
    private static void Require(bool condition,string message) { if(!condition) throw new InvalidOperationException(message); }

    internal static async Task RunAsync(ApplicationDbContext original,long coordinatorId)
    {
        var connection=original.Database.GetConnectionString()!;
        ApplicationDbContext Open()=>new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
        long secondId;
        await using(var db=Open())
        {
            foreach(var name in new[]{"Grammar","Vocabulary","Reading","Listening"})
                if(!await db.SkillAreas.AnyAsync(s=>s.Name==name)) db.SkillAreas.Add(new SkillArea{Name=name});
            var second=new User{FullName="Second catalog reviewer",Email=$"catalog-{Guid.NewGuid():N}@example.test",Role=UserRole.Coordinator,Status=UserStatus.Active};
            db.Users.Add(second);await db.SaveChangesAsync();secondId=second.Id;
        }
        var owner=new Actor(coordinatorId);var reviewer=new Actor(secondId);
        await using(var db=Open()) await new InitializeCatalogsHandler(db,owner).Handle(new(),default);
        await using(var db=Open()) await new InitializeCatalogsHandler(db,reviewer).Handle(new(),default);
        CatalogLookupDto lookups;
        await using(var db=Open())
        {
            Require(await db.CatalogBanks.CountAsync(b=>b.ManagementScope=="CoordinatorShared")==2,"Initialization duplicated the shared banks.");
            lookups=await new GetCatalogLookupsHandler(db,owner).Handle(new(),default);
        }
        var grammar=lookups.Skills.Single(s=>s.SkillCode=="Grammar");
        var input=new CatalogQuestionInput
        {
            BankType=BankType.Placement,SkillAreaId=grammar.SkillAreaId,SkillCode="Grammar",Type=QuestionType.SingleChoice,
            Prompt="Native authoring: Normally she walks, but today she ____ the bus.",TargetCefr="A2",
            DetailLabel="Present continuous",Options=[new("A","is taking",0,true),new("B","take",1,false)],
            Explanation=new("Today describes a temporary situation, so use the present continuous.")
        };
        CatalogMutationResult saved;
        await using(var db=Open()) saved=await new SaveCatalogQuestionHandler(db,owner).Handle(new(input),default);
        CatalogEntryDto entry;
        await using(var db=Open()) entry=await new GetCatalogEntryHandler(db,owner).Handle(new(BankType.Placement,saved.EntryId),default);
        Require(saved.UpdatedAt==entry.Item!.UpdatedAt,"Save returned a revision with different precision from PostgreSQL.");
        await using(var db=Open()) Require(!await db.Questions.Where(q=>q.Id==entry.Item!.QuestionId).Select(q=>q.IsActive).SingleAsync(),"A catalog carrier leaked into legacy selection.");
        CatalogCheckDto check;
        await using(var db=Open()) check=await new CheckCatalogEntryHandler(db,reviewer,new Reviewer()).Handle(new(BankType.Placement,saved.EntryId),default);
        Require(check.ExecutionStatus=="Succeeded" && check.Findings.Count==0,"A valid synthetic question failed its checks.");
        await using(var db=Open()) await new ApproveCatalogEntryHandler(db,reviewer).Handle(new(BankType.Placement,saved.EntryId,entry.Item!.UpdatedAt,check.Id,null),default);
        await using(var db=Open())
        {
            entry=await new GetCatalogEntryHandler(db,owner).Handle(new(BankType.Placement,saved.EntryId),default);
            Require(entry.Item!.ReviewStatus=="Approved" && entry.Item.EligibilityStatus=="Eligible","One approval did not release content.");
            Require(entry.Item.ReviewedByUserId==secondId,"The actual reviewing Coordinator was not recorded.");
            var grammarSet = await db.QuestionSetItems.Where(i => i.QuestionVersionId == entry.Item.Id).Select(i => i.SetVersionId).SingleAsync();
            Require(await db.Database.SqlQuery<bool>($"SELECT catalog_set_is_eligible({grammarSet}) AS \"Value\"").SingleAsync(),
                "Approved Grammar without a topic was not selectable.");
            var result=await new GetCatalogDirectoryHandler(db,owner).Handle(new(){BankType=BankType.Placement,Search="Native authoring",PageSize=20},default);
            Require(result.TotalCount==1 && result.Items.Single().Id==entry.Id,"Server directory did not return the saved question.");
            var summary=await new GetCatalogSummaryHandler(db,owner).Handle(new(BankType.Placement),default);
            Require(summary.TotalItems==1 && summary.ApprovedCount==1,"Directory and summary counts disagree.");
        }
        CatalogMutationResult duplicate;
        await using(var db=Open()) duplicate=await new SaveCatalogQuestionHandler(db,owner).Handle(new(input with{BankType=BankType.Practice}),default);
        await using(var db=Open())
        {
            var blocked=await new CheckCatalogEntryHandler(db,owner,new Reviewer()).Handle(new(BankType.Practice,duplicate.EntryId),default);
            Require(blocked.Findings.Any(f=>f.Code=="CATALOG_DUPLICATE_OTHER_BANK" && f.Severity=="blocker"),"An exact cross-bank duplicate was not blocked.");
        }
        CatalogMutationResult successor;
        await using(var db=Open()) successor=await new SaveCatalogQuestionHandler(db,owner).Handle(new(input with{SupersedesVersionId=entry.Item!.Id,Prompt=input.Prompt+" Choose carefully."}),default);
        CatalogEntryDto draft;
        await using(var db=Open()) draft=await new GetCatalogEntryHandler(db,owner).Handle(new(BankType.Placement,successor.EntryId),default);
        await using(var db=Open()) check=await new CheckCatalogEntryHandler(db,owner,new Reviewer()).Handle(new(BankType.Placement,successor.EntryId),default);
        await using(var db=Open()) await new SaveCatalogQuestionHandler(db,owner).Handle(new(input with{Id=draft.Item!.Id,ExpectedUpdatedAt=draft.Item.UpdatedAt,Prompt=input.Prompt+" Different revision."}),default);
        await using(var db=Open())
        {
            var changed=await new GetCatalogEntryHandler(db,owner).Handle(new(BankType.Placement,successor.EntryId),default);
            try
            {
                await new ApproveCatalogEntryHandler(db,owner).Handle(new(BankType.Placement,successor.EntryId,changed.Item!.UpdatedAt,check.Id,null),default);
                throw new InvalidOperationException("A stale quality check approved modified content.");
            }
            catch(ConflictException error) when(error.Code=="CATALOG_CHECK_STALE") { }
        }
        long setId;
        await using(var db=Open()) setId=await db.QuestionSetItems.Where(i=>i.QuestionVersionId==entry.Item!.Id).Select(i=>i.SetVersionId).SingleAsync();
        await using(var db=Open()) await new DeleteCatalogEntryHandler(db,reviewer).Handle(new(BankType.Placement,entry.Id,entry.Item!.UpdatedAt),default);
        await using(var db=Open())
        {
            var old=await db.QuestionContentVersions.SingleAsync(q=>q.Id==entry.Item!.Id);
            Require(old.DeletedAt!=null && !old.IsCurrentForSelection && old.ReviewStatus=="Approved","Deletion changed approval history or left selection enabled.");
            Require(await db.QuestionVersionOptions.AnyAsync(o=>o.QuestionVersionId==old.Id),"Deletion removed historical answer options.");
            var regular=await db.Database.SqlQuery<bool>($"SELECT catalog_set_is_eligible({setId}) AS \"Value\"").SingleAsync();
            var pinned=await db.Database.SqlQuery<bool>($"SELECT catalog_set_is_eligible({setId},false,true) AS \"Value\"").SingleAsync();
            Require(!regular && pinned,"Deletion either leaked into new selection or broke a pinned historical set.");
        }
        var vocabulary = lookups.Skills.Single(s => s.SkillCode == "Vocabulary");
        CatalogMutationResult labelLessVocab;
        await using (var db = Open())
        {
            labelLessVocab = await new SaveCatalogQuestionHandler(db, owner).Handle(new(input with
            { BankType = BankType.Practice, SkillCode = "Vocabulary", SkillAreaId = vocabulary.SkillAreaId,
              DetailLabel = null, Prompt = "Native vocabulary: Choose the meaning of reliable." }), default);
        }
        await using (var db = Open())
        {
            var checkResult = await new CheckCatalogEntryHandler(db, owner, new Reviewer()).Handle(new(BankType.Practice, labelLessVocab.EntryId), default);
            Require(checkResult.Findings.Count == 0, "Label-less vocabulary failed publication checks.");
        }
        Console.WriteLine("PASS: real catalog handlers; shared Coordinator review; dynamic skill IDs; durable drafts; server directory/summary; approve-to-use; cross-bank duplicates; stale check rejection; soft deletion and pinned history.");
    }
}
