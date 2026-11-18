using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

internal static class NativeCatalogDocumentAcceptance
{
    internal sealed class Reviewer : ICatalogAiReviewer
    {
        public Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions, CancellationToken ct)
            => Task.FromResult(new CatalogAiCheckResult("Succeeded", "synthetic-reviewer", "regression-test", []));
    }
    internal sealed class Actor(long id) : ICurrentUserService
    {
        public string? UserId => id.ToString(System.Globalization.CultureInfo.InvariantCulture);
        public string? Email => null; public bool IsAuthenticated => true; public string? IpAddress => null; public string? UserAgent => null;
    }
    internal sealed class Storage : IFileStorageService, ICatalogDocumentStorage
    {
        public int Uploads { get; private set; }
        public string GenerateStorageKey(string name) => $"synthetic/{Guid.NewGuid():N}/{name}";
        public Task<string> UploadFileAtKeyAsync(Stream stream, string name, string type, string key, CancellationToken ct = default) { Uploads++; return Task.FromResult(key); }
        public Task<string> UploadDocumentAtKeyAsync(Stream stream,string name,string mediaType,string key,CancellationToken ct)=>UploadFileAtKeyAsync(stream,name,mediaType,key,ct);
        public Task<string> GetPresignedUrlAsync(string key, TimeSpan? expiry = null, CancellationToken ct = default) => Task.FromResult("https://example.invalid/signed-test");
        public Task<string> GetPresignedDownloadUrlAsync(string key, string name, TimeSpan? expiry = null, CancellationToken ct = default) => GetPresignedUrlAsync(key, expiry, ct);
        public Task<bool> DeleteFileAsync(string key, CancellationToken ct = default) => Task.FromResult(true);
        public Task<Stream?> DownloadFileAsync(string key, CancellationToken ct = default) => Task.FromResult<Stream?>(null);
        public Task<string> CopyFileAsync(string key, string name, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<string> UploadFileAsync(Stream stream, string name, string type, CancellationToken ct = default) => throw new NotSupportedException();
    }
    internal sealed class Journal : IAssetReconciliationService
    {
        public Task<long> RecordOperationAsync(string type, string key, string? source, long? entity, string entityType, CancellationToken ct = default) => Task.FromResult(1L);
        public Task MarkCompletedAsync(long id, CancellationToken ct = default) => Task.CompletedTask;
        public Task MarkFailedAndCleanupAsync(long id, string error, CancellationToken ct = default) => Task.CompletedTask;
        public Task ReconcilePendingOrFailedLogsAsync(CancellationToken ct = default) => Task.CompletedTask;
    }
    private sealed class Generator : ICatalogQuestionGenerator
    {
        public Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r, CancellationToken ct)
        {
            var skill = r.Lookups.Skills.Single(s => s.SkillCode == "Grammar");
            var question = new CatalogQuestionInput { SkillAreaId = skill.SkillAreaId, SkillCode = "Grammar", TargetCefr = "A2",
                Prompt = "Document intake: Today she ____ at home.", DetailLabel = "Present continuous",
                Options = [new("A", "is studying", 0, true), new("B", "study", 1, false)], Explanation = new("Today describes a temporary action.") };
            return Task.FromResult(new CatalogGenerationResult("synthetic", "native-test", [new("p1", "question", question, null,
                [new(r.Sources[0].SegmentId, "The present continuous describes temporary actions.")], [])], false));
        }
    }
    private sealed class MalformedGenerator(string kind) : ICatalogQuestionGenerator
    {
        public async Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r,CancellationToken ct)
        {
            var result=await new Generator().GenerateAsync(r,ct);
            var proposal=result.Proposals.Single();
            proposal=kind switch
            {
                "reference"=>proposal with{References=[null!]},
                "option"=>proposal with{Question=proposal.Question! with{Options=[null!,new("B","study",1,false)]}},
                "skill"=>proposal with{Question=proposal.Question! with{SkillAreaId=999999}},
                _=>throw new ArgumentOutOfRangeException(nameof(kind))
            };
            return result with{Proposals=[proposal]};
        }
    }
    private sealed class GroupGenerator(string skillCode) : ICatalogQuestionGenerator
    {
        public Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r,CancellationToken ct)
        {
            var skill=r.Lookups.Skills.Single(s=>s.SkillCode==skillCode);
            var question=new CatalogQuestionInput { BankType=BankType.Placement,SkillCode=skillCode,SkillAreaId=skill.SkillAreaId,
                TargetCefr="A2",Prompt="When does the study room open?",
                Options=[new("A","At eight.",0,true),new("B","At nine.",1,false)],Explanation=new("The source states that the room opens at eight.") };
            const string passage="The study room opens at eight. It closes at five.";
            var set=new CatalogSetInput { BankType=BankType.Placement,SkillCode=skillCode,SkillAreaId=skill.SkillAreaId,Title="Study room opening hours",
                Stimulus=new(skillCode,"Study room",skillCode=="Reading"?passage:null,null,skillCode=="Listening"?passage:null,null,skillCode=="Listening"?2:0),
                Questions=[question,question with {Prompt="When does the study room close?",Options=[new("A","At five.",0,true),new("B","At six.",1,false)]}] };
            return Task.FromResult(new CatalogGenerationResult("synthetic","native-group-test",[new("group1","questionSet",null,set,
                [new(r.Sources[0].SegmentId,passage)],[])],false));
        }
    }
    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }

    internal static async Task RunAsync(ApplicationDbContext original, long coordinator)
    {
        var connection = original.Database.GetConnectionString()!;
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
        var actor = new Actor(coordinator); var storage = new Storage(); var journal = new Journal();
        var text = Encoding.UTF8.GetBytes("The present continuous describes temporary actions.\nChoose the appropriate tense to describe an action happening today.\nThe study room opens at eight. It closes at five.");
        CatalogDocumentDto source;
        await using (var db = Open())
            source = await new UploadCatalogDocumentHandler(db, actor, storage, journal, new CatalogDocumentReader(), storage)
                .Handle(new(BankType.Placement, new MemoryStream(text), "grammar.txt", text.Length), default);
        await using (var db = Open())
        {
            var again = await new UploadCatalogDocumentHandler(db, actor, storage, journal, new CatalogDocumentReader(), storage)
                .Handle(new(BankType.Placement, new MemoryStream(text), "copy.txt", text.Length), default);
            Require(again.Id == source.Id && storage.Uploads == 1, "Duplicate source created another object or document.");
        }
        Require(source.Size == text.Length && source.Segments.Count == 1, "Source metadata/text was not persisted.");
        var settings = new CatalogDocumentSettings("GenerateQuestions", [source.Id], ["Grammar"], ["A2"], 1, "", false, Guid.NewGuid().ToString("N"));
        CatalogDocumentJobDto job;
        await using (var db = Open()) job = await new StartCatalogDocumentJobHandler(db, actor).Handle(new(BankType.Placement, settings), default);
        await using (var db = Open())
        {
            var again = await new StartCatalogDocumentJobHandler(db, actor).Handle(new(BankType.Placement, settings), default);
            Require(again.Id == job.Id, "Starting the same request twice created another job.");
        }
        await using (var db = Open())
        {
            try { await new StartCatalogDocumentJobHandler(db, actor).Handle(new(BankType.Practice, settings with { IdempotencyKey = Guid.NewGuid().ToString("N") }), default); throw new InvalidOperationException("Cross-bank sources were accepted."); }
            catch (ForbiddenAccessException) { }
        }
        await using (var db = Open()) job = await new RunCatalogDocumentJobHandler(db, actor, new Generator()).Handle(new(BankType.Placement, job.Id), default);
        Require(job.Status == "Review" && job.Manifest.Proposals.Count == 1, "The persisted document run did not finish with real proposals.");
        var sourceJobId = job.Id;
        CatalogEntryDto entry;
        var input = job.Manifest.Proposals[0].Proposal.Question!;
        await using (var db = Open()) entry = await new SaveCatalogDocumentProposalHandler(db, actor).Handle(new(BankType.Placement, job.Id, "p1", input, null), default);
        Require(entry.Item!.ReviewStatus == "Draft" && entry.Item.ContentJobId == job.Id && entry.Item.OriginKind == "AI", "Generated content bypassed Draft or lost provenance.");
        await using (var db = Open())
        {
            var again = await new SaveCatalogDocumentProposalHandler(db, actor).Handle(new(BankType.Placement, job.Id, "p1", input, null), default);
            Require(again.Id == entry.Id, "Retrying proposal save duplicated the question.");
            Require(await db.ContentSourceReferences.AnyAsync(r => r.QuestionVersionId == entry.Item.Id && r.SourceSegmentId == source.Segments[0].Id), "The question lost its source evidence.");
        }
        await using (var db = Open())
        {
            try { await new SaveCatalogDocumentProposalHandler(db, actor).Handle(new(BankType.Placement, job.Id, "p1", input with { Prompt = "Concurrent edit without revision" }, null), default); throw new InvalidOperationException("Proposal overwrote content without its current revision."); }
            catch (ConflictException e) when (e.Code == "CATALOG_VERSION_CONFLICT") { }
        }
        await using (var db = Open())
        {
            var reading = await db.SkillAreas.SingleAsync(s => s.Name == "Reading");
            var child = input with { BankType = BankType.Placement, SkillAreaId = reading.Id, SkillCode = "Reading", OriginKind = "Manual", ContentJobId = null };
            var set = new CatalogSetInput { BankType = BankType.Placement, SkillAreaId = reading.Id, SkillCode = "Reading", Title = "Real grouped draft",
                Stimulus = new("Reading", "School study room", "Students can use the study room every weekday. The room opens at eight in the morning.", null, null, null, 0), Questions = [child, child with { Prompt = "When does the room open?" }] };
            var saved = await new SaveCatalogSetHandler(db, actor).Handle(new(set), default);
            Require(saved.EntryId.StartsWith("set-"), "The grouped authoring endpoint did not create a set.");
        }
        var cancelledSettings = settings with { IdempotencyKey = Guid.NewGuid().ToString("N") };
        await using(var db=Open())
        {
            var first=await new GetCatalogDirectoryHandler(db,actor).Handle(new(){BankType=BankType.Placement,PageSize=1,Sort="recent"},default);
            var second=await new GetCatalogDirectoryHandler(db,actor).Handle(new(){BankType=BankType.Placement,PageSize=1,PageNumber=2,Sort="recent"},default);
            Require(first.TotalCount>=2 && first.Items.Count==1 && second.Items.Count==1 && first.Items[0].Id!=second.Items[0].Id,"Server pages repeated or lost entries.");
            var byCode=await new GetCatalogDirectoryHandler(db,actor).Handle(new(){BankType=BankType.Placement,Search=$"Q-{entry.Item!.QuestionId:D5}",Sort="relevance"},default);
            Require(byCode.Items.Single().Id==entry.Id,"Question code search did not match the displayed logical code.");
            var bySource=await new GetCatalogDirectoryHandler(db,actor).Handle(new(){BankType=BankType.Placement,Search="grammar.txt",Sort="relevance"},default);
            Require(bySource.Items.Any(e=>e.Id==entry.Id),"Source filename search lost the generated question.");
        }
        await using (var db = Open()) job = await new StartCatalogDocumentJobHandler(db, actor).Handle(new(BankType.Placement, cancelledSettings), default);
        await using (var db = Open()) await new CancelCatalogDocumentJobHandler(db, actor).Handle(new(BankType.Placement, job.Id), default);
        await using (var db = Open())
        {
            job = await new RunCatalogDocumentJobHandler(db, actor, new Generator()).Handle(new(BankType.Placement, job.Id), default);
            Require(job.Status == "Cancelled" && job.Manifest.Proposals.Count == 0, "A cancelled job published a late result.");
        }
        foreach(var invalid in new[]{"reference","option","skill"})
        {
            await using var db=Open();
            var malformedJob=await new StartCatalogDocumentJobHandler(db,actor).Handle(new(BankType.Placement,settings with{IdempotencyKey=Guid.NewGuid().ToString("N")}),default);
            var result=await new RunCatalogDocumentJobHandler(db,actor,new MalformedGenerator(invalid)).Handle(new(BankType.Placement,malformedJob.Id),default);
            Require(result.Status=="Review" && result.Manifest.Proposals.Count==0 && result.Manifest.Partial,
                "Malformed AI output caused an exception or exposed an invalid proposal: "+invalid);
        }
        foreach(var skill in new[]{"Reading","Listening"})
        {
            CatalogDocumentJobDto groupedJob;
            await using(var db=Open())
            {
                groupedJob=await new StartCatalogDocumentJobHandler(db,actor).Handle(new(BankType.Placement,settings with{Skills=[skill],IdempotencyKey=Guid.NewGuid().ToString("N")}),default);
                groupedJob=await new RunCatalogDocumentJobHandler(db,actor,new GroupGenerator(skill)).Handle(new(BankType.Placement,groupedJob.Id),default);
                Require(groupedJob.Manifest.Proposals.Single().Proposal.Set!.Questions.Length==2,"Generated passage questions were split or discarded.");
            }
            if(skill=="Reading")
            {
                await using var db=Open();
                var groupedEntry=await new SaveCatalogDocumentProposalHandler(db,actor).Handle(new(BankType.Placement,groupedJob.Id,"p1",null,groupedJob.Manifest.Proposals[0].Proposal.Set),default);
                Require(groupedEntry.Set!.Questions.Length==2 && groupedEntry.Set.Stimulus.Text!.Contains("opens at eight",StringComparison.Ordinal),"A generated Reading draft lost its shared passage or children.");
            }
            else
            {
                long before;
                await using(var db=Open())
                {
                    before=await db.QuestionSetVersions.LongCountAsync();
                    try
                    {
                        await new SaveCatalogDocumentProposalHandler(db,actor).Handle(new(BankType.Placement,groupedJob.Id,"p1",null,groupedJob.Manifest.Proposals[0].Proposal.Set),default);
                        throw new InvalidOperationException("A generated transcript was saved as if it had real audio.");
                    }
                    catch(Helix.Application.Common.Exceptions.ValidationException){}
                }
                await using var read=Open();
                Require(await read.QuestionSetVersions.LongCountAsync()==before,"Missing audio left a partially saved set.");
                var retained=await new GetCatalogDocumentJobHandler(read,actor).Handle(new(BankType.Placement,groupedJob.Id),default);
                Require(retained.Manifest.Proposals.Count==1 && retained.Manifest.Proposals[0].SavedEntryId is null,"A Listening proposal was lost after requesting its missing audio.");
            }
        }
        await using (var db = Open())
        {
            var current = await new GetCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, entry.Id), default);
            Require(current.Item!.SourceSegmentId == source.Segments[0].Id, "The editor DTO omitted the source segment ID.");
            var saved = await new SaveCatalogQuestionHandler(db, actor).Handle(new(input with
            {
                BankType = BankType.Placement, Id = current.Item.Id, ExpectedUpdatedAt = current.Item.UpdatedAt,
                OriginKind = "AI", ContentJobId = sourceJobId, SourceSegmentId = null, Prompt = input.Prompt + " Revised."
            }), default);
            current = await new GetCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, saved.EntryId), default);
            Require(current.Item!.SourceSegmentId == source.Segments[0].Id && current.Item.SourceDocumentName == source.Name,
                "A normal edit discarded source provenance.");
        }
        await using (var db = Open())
        {
            var current = await new GetCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, entry.Id), default);
            var check = await new CheckCatalogEntryHandler(db, actor, new Reviewer()).Handle(new(BankType.Placement, entry.Id), default);
            await new ApproveCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, entry.Id, current.Item!.UpdatedAt, check.Id, "Reviewed source"), default);
        }
        CatalogMutationResult successor;
        await using (var db = Open())
            successor = await new SaveCatalogQuestionHandler(db, actor).Handle(new(input with
            {
                BankType = BankType.Placement, SupersedesVersionId = entry.Item!.Id,
                OriginKind = "AI", ContentJobId = sourceJobId, SourceSegmentId = null
            }), default);
        await using (var db = Open())
        {
            var current = await new GetCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, successor.EntryId), default);
            Require(current.Item!.SourceSegmentId == source.Segments[0].Id && await db.ContentSourceReferences.AnyAsync(r =>
                r.QuestionVersionId == current.Item.Id && r.SourceSegmentId == source.Segments[0].Id), "A successor discarded source references.");
            await new DeleteCatalogEntryHandler(db, actor).Handle(new(BankType.Placement, current.Id, current.Item.UpdatedAt), default);
        }
        foreach (var payload in new[] { input, input with { Prompt = "Changed proposal after removal" } })
        {
            await using var db = Open();
            var count = await db.QuestionContentVersions.CountAsync();
            try
            {
                await new SaveCatalogDocumentProposalHandler(db, actor).Handle(new(BankType.Placement, sourceJobId, "p1", payload, null), default);
                throw new InvalidOperationException("A removed saved proposal was silently recreated.");
            }
            catch (ConflictException error) when (error.Code == "CATALOG_SAVED_ENTRY_REMOVED") { }
            Require(await db.QuestionContentVersions.CountAsync() == count, "A removed-proposal retry added content.");
        }
        await using (var discardDb = Open())
        {
            await new DiscardCatalogDocumentProposalHandler(discardDb, actor).Handle(new(BankType.Placement, sourceJobId, "p1"), default);
            discardDb.ChangeTracker.Clear();
            var discarded = await new GetCatalogDocumentJobHandler(discardDb, actor).Handle(new(BankType.Placement, sourceJobId), default);
            Require(discarded.Manifest.Proposals.Single(p => p.Proposal.Id == "p1").Discarded, "Discarded proposal was not retained after reload.");
            await new DiscardCatalogDocumentProposalHandler(discardDb, actor).Handle(new(BankType.Placement, sourceJobId, "p1"), default);
        }
        Console.WriteLine("PASS: document jobs, editor/source round trips, successor provenance, removed-proposal retries, durable proposal discards, and generated Reading/Listening drafts. External AI/storage were stubbed.");
    }
}
