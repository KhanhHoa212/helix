using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Text.Json;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// Where the student stands with the placement test: a test to resume, the wait before a retake, the current level and whether a test
/// can be started. The availability endpoint and the learning snapshot both read it here, so they cannot disagree. Like the endpoint
/// always did, a test whose time ran out is settled on the way (the only write), so the student sees what came of it.
/// </summary>
internal static class PlacementAvailabilityReader
{
    /// <param name="withEvidence">Also return the evidence of the best result (read in the same statement as the results).</param>
    /// <param name="setupCache">The process-wide cache of the shared placement setup; without it the setup is read each time.</param>
    public static async Task<(AdaptivePlacementAvailability Availability,AdaptivePlacementResult? Evidence)> ReadAsync(
        IApplicationDbContext db,long studentId,ILogger? logger,TimeSpan? retakeCooldown,bool withEvidence,CancellationToken ct,
        PlacementLiveSetupCache? setupCache=null)
    {
        if(!await db.HasCatalogAuthoringSchemaAsync(ct)) return (new(false,"CATALOG_SCHEMA_REQUIRED",null,null,null),null);
        if (!await db.HasPlacementCompletionSchemaAsync(ct)) return (new(false,"ADAPTIVE_SCHEMA_REQUIRED",null,null,null),null);
        // The open tests and the finished results in one statement.
        var (open,results)=await CurrentLevels.StandingAsync(db,studentId,withEvidence,ct);
        // A test whose time ran out is not offered for resuming. Settle it now, so the student sees what came of it (a
        // result, or nothing if too little was answered) rather than a test that cannot be continued.
        var now=DateTimeOffset.UtcNow;
        var lapsed=open.Where(x=>now>=ExpiresAt(x.StartedAt,FromSnapshot(x.PolicySnapshotJson))).Select(x=>x.AttemptId).ToArray();
        if(lapsed.Length>0)
        {
            var engine=new AdaptivePlacementSession(db,logger);
            try
            {
                await db.ExecutePlacementSessionAsync(studentId,async token=>
                {
                    foreach(var id in lapsed)
                    {
                        var context=await engine.OwnedAsync(id,studentId,token);
                        if(AdaptivePlacementSession.Expired(context)) await engine.FinishAsync(context,"TimeExpired",token);
                    }
                },ct);
                await engine.RecordLearningAsync(ct);
            }
            catch(ConflictException){/* the test or bank changed under it; the next read settles it */}
            // Settling may have saved a result: read the results again (rare, so the usual read stays one statement).
            results=await CurrentLevels.ResultsOfAsync(db,studentId,withEvidence,ct);
        }
        var resume=open.FirstOrDefault(x=>!lapsed.Contains(x.AttemptId));
        var last=CurrentLevels.Latest(results) is { } newest?new AdaptivePlacementViews.LatestResult(newest.AttemptId,newest.CreatedAt):null;
        var current=CurrentLevels.Of(results);
        // The wait after a saved result. It does not hold back a test already running, and it says nothing about a test that
        // is not open at all (that reason comes first).
        var retakeAt=last is null?(DateTimeOffset?)null:RetakeAvailableAt(last.SavedAt,retakeCooldown);
        var cooling=retakeAt>DateTimeOffset.UtcNow;
        // The shared placement bank, its published policy and whether a published assessment delivers it: one statement.
        var setup=setupCache is null?await PlacementConfigurationReader.LiveSetupAsync(db,ct):await setupCache.GetAsync(db,ct);
        var policy=setup?.Policy;
        var live=setup is { Retired: true, Policy: not null, Delivered: true };
        var resumePolicy=resume is null?null:FromSnapshot(resume.PolicySnapshotJson);
        var availability=new AdaptivePlacementAvailability(live && !cooling, !live ? "ADAPTIVE_NOT_AVAILABLE" : cooling ? "ADAPTIVE_RETAKE_COOLDOWN" : null, resume?.AttemptId, last?.AttemptId,
            resumePolicy is not null?Summary(resumePolicy):policy is null?null:Summary(PlacementConfigurationReader.Policy(policy)),live,
            resumePolicy is null?null:ExpiresAt(resume!.StartedAt,resumePolicy),cooling?retakeAt:null,
            current.Confirmed,current.Latest,current.Holding);
        // The evidence of the best result (a result with enough evidence first, then the newest), as the AI context shows it.
        var evidence=withEvidence?Evidence(results):null;
        return (availability,evidence);
    }

    private static AdaptivePlacementResult? Evidence(IReadOnlyCollection<StudentResult> results)
    {
        var json=results.OrderBy(e=>e.EstimationStatus=="InsufficientEvidence").ThenByDescending(e=>e.CreatedAt)
            .ThenByDescending(e=>e.ResultId).Select(e=>e.EvidenceJson).FirstOrDefault();
        if(string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<AdaptivePlacementResult>(json,new JsonSerializerOptions{PropertyNameCaseInsensitive=true}); }
        catch(JsonException) { return null; }
    }
}
