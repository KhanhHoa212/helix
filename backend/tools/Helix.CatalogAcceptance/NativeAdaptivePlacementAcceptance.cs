using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Text.Json;
using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;

internal static class NativeAdaptivePlacementAcceptance
{
    private sealed class Actor(long id):ICurrentUserService
    {
        public string? UserId=>id.ToString();public string? Email=>null;public bool IsAuthenticated=>true;
        public string? IpAddress=>null;public string? UserAgent=>null;
    }
    private sealed class Reviewer:ICatalogAiReviewer
    {
        public Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> q,CancellationToken ct=default)=>
            Task.FromResult(new CatalogAiCheckResult("Succeeded","synthetic-engineering-fixture","test",[]));
    }
    private sealed class Clock:IDateTimeService { public DateTime UtcNow=>DateTime.UtcNow; }
    private sealed class Storage:IFileStorageService
    {
        public string GenerateStorageKey(string name)=>$"uploads/native-adaptive/{Guid.NewGuid():N}/{name}";
        public Task<string> UploadFileAtKeyAsync(Stream s,string n,string t,string key,CancellationToken ct=default)=>Task.FromResult(key);
        public Task<string> GetPresignedUrlAsync(string key,TimeSpan? expiry=null,CancellationToken ct=default)=>Task.FromResult("https://example.invalid/private-audio");
        public Task<string> GetPresignedDownloadUrlAsync(string key,string n,TimeSpan? expiry=null,CancellationToken ct=default)=>GetPresignedUrlAsync(key,expiry,ct);
        public Task<string> UploadFileAsync(Stream s,string n,string t,CancellationToken ct=default)=>Task.FromResult(GenerateStorageKey(n));
        public Task<bool> DeleteFileAsync(string key,CancellationToken ct=default)=>Task.FromResult(true);
        public Task<Stream?> DownloadFileAsync(string key,CancellationToken ct=default)=>Task.FromResult<Stream?>(null);
        public Task<string> CopyFileAsync(string key,string n,CancellationToken ct=default)=>throw new NotSupportedException();
    }
    private sealed class Journal:IAssetReconciliationService
    {
        public Task<long> RecordOperationAsync(string t,string key,string? s,long? id,string e,CancellationToken ct=default)=>Task.FromResult(1L);
        public Task MarkCompletedAsync(long id,CancellationToken ct=default)=>Task.CompletedTask;
        public Task MarkFailedAndCleanupAsync(long id,string error,CancellationToken ct=default)=>Task.CompletedTask;
        public Task ReconcilePendingOrFailedLogsAsync(CancellationToken ct=default)=>Task.CompletedTask;
    }
    private sealed class FeedbackProvider : IPlacementFeedbackGenerator
    {
        public int Calls { get; private set; }
        public bool Fail { get; set; }
        public Task<PlacementFeedbackGeneration> GenerateAsync(AdaptivePlacementResult result,
            IReadOnlyList<PlacementReviewItem> questions, string language, CancellationToken cancellationToken)
        {
            Calls++;
            if (Fail) return Task.FromResult(new PlacementFeedbackGeneration("engineering-fixture", null, "ADAPTIVE_AI_FAILED"));
            var item = questions.First(q => q.Earned is not null);
            return Task.FromResult(new PlacementFeedbackGeneration("engineering-fixture", new("Practice the tested skills.",
                ["A supported observation."], ["Review the example."], [new(item.ItemId, "This response is present in the saved attempt.")]), null));
        }
    }
    private static void Require(bool condition,string text){if(!condition)throw new InvalidOperationException(text);}
    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var directory=Convert.ToString(await new NpgsqlCommand("SHOW data_directory",admin).ExecuteScalarAsync())!.Replace('\\','/');
        Require(directory.EndsWith("/helix-catalog-v2-native/data",StringComparison.OrdinalIgnoreCase),"Refusing a non-test cluster.");
        var name="helix_adaptive_acceptance_"+Guid.NewGuid().ToString("N");
        await new NpgsqlCommand($"CREATE DATABASE \"{name}\"",admin).ExecuteNonQueryAsync();
        var cs=new NpgsqlConnectionStringBuilder(admin.ConnectionString){Database=name}.ConnectionString;
        ApplicationDbContext Open()=>new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(cs).Options);
        try
        {
            long coordinator,learner,other,programId;
            await using(var db=Open())
            {
                await db.Database.MigrateAsync();
                var c=new User{FullName="Adaptive reviewer",Email="adaptive-coordinator@example.test",Role=UserRole.Coordinator,Status=UserStatus.Active};
                var s=new User{FullName="Adaptive learner",Email="adaptive-student@example.test",Role=UserRole.Student,Status=UserStatus.Active};
                var o=new User{FullName="Other learner",Email="adaptive-other@example.test",Role=UserRole.Student,Status=UserStatus.Active};
                db.Users.AddRange(c,s,o);foreach(var skill in AdaptivePlacementPolicy.Skills.Concat(AdaptivePlacementPolicy.DeferredSkills))db.SkillAreas.Add(new(){Name=skill});
                await db.SaveChangesAsync();coordinator=c.Id;learner=s.Id;other=o.Id;
                var program=new Helix.Domain.Entities.Program{Name="Adaptive scope fixture",Status=ProgramStatus.Active,CoordinatorId=c.Id};
                var course=new Course{Name="Scope course",Program=program,Level=CourseLevel.Beginner};
                var cls=new Class{Name="Scope class",Course=course};
                db.Enrollments.Add(new(){StudentId=s.Id,Class=cls});await db.SaveChangesAsync();programId=program.Id;
                await new InitializeCatalogsHandler(db,new Actor(coordinator)).Handle(new(),default);
            }
            var actor=new Actor(coordinator);var student=new Actor(learner);var storage=new Storage();
            CatalogLookupDto lookups;
            await using(var db=Open()) lookups=await new GetCatalogLookupsHandler(db,actor).Handle(new(),default);
            // Routing needs a full window (four questions) at every level it moves between, so each level holds four questions
            // per skill. Grammar also has a single PreA1 question: too thin to route on, as in the real bank.
            foreach(var skill in AdaptivePlacementPolicy.Skills)
            foreach(var level in new[]{"PreA1","A1","A2"})
            {
                if(level=="PreA1" && skill!="Grammar") continue;
                var area=lookups.Skills.Single(s=>s.SkillCode==skill);
                CatalogQuestionInput Question(int number)=>new(){BankType=BankType.Placement,SkillCode=skill,SkillAreaId=area.SkillAreaId,
                    TargetCefr=level,DetailLabel="Fixture detail",
                    Prompt=$"{skill} {level} fixture {number}: choose the stated opening time.",
                    Options=[new("A","Eight o'clock.",0,true),new("B","Nine o'clock.",1,false)],Explanation=new("The notice explicitly states eight o'clock.")};
                if(skill is "Grammar" or "Vocabulary")
                    for(var n=1;n<=(level=="PreA1"?1:4);n++)
                    {
                        CatalogMutationResult saved;
                        await using(var db=Open())saved=await new SaveCatalogQuestionHandler(db,actor).Handle(new(Question(n)),default);
                        await ApproveAsync(saved);
                    }
                else
                for(var setIndex=0;setIndex<2;setIndex++)
                {
                    string? audio=null;
                    if(skill=="Listening")
                    {
                        var bytes=new byte[48];"RIFF"u8.CopyTo(bytes);"WAVE"u8.CopyTo(bytes.AsSpan(8));bytes[47]=(byte)(level=="A1"?1:2);
                        await using var db=Open();audio=(await new UploadCatalogAudioHandler(db,actor,storage,new Journal()).Handle(new(BankType.Placement,new MemoryStream(bytes),"fixture.wav",bytes.Length),default)).StorageKey;
                    }
                    var text=$"{skill} {level} engineering fixture {setIndex}: The study room opens at eight o'clock.";
                    var set=new CatalogSetInput {BankType=BankType.Placement,SkillCode=skill,SkillAreaId=area.SkillAreaId,Title=$"{skill} {level} {setIndex}",
                        Stimulus=new(skill,$"{skill} {level}",skill=="Reading"?text:null,audio,skill=="Listening"?text:null,null,skill=="Listening"?2:0),Questions=[Question(setIndex*2+1),Question(setIndex*2+2)]};
                    CatalogMutationResult saved;
                    await using(var db=Open())saved=await new SaveCatalogSetHandler(db,actor).Handle(new(set),default);
                    await ApproveAsync(saved);
                }
            }
            async Task ApproveAsync(CatalogMutationResult saved)
            {
                CatalogCheckDto check;
                await using(var db=Open())check=await new CheckCatalogEntryHandler(db,actor,new Reviewer()).Handle(new(BankType.Placement,saved.EntryId),default);
                Require(check.ExecutionStatus=="Succeeded" && !check.Findings.Any(f=>f.Severity=="blocker"),"Fixture content failed authoring checks.");
                await using(var db=Open())await new ApproveCatalogEntryHandler(db,actor).Handle(new(BankType.Placement,saved.EntryId,saved.UpdatedAt,check.Id,"Engineering fixture only; external educational review is stubbed."),default);
            }
            var policy=new PlacementPolicyInput("A1",["PreA1","A1","A2"],12,24,4,30,2,4,75,50,3);
            await using(var db=Open())
            {
                try{await new PublishPlacementPolicyHandler(db,actor).Handle(new(policy with{MinimumItems=32,MaximumItems=32},null),default);
                    throw new InvalidOperationException("A pool smaller than the minimum total was published.");}
                catch(ConflictException e)when(e.Code=="ADAPTIVE_POOL_INCOMPLETE"){}
            }
            PlacementConfiguration configuration;
            await using(var db=Open())configuration=await new PublishPlacementPolicyHandler(db,actor).Handle(new(policy,null),default);
            Require(!configuration.LegacyRetired && configuration.Capacity.All(c=>c.QuestionCount==(c.SkillCode=="Grammar"?9:8)),"Publishing silently cut over legacy or lost pool coverage.");
            await using(var db=Open())
            {
                var repeated=await new PublishPlacementPolicyHandler(db,actor).Handle(new(policy with{AllowedLevels=["A2","A1","PreA1"]},configuration.PublishedId),default);
                Require(repeated.PublishedId==configuration.PublishedId && await db.AssessmentDeliveryConfigs.CountAsync()==1,
                    "Publishing an unchanged policy created a new test or reset the attempt allowance.");
            }
            await using(var db=Open())
            {
                Require(!(await new GetAdaptivePlacementAvailabilityHandler(db,student).Handle(new(),default)).Available,"Student entry opened before explicit activation.");
                await new ActivatePlacementHandler(db,actor).Handle(new(configuration.PublishedId!.Value),default);
            }
            AdaptivePlacementState state;
            await using(var db=Open())state=await new StartAdaptivePlacementHandler(db,student).Handle(new(),default);
            var attemptId=state.AttemptId;
            await using(var db=Open())
            {
                var assessment=await db.Assessments.SingleAsync(a=>a.Id==db.AssessmentAttempts.Where(t=>t.Id==attemptId).Select(t=>t.AssessmentId).Single());
                try{await new Helix.Application.Features.Assessments.Commands.DeleteAssessment.DeleteAssessmentCommandHandler(db,actor).Handle(new(assessment.Id),default);
                    throw new InvalidOperationException("A legacy delete removed adaptive history.");}
                // Adaptive tests keep Purpose=Placement, so the retired fixed-paper guard answers before the adaptive guard.
                catch(ConflictException e)when(e.Code=="CATALOG_LEGACY_PLACEMENT_RETIRED"){}
                try{await new Helix.Application.Features.Assessments.Commands.ArchiveAssessment.ArchiveAssessmentCommandHandler(db,actor).Handle(new(assessment.Id,assessment.UpdatedAt),default);
                    throw new InvalidOperationException("A legacy archive disabled a published adaptive policy.");}
                catch(ConflictException e)when(e.Code=="ADAPTIVE_ATTEMPT_REQUIRED"){}
            }
            await using(var db=Open())
            {
                try{await new Helix.Application.Features.Assessments.Commands.SubmitAttempt.SubmitAttemptCommandHandler(db,student).Handle(new(attemptId),default);
                    throw new InvalidOperationException("The legacy grader accepted an adaptive attempt.");}
                catch(ConflictException e)when(e.Code=="ADAPTIVE_ATTEMPT_REQUIRED"){}
            }
            await using(var db=Open())Require((await new StartAdaptivePlacementHandler(db,student).Handle(new(),default)).AttemptId==attemptId,"Double start duplicated an attempt.");
            var original=state;
            await using (var db = Open())
            {
                try { await new GetPlacementReviewHandler(db, student).Handle(new(attemptId), default);
                    throw new InvalidOperationException("Answer review opened before completion."); }
                catch (ConflictException e) when (e.Code == "ADAPTIVE_RESULT_PENDING") {}
                var prematureProvider = new FeedbackProvider();
                try { await new GeneratePlacementFeedbackHandler(db, student, prematureProvider).Handle(new(attemptId, "en"), default);
                    throw new InvalidOperationException("AI feedback opened before completion."); }
                catch (ConflictException e) when (e.Code == "ADAPTIVE_RESULT_PENDING") {}
                Require(prematureProvider.Calls == 0, "The provider received an in-progress test.");
            }
            var answer=new PlacementAnswer(state.Block!.Questions[0].ItemId,["A"]);
            await using(var db=Open())state=await new SaveAdaptivePlacementAnswersHandler(db,student).Handle(new(attemptId,state.Block.Id,state.Revision,[answer]),default);
            await using(var db=Open())
            {
                var refreshed=await new GetAdaptivePlacementStateHandler(db,student).Handle(new(attemptId),default);
                Require(refreshed.Block!.Questions[0].SelectedKeys.SequenceEqual(new[]{"A"}),"Refreshing lost saved draft answers.");
                try{await new SaveAdaptivePlacementAnswersHandler(db,student).Handle(new(attemptId,original.Block!.Id,original.Revision,[answer with{OptionKeys=["B"]}]),default);throw new InvalidOperationException("Stale save overwrote answers.");}
                catch(ConflictException e)when(e.Code=="ADAPTIVE_REVISION_CONFLICT"){}
            }
            await using(var db=Open())
            {
                try{await new GetAdaptivePlacementStateHandler(db,new Actor(other)).Handle(new(attemptId),default);throw new InvalidOperationException("Another learner read an attempt.");}
                catch(NotFoundException){}
            }
            var serialized=JsonSerializer.Serialize(state,new JsonSerializerOptions(JsonSerializerDefaults.Web));
            foreach(var secret in new[]{"isCorrect","explanation","transcript","audioStorageKey","targetCefr"})
                Require(!serialized.Contains('"'+secret+'"',StringComparison.Ordinal),"The running test leaked "+secret);
            long? previousBlock=null;long previousRevision=0;PlacementAnswer[] previousAnswers=[];
            while(state.Status=="Running")
            {
                Require(state.DeliveredItems<=policy.MaximumItems,"Allocation exceeded the question budget.");
                var block=state.Block!;
                if(block.HasAudio)
                {
                    await using(var db=Open())
                    {
                        var first=await new RequestAdaptivePlacementAudioHandler(db,student,storage).Handle(new(attemptId,block.Id,"grant-one"),default);
                        var retry=await new RequestAdaptivePlacementAudioHandler(db,student,storage).Handle(new(attemptId,block.Id,"grant-one"),default);
                        Require(first.GrantNumber==1 && retry.GrantNumber==1,"Retry consumed another audio grant.");
                    }
                    await using(var db=Open())await new RequestAdaptivePlacementAudioHandler(db,student,storage).Handle(new(attemptId,block.Id,"grant-two"),default);
                    await using(var db=Open())
                    {
                        try{await new RequestAdaptivePlacementAudioHandler(db,student,storage).Handle(new(attemptId,block.Id,"grant-three"),default);throw new InvalidOperationException("Audio grant limit was bypassed.");}
                        catch(ConflictException e)when(e.Code=="ADAPTIVE_AUDIO_LIMIT"){}
                    }
                }
                Require(block.Questions.Count == 1, "A running per-item test exposed a future question.");
                var answers=block.Questions.Select(q=>new PlacementAnswer(q.ItemId,["A"])).ToArray();
                previousBlock=block.Id;previousRevision=state.Revision;previousAnswers=answers;
                await using(var db=Open())state=await new SubmitAdaptivePlacementBlockHandler(db,student).Handle(new(attemptId,block.Id,state.Revision,answers),default);
                await using(var db=Open())
                {
                    var retry=await new SubmitAdaptivePlacementBlockHandler(db,student).Handle(new(attemptId,previousBlock.Value,previousRevision,previousAnswers),default);
                    Require(retry.Revision==state.Revision && retry.Block?.Id==state.Block?.Id,"Retry submitted the next block or allocated twice.");
                }
            }
            await using(var db=Open())
            {
                var result=await new GetAdaptivePlacementResultHandler(db,student).Handle(new(attemptId),default);
                Require(result.Maximum==24 && result.Earned==24 && result.Skills.All(s=>s.Count==8) && result.EstimationStatus=="Provisional" && result.EstimatedCefr=="A2" && result.NotReachedLevel is null,"Result did not match immutable response evidence.");
                Require(await db.ResultEstimates.CountAsync(e=>e.AttemptId==attemptId)==1,"Result retries created multiple current results.");
                Require(!await db.AssessmentResults.AnyAsync(e=>e.AttemptId==attemptId),"An adaptive result fabricated a legacy default CEFR.");
                var bankId=await db.CatalogBanks.Where(b=>b.Bank.Type==BankType.Placement).Select(b=>b.BankId).SingleAsync();
                var legacy=new Assessment{Title="Historical legacy fixture",Purpose=AssessmentPurpose.Placement,BankId=bankId,CreatedBy=coordinator};
                db.Assessments.Add(legacy);await db.SaveChangesAsync();
                var legacyAttempt=new AssessmentAttempt{AssessmentId=legacy.Id,StudentId=other,Status=AttemptStatus.Graded};
                db.AssessmentAttempts.Add(legacyAttempt);await db.SaveChangesAsync();
                db.AssessmentResults.Add(new(){AssessmentId=legacy.Id,AttemptId=legacyAttempt.Id,StudentId=other,UsedForMatching=true,
                    TotalScore=0,MaxScore=2,Percent=0,CefrLevel=CefrLevel.A1,SuggestedLevel=CourseLevel.Beginner,SkillScores="{\"1\":{\"earned\":0,\"max\":2,\"percent\":0}}"});
                await db.SaveChangesAsync();
                var overview=await new GetPlacementOverviewQueryHandler(db).Handle(new(),default);
                var row=overview.Items.Single(r=>r.StudentId==learner);
                Require(row.HasResult && row.TotalScore==24 && row.EstimatedCefr=="A2",
                    "Coordinator overview lost the adaptive result: "+AdaptivePlacementPolicy.Write(row));
                // The retired fixed-paper result of the other learner is kept in the database but is not shown any more.
                var legacyRow=overview.Items.Single(r=>r.StudentId==other);
                Require(row.SkillScores is not null && !legacyRow.HasResult && legacyRow.SkillScores is null && overview.Summary.ResultCount==1,
                    "A retired fixed-paper result leaked into the overview, or the adaptive skill evidence or summary was lost.");
                var history=await new GetPlacementHistoryHandler(db,actor).Handle(new(learner),default);
                Require(history.TotalCount==1 && !string.IsNullOrEmpty(history.Items.Single().EstimatedCefr),
                    "Paged placement history lost the adaptive result.");
                var scoped=await new GetPlacementOverviewQueryHandler(db).Handle(new(ProgramId:programId),default);
                Require(scoped.Items.Count==1 && scoped.Items.Single().StudentId==learner && scoped.Items.Single().HasResult,
                    "Filtering the enrolled program lost the global adaptive result or leaked another learner.");
                var scopedHistory=await new GetPlacementHistoryHandler(db,actor).Handle(new(learner,programId),default);
                Require(scopedHistory.TotalCount==1,"Program-filtered history disagreed with the overview.");
                Require((await new GetPlacementHistoryHandler(db,actor).Handle(new(other,programId),default)).TotalCount==0,
                    "Program-filtered history included a result outside the selected program.");
                var review = await new GetPlacementReviewHandler(db, student).Handle(new(attemptId), default);
                Require(review.Count == 24 && review.All(q => q.Earned is not null && q.CorrectKeys.Length == 1), "The final answer review lost immutable evidence.");
                var provider = new FeedbackProvider { Fail = true };
                var failedFeedback = await new GeneratePlacementFeedbackHandler(db, student, provider).Handle(new(attemptId, "en"), default);
                Require(failedFeedback.Status == "Failed" && await db.ResultEstimates.AnyAsync(result => result.AttemptId == attemptId),
                    "An AI failure damaged the scored result or could not be retried.");
                provider.Fail = false;
                var feedback = await new GeneratePlacementFeedbackHandler(db, student, provider).Handle(new(attemptId, "en"), default);
                Require(feedback.Status == "Completed" && feedback.Content!.Evidence.All(e => review.Any(q => q.ItemId == e.ItemId)), "AI feedback lost its answer evidence.");
                await new GeneratePlacementFeedbackHandler(db, student, provider).Handle(new(attemptId, "en"), default);
                Require(provider.Calls == 2, "Refreshing a completed AI summary invoked the provider again.");
                var translated = await new GeneratePlacementFeedbackHandler(db, student, provider).Handle(new(attemptId, "vi"), default);
                Require(translated.Language == "vi" && provider.Calls == 3 && await db.PlacementResultFeedback.CountAsync() == 2,
                    "Language-specific feedback was not stored independently.");
                // A saved result holds back a new test for the retake wait (5 days for students; 0 while the test itself is being
                // tested, in which case the retake is simply open and the checks below prove it): availability says until when,
                // and starting is refused.
                var wait = AdaptivePlacementPolicy.RetakeCooldown;
                if (wait > TimeSpan.Zero)
                {
                    var waiting = await new GetAdaptivePlacementAvailabilityHandler(db, student).Handle(new(), default);
                    Require(!waiting.Available && waiting.Reason == "ADAPTIVE_RETAKE_COOLDOWN" && waiting.ResumeAttemptId is null &&
                        waiting.RetakeAvailableAt > DateTimeOffset.UtcNow.Add(wait).AddDays(-1) && waiting.RetakeAvailableAt <= DateTimeOffset.UtcNow.Add(wait).AddMinutes(1),
                        "Availability did not say when a new test can start after a saved result.");
                    try { await new StartAdaptivePlacementHandler(db, student).Handle(new(), default);
                        throw new InvalidOperationException("A new test started inside the retake cooldown."); }
                    catch (ConflictException e) when (e.Code == "ADAPTIVE_RETAKE_COOLDOWN") {}
                    Require(await db.AssessmentAttempts.CountAsync(a => a.StudentId == learner) == 1, "A refused start left an attempt behind.");
                    // Let the wait pass. Results are immutable, so move the clock on this disposable database directly.
                    var passed = (int)Math.Ceiling(wait.TotalDays) + 1;
                    await db.Database.ExecuteSqlRawAsync("ALTER TABLE result_estimates DISABLE TRIGGER USER");
                    await db.Database.ExecuteSqlRawAsync($"UPDATE result_estimates SET created_at = created_at - interval '{passed} days'");
                    await db.Database.ExecuteSqlRawAsync("ALTER TABLE result_estimates ENABLE TRIGGER USER");
                    db.ChangeTracker.Clear();
                }
                var open = await new GetAdaptivePlacementAvailabilityHandler(db, student).Handle(new(), default);
                Require(open.Available && open.RetakeAvailableAt is null && open.Reason is null, "The retake stayed closed after the wait.");
                var retake = await new StartAdaptivePlacementHandler(db, student).Handle(new(), default);
                Require(retake.AttemptId != attemptId && (await db.AssessmentAttempts.SingleAsync(a => a.Id == retake.AttemptId)).AttemptNumber == 2,
                    "Retaking the test did not create an independent numbered attempt.");
                Require((await new StartAdaptivePlacementHandler(db, student).Handle(new(), default)).AttemptId == retake.AttemptId,
                    "Repeated start created concurrent retakes.");
                var running = await new GetAdaptivePlacementAvailabilityHandler(db, student).Handle(new(), default);
                Require(running.ResumeAttemptId == retake.AttemptId && running.ResumeExpiresAt > DateTimeOffset.UtcNow.AddMinutes(25),
                    "A test with time left was not offered for resuming, or did not say when it ends.");
            }
            // Each step below uses its own context: a refused request rolls its transaction back but leaves the tracked
            // changes of that context behind, which a request of its own never reuses.
            await using(var db = Open())
            {
                var fresh = await new GetAdaptivePlacementStateHandler(db, student).Handle(new((await db.AssessmentAttempts.Where(a => a.StudentId == learner)
                    .OrderByDescending(a => a.AttemptNumber).FirstAsync()).Id), default);
                try { await new FinishAdaptivePlacementHandler(db, student).Handle(new(fresh.AttemptId, fresh.Revision, fresh.Block!.Id, []), default);
                    throw new InvalidOperationException("A test with almost nothing answered was finished into a result."); }
                catch (ConflictException e) when (e.Code == "ADAPTIVE_FINISH_TOO_EARLY") {}
            }
            long cancelledId;
            await using(var db = Open())
            {
                cancelledId = (await db.AssessmentAttempts.Where(a => a.StudentId == learner).OrderByDescending(a => a.AttemptNumber).FirstAsync()).Id;
                Require((await db.AssessmentAttempts.AsNoTracking().SingleAsync(a => a.Id == cancelledId)).Status == AttemptStatus.InProgress,
                    "A refused finish changed the test.");
                var cancelled = await new CancelAdaptivePlacementHandler(db, student).Handle(new(cancelledId), default);
                Require(cancelled.Status == "Cancelled" && cancelled.Block is null, "Quitting did not end the test.");
            }
            await using(var db = Open())
            {
                var row = await db.AssessmentAttempts.AsNoTracking().SingleAsync(a => a.Id == cancelledId);
                Require(row.Status == AttemptStatus.Cancelled && row.SubmittedAt is not null && !await db.ResultEstimates.AnyAsync(e => e.AttemptId == cancelledId),
                    "A cancelled test left a result behind or no end time.");
                Require(await db.DeliveryBlocks.Where(b => b.AssessmentAttemptId == cancelledId).AllAsync(b => b.Status != "Delivered"),
                    "A cancelled test kept a question on screen.");
                Require((await new CancelAdaptivePlacementHandler(db, student).Handle(new(cancelledId), default)).Status == "Cancelled",
                    "Quitting twice failed instead of reporting the test as cancelled.");
                var availability = await new GetAdaptivePlacementAvailabilityHandler(db, student).Handle(new(), default);
                Require(availability.ResumeAttemptId is null && availability.LatestResultAttemptId == attemptId,
                    "A cancelled test was offered for resuming, or hid the last result.");
                var progress = (await new GetPlacementOverviewQueryHandler(db).Handle(new(), default)).Items.Single(r => r.StudentId == learner);
                Require(progress.Status == PlacementProgressStatus.Completed && progress.AttemptId == attemptId,
                    "A cancelled test replaced the result in the Coordinator overview.");
                var completeHistory = await new GetPlacementHistoryHandler(db, student).Handle(new(learner), default);
                Require(completeHistory.TotalCount == 1 && completeHistory.Items.Single().AttemptId == attemptId,
                    "History listed a cancelled test.");
                try { await new GetAdaptivePlacementResultHandler(db, student).Handle(new(cancelledId), default);
                    throw new InvalidOperationException("A cancelled test had a result."); }
                catch (ConflictException e) when (e.Code == "ADAPTIVE_RESULT_PENDING") {}
                var next = await new StartAdaptivePlacementHandler(db, student).Handle(new(), default);
                Require(next.AttemptId != cancelledId && next.Status == "Running", "Starting again resumed the cancelled test.");
            }
            await using(var db = Open())
            {
                var distinct=await db.StudentContentExposures.Where(e=>e.StudentId==learner && e.QuestionFamilyId!=null).Select(e=>e.QuestionFamilyId).Distinct().CountAsync();
                // 24 from the first test, plus the single PreA1 Grammar question the first retake had not seen yet. Every later question
                // is a repeat the student has already seen, so no family is delivered as new twice.
                Require(distinct==25,"A question family was delivered twice.");
                db.StudentAiMemories.Add(new(){StudentId=learner,EffectiveCefrLevel="B1",EffectiveCourseLevel=CourseLevel.Elementary,
                    LearningMemoryJson="{\"activeWeaknesses\":[\"pronunciation\"],\"speakingMarker\":\"retained\"}",CreatedAt=DateTimeOffset.UtcNow,UpdatedAt=DateTimeOffset.UtcNow});
                await db.SaveChangesAsync();
                var aiContext=await new GetStudentAiContextQueryHandler(db,student,new Clock()).Handle(new(),default);
                Require(aiContext.PlacementEvidence?.AttemptId==attemptId && aiContext.EffectiveCefrLevel=="B1" && aiContext.ActiveWeaknesses.Contains("pronunciation"),
                    "The shared AI context lost evidence or overwrote an existing Speaking/global learning setting.");
                Require((await db.StudentAiMemories.SingleAsync(m=>m.StudentId==learner)).LearningMemoryJson.Contains("speakingMarker",StringComparison.Ordinal),"Placement erased Speaking memory.");
            }
            long expiredId,expiredStudent,expiredBlock;
            await using(var db=Open())
            {
                var userRow=new User{FullName="Expired learner",Email="adaptive-expired@example.test",Role=UserRole.Student,Status=UserStatus.Active};
                db.Users.Add(userRow);await db.SaveChangesAsync();expiredStudent=userRow.Id;
                var old=await db.AssessmentAttempts.SingleAsync(a=>a.Id==attemptId);
                var snapshot=await db.AttemptDeliverySnapshots.AsNoTracking().SingleAsync(s=>s.AttemptId==attemptId);
                var attempt=new AssessmentAttempt{AssessmentId=old.AssessmentId,StudentId=expiredStudent,StartedAt=DateTimeOffset.UtcNow.AddHours(-1)};
                db.AssessmentAttempts.Add(attempt);await db.SaveChangesAsync();expiredId=attempt.Id;
                db.AttemptDeliverySnapshots.Add(new(){AttemptId=expiredId,BlueprintVersionId=snapshot.BlueprintVersionId,AlgorithmVersion=snapshot.AlgorithmVersion,PolicySnapshotJson=snapshot.PolicySnapshotJson});
                await db.SaveChangesAsync();
                var sample=await db.DeliveryBlocks.AsNoTracking().Where(b=>b.AssessmentAttemptId==attemptId).OrderBy(b=>b.SequenceNo).FirstAsync();
                var sampleItem=await db.DeliveryItems.AsNoTracking().SingleAsync(i=>i.BlockId==sample.Id);
                var block=new DeliveryBlock{AssessmentAttemptId=expiredId,SequenceNo=1,QuestionSetVersionId=sample.QuestionSetVersionId,IdempotencyKey="expired-fixture",PolicySnapshotJson=snapshot.PolicySnapshotJson};
                db.DeliveryBlocks.Add(block);await db.SaveChangesAsync();expiredBlock=block.Id;
                var item=new DeliveryItem{BlockId=block.Id,QuestionVersionId=sampleItem.QuestionVersionId,SequenceNo=1,MaxPointsSnapshot=sampleItem.MaxPointsSnapshot,OptionOrderJson=sampleItem.OptionOrderJson};
                db.DeliveryItems.Add(item);await db.SaveChangesAsync();block.Status="Delivered";await db.SaveChangesAsync();
                db.PlacementItemPresentations.Add(new(){DeliveryItemId=item.Id});await db.SaveChangesAsync();
                db.DeliveryResponseDrafts.Add(new(){DeliveryItemId=item.Id,ResponseJson="{\"selectedKeys\":[\"A\"]}"});await db.SaveChangesAsync();
            }
            await using(var db=Open())
            {
                var item=await db.DeliveryItems.AsNoTracking().SingleAsync(i=>i.BlockId==expiredBlock);
                await new FinishAdaptivePlacementHandler(db,new Actor(expiredStudent)).Handle(new(expiredId,0,expiredBlock,[new(item.Id,["B"])]),default);
                var ended=await db.AssessmentAttempts.AsNoTracking().SingleAsync(a=>a.Id==expiredId);
                Require(ended.Status==AttemptStatus.Cancelled && !await db.ResultEstimates.AnyAsync(e=>e.AttemptId==expiredId),
                    "A test that ran out of time with too little answered produced a result instead of being cancelled.");
                var saved=await db.DeliveryResponses.AsNoTracking().SingleAsync(r=>r.DeliveryItemId==item.Id);
                Require(saved.ResponsePayloadJson.Contains("\"A\"") && !saved.ResponsePayloadJson.Contains("\"B\""),
                    "Timeout accepted a late answer.");
            }
            // A test whose time ran out is never offered for resuming. Reading the availability settles it: nothing was
            // answered here, so it is cancelled rather than reported as a result.
            async Task<(long Id,long Student,long Block)> ExpiredAttemptAsync(string email)
            {
                await using var db=Open();
                var userRow=new User{FullName="Lapsed learner",Email=email,Role=UserRole.Student,Status=UserStatus.Active};
                db.Users.Add(userRow);await db.SaveChangesAsync();
                var old=await db.AssessmentAttempts.SingleAsync(a=>a.Id==attemptId);
                var snapshot=await db.AttemptDeliverySnapshots.AsNoTracking().SingleAsync(s=>s.AttemptId==attemptId);
                var attempt=new AssessmentAttempt{AssessmentId=old.AssessmentId,StudentId=userRow.Id,StartedAt=DateTimeOffset.UtcNow.AddHours(-1)};
                db.AssessmentAttempts.Add(attempt);await db.SaveChangesAsync();
                db.AttemptDeliverySnapshots.Add(new(){AttemptId=attempt.Id,BlueprintVersionId=snapshot.BlueprintVersionId,AlgorithmVersion=snapshot.AlgorithmVersion,PolicySnapshotJson=snapshot.PolicySnapshotJson});
                await db.SaveChangesAsync();
                var sample=await db.DeliveryBlocks.AsNoTracking().Where(b=>b.AssessmentAttemptId==attemptId).OrderBy(b=>b.SequenceNo).FirstAsync();
                var sampleItem=await db.DeliveryItems.AsNoTracking().SingleAsync(i=>i.BlockId==sample.Id);
                var block=new DeliveryBlock{AssessmentAttemptId=attempt.Id,SequenceNo=1,QuestionSetVersionId=sample.QuestionSetVersionId,IdempotencyKey="lapsed-"+email,PolicySnapshotJson=snapshot.PolicySnapshotJson};
                db.DeliveryBlocks.Add(block);await db.SaveChangesAsync();
                var item=new DeliveryItem{BlockId=block.Id,QuestionVersionId=sampleItem.QuestionVersionId,SequenceNo=1,MaxPointsSnapshot=sampleItem.MaxPointsSnapshot,OptionOrderJson=sampleItem.OptionOrderJson};
                db.DeliveryItems.Add(item);await db.SaveChangesAsync();block.Status="Delivered";await db.SaveChangesAsync();
                db.PlacementItemPresentations.Add(new(){DeliveryItemId=item.Id});await db.SaveChangesAsync();
                return (attempt.Id,userRow.Id,block.Id);
            }
            var lapsed=await ExpiredAttemptAsync("adaptive-lapsed-availability@example.test");
            await using(var db=Open())
            {
                var availability=await new GetAdaptivePlacementAvailabilityHandler(db,new Actor(lapsed.Student)).Handle(new(),default);
                Require(availability.ResumeAttemptId is null && availability.ResumeExpiresAt is null,"A test whose time ran out was offered for resuming.");
                var ended=await db.AssessmentAttempts.AsNoTracking().SingleAsync(a=>a.Id==lapsed.Id);
                Require(ended.Status==AttemptStatus.Cancelled && !await db.ResultEstimates.AnyAsync(e=>e.AttemptId==lapsed.Id),
                    "Reading the availability did not cancel a test that ran out of time with nothing answered.");
            }
            // Starting again after such a test starts a fresh one instead of showing the cancelled one.
            var restart=await ExpiredAttemptAsync("adaptive-lapsed-start@example.test");
            await using(var db=Open())
            {
                var fresh=await new StartAdaptivePlacementHandler(db,new Actor(restart.Student)).Handle(new(),default);
                Require(fresh.AttemptId!=restart.Id && fresh.Status=="Running","Starting after a lapsed test did not start a new one.");
                Require((await db.AssessmentAttempts.AsNoTracking().SingleAsync(a=>a.Id==restart.Id)).Status==AttemptStatus.Cancelled,
                    "The lapsed test was not cancelled when the student started again.");
            }
            // A learner who answers everything wrong is held at the lowest level the bank can route on (A1: the single PreA1
            // Grammar question is too thin to route on), so every skill settles and the test ends at its minimum instead of
            // running to the maximum. No level held up, so the result says which one was not reached.
            long weakId;
            await using(var db=Open())
            {
                var weakUser=new User{FullName="Weak learner",Email="adaptive-weak@example.test",Role=UserRole.Student,Status=UserStatus.Active};
                db.Users.Add(weakUser);await db.SaveChangesAsync();weakId=weakUser.Id;
            }
            var weak=new Actor(weakId);AdaptivePlacementState weakState;
            await using(var db=Open())weakState=await new StartAdaptivePlacementHandler(db,weak).Handle(new(),default);
            var weakAttempt=weakState.AttemptId;
            while(weakState.Status=="Running")
            {
                var wrong=weakState.Block!.Questions.Select(q=>new PlacementAnswer(q.ItemId,["B"])).ToArray();
                var blockId=weakState.Block.Id;var revision=weakState.Revision;
                await using(var db=Open())weakState=await new SubmitAdaptivePlacementBlockHandler(db,weak).Handle(new(weakAttempt,blockId,revision,wrong),default);
            }
            await using(var db=Open())
            {
                var result=await new GetAdaptivePlacementResultHandler(db,weak).Handle(new(weakAttempt),default);
                Require(result.CompletionReason=="StableEvidence" && result.Maximum==12 && result.Earned==0 && result.Skills.All(s=>s.Count==4) &&
                    result.EstimationStatus=="InsufficientEvidence" && result.EstimatedCefr is null && result.NotReachedLevel=="A1",
                    "A learner held at the lowest routable level did not settle, or the result did not say which level was not reached: "+AdaptivePlacementPolicy.Write(result));
                var levels=await (from i in db.DeliveryItems join b in db.DeliveryBlocks on i.BlockId equals b.Id
                    join q in db.QuestionContentVersions on i.QuestionVersionId equals q.Id
                    where b.AssessmentAttemptId==weakAttempt select q.TargetCefr).ToArrayAsync();
                Require(levels.Length==12 && levels.All(l=>l=="A1"),"A level the router cannot leave (PreA1) was served.");
                var row=(await new GetPlacementHistoryHandler(db,weak).Handle(new(weakId),default)).Items.Single();
                Require(row.EstimatedCefr is null && row.NotReachedLevel=="A1" && row.AnsweredItems==12 && row.CompletionReason=="StableEvidence",
                    "History lost why the test ended, how much was answered, or the level not reached.");
                // Enough was answered (12 of a 12 minimum) even though no level held up, so a summary is still written.
                var weakProvider=new FeedbackProvider();
                var weakSummary=await new GeneratePlacementFeedbackHandler(db,weak,weakProvider).Handle(new(weakAttempt,"en"),default);
                Require(weakSummary.Status=="Completed" && weakProvider.Calls==1,"A result with enough answers but no level got no summary.");
            }
            Console.WriteLine("PASS: per-item adaptive Placement; retained Reading/Listening groups; draft/resume/idempotency; routing bounded to levels the bank can fill (a learner held at the floor settles and reports the level not reached); finishing below the minimum refused; quit and timeout cancel with no result, and cancelled tests stay out of history, overview and resuming; a saved result closes the retake for five days (availability date, refused start, reopened after the wait); a result with enough answers but no level still gets a summary; completion-only answer review; AI failure/retry/cache per language; retakes; null-score history; Speaking memory preserved. AI/storage are engineering fixtures.");
        }
        finally{await new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)",admin).ExecuteNonQueryAsync();}
    }
}
