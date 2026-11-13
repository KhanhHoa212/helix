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
                db.Users.AddRange(c,s,o);foreach(var skill in AdaptivePlacementPolicy.Skills)db.SkillAreas.Add(new(){Name=skill});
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
            foreach(var skill in AdaptivePlacementPolicy.Skills)
            foreach(var level in new[]{"A1","A2"})
            {
                var area=lookups.Skills.Single(s=>s.SkillCode==skill);
                CatalogQuestionInput Question(int number)=>new(){BankType=BankType.Placement,SkillCode=skill,SkillAreaId=area.SkillAreaId,
                    TargetCefr=level,DetailLabel="Fixture detail",
                    Prompt=$"{skill} {level} fixture {number}: choose the stated opening time.",
                    Options=[new("A","Eight o'clock.",0,true),new("B","Nine o'clock.",1,false)],Explanation=new("The notice explicitly states eight o'clock.")};
                if(skill is "Grammar" or "Vocabulary")
                    for(var n=1;n<=2;n++)
                    {
                        CatalogMutationResult saved;
                        await using(var db=Open())saved=await new SaveCatalogQuestionHandler(db,actor).Handle(new(Question(n)),default);
                        await ApproveAsync(saved);
                    }
                else
                {
                    string? audio=null;
                    if(skill=="Listening")
                    {
                        var bytes=new byte[48];"RIFF"u8.CopyTo(bytes);"WAVE"u8.CopyTo(bytes.AsSpan(8));bytes[47]=(byte)(level=="A1"?1:2);
                        await using var db=Open();audio=(await new UploadCatalogAudioHandler(db,actor,storage,new Journal()).Handle(new(BankType.Placement,new MemoryStream(bytes),"fixture.wav",bytes.Length),default)).StorageKey;
                    }
                    var text=$"{skill} {level} engineering fixture: The study room opens at eight o'clock.";
                    var set=new CatalogSetInput {BankType=BankType.Placement,SkillCode=skill,SkillAreaId=area.SkillAreaId,Title=$"{skill} {level}",
                        Stimulus=new(skill,$"{skill} {level}",skill=="Reading"?text:null,audio,skill=="Listening"?text:null,null,skill=="Listening"?2:0),Questions=[Question(1),Question(2)]};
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
            var policy=new PlacementPolicyInput("A1",["A1","A2"],8,16,2,30,2,2,75,50,2);
            await using(var db=Open())
            {
                try{await new PublishPlacementPolicyHandler(db,actor).Handle(new(policy with{MinimumItems=32,MaximumItems=32},null),default);
                    throw new InvalidOperationException("A pool smaller than the minimum total was published.");}
                catch(ConflictException e)when(e.Code=="ADAPTIVE_POOL_INCOMPLETE"){}
            }
            PlacementConfiguration configuration;
            await using(var db=Open())configuration=await new PublishPlacementPolicyHandler(db,actor).Handle(new(policy,null),default);
            Require(!configuration.LegacyRetired && configuration.Capacity.All(c=>c.QuestionCount==4),"Publishing silently cut over legacy or lost pool coverage.");
            await using(var db=Open())
            {
                var repeated=await new PublishPlacementPolicyHandler(db,actor).Handle(new(policy with{AllowedLevels=["A2","A1"]},configuration.PublishedId),default);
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
                Require(result.Maximum==16 && result.Earned==16 && result.Skills.All(s=>s.Count==4) && result.EstimationStatus=="Provisional" && result.EstimatedCefr=="A2","Result did not match immutable response evidence.");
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
                Require(row.HasResult && row.IsAdaptive && row.TotalScore==16 && row.EstimatedCefr=="A2" && row.CefrLevel is null && row.SuggestedLevel is null,
                    "Coordinator overview lost the adaptive result or fabricated a legacy proficiency level: "+AdaptivePlacementPolicy.Write(row));
                Require(row.SkillScores is not null && overview.Items.Single(r=>r.StudentId==other).SkillScores!.Contains("earned",StringComparison.Ordinal)
                    && overview.Summary.AdaptiveResultCount==1,"Mixed legacy/adaptive skill evidence or summary was lost.");
                var history=await new GetPlacementHistoryHandler(db,actor).Handle(new(learner),default);
                Require(history.TotalCount==1 && history.Items.Single().IsAdaptive && history.Items.Single().CefrLevel is null && history.Items.Single().SuggestedLevel is null,
                    "Paged placement history lost the adaptive result or fabricated a legacy level.");
                Require(overview.Summary.AveragePercent is null && overview.Summary.BeginnerCount==1,"Adaptive raw percentages/levels were combined with legacy metrics.");
                var scoped=await new GetPlacementOverviewQueryHandler(db).Handle(new(ProgramId:programId),default);
                Require(scoped.Items.Count==1 && scoped.Items.Single().StudentId==learner && scoped.Items.Single().IsAdaptive,
                    "Filtering the enrolled program lost the global adaptive result or leaked another learner.");
                var scopedHistory=await new GetPlacementHistoryHandler(db,actor).Handle(new(learner,programId),default);
                Require(scopedHistory.TotalCount==1 && scopedHistory.Items.Single().IsAdaptive,"Program-filtered history disagreed with the overview.");
                Require((await new GetPlacementHistoryHandler(db,actor).Handle(new(other,programId),default)).TotalCount==0,
                    "Program-filtered history included a result outside the selected program.");
                var review = await new GetPlacementReviewHandler(db, student).Handle(new(attemptId), default);
                Require(review.Count == 16 && review.All(q => q.Earned is not null && q.CorrectKeys.Length == 1), "The final answer review lost immutable evidence.");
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
                var retake = await new StartAdaptivePlacementHandler(db, student).Handle(new(), default);
                Require(retake.AttemptId != attemptId && (await db.AssessmentAttempts.SingleAsync(a => a.Id == retake.AttemptId)).AttemptNumber == 2,
                    "Retaking the test did not create an independent numbered attempt.");
                Require((await new StartAdaptivePlacementHandler(db, student).Handle(new(), default)).AttemptId == retake.AttemptId,
                    "Repeated start created concurrent retakes.");
                await new FinishAdaptivePlacementHandler(db, student).Handle(new(retake.AttemptId, retake.Revision, retake.Block!.Id, []), default);
                var emptyResult = await new GetAdaptivePlacementResultHandler(db, student).Handle(new(retake.AttemptId), default);
                Require(emptyResult.Maximum is null && emptyResult.Earned is null && emptyResult.EstimationStatus == "InsufficientEvidence",
                    "An early exit fabricated a zero score or counted unseen questions.");
                var completeHistory = await new GetPlacementHistoryHandler(db, student).Handle(new(learner), default);
                Require(completeHistory.TotalCount == 2 && completeHistory.Items.First().AttemptId == retake.AttemptId &&
                    completeHistory.Items.First().Percent is null, "History lost an insufficient-evidence attempt or fabricated a percentage.");
                Require((await new GetPlacementReviewHandler(db, student).Handle(new(retake.AttemptId), default)).Count == 1,
                    "Early answer review exposed unpresented questions.");
                var distinct=await db.StudentContentExposures.Where(e=>e.StudentId==learner && e.QuestionFamilyId!=null).Select(e=>e.QuestionFamilyId).Distinct().CountAsync();
                Require(distinct==16,"A question family was delivered twice.");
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
                var result=await new GetAdaptivePlacementResultHandler(db,new Actor(expiredStudent)).Handle(new(expiredId),default);
                Require(result.Status=="Expired" && result.CompletionReason=="TimeExpired" && result.Earned==1 && result.EstimatedCefr is null,
                    "Timeout accepted late answers or invented a level from insufficient evidence.");
            }
            Console.WriteLine("PASS: per-item adaptive Placement; retained Reading/Listening groups; draft/resume/idempotency; completion-only answer review; AI failure/retry/cache per language; retakes; null-score history; Speaking memory preserved. AI/storage are engineering fixtures.");
        }
        finally{await new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)",admin).ExecuteNonQueryAsync();}
    }
}
