using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

internal static class PlacementConfigurationReader
{
    internal const string Code="HELIX-ADAPTIVE-PLACEMENT";
    internal static Task<PlacementBlueprintVersion?> CurrentAsync(IApplicationDbContext db,long bank,CancellationToken ct)=>
        db.PlacementBlueprintVersions.AsNoTracking().SingleOrDefaultAsync(p=>p.BankId==bank && p.ScopeKey=="global" &&
            p.Status=="Published" && p.Code==Code && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(p.AlgorithmVersion),ct);
    /// <summary>
    /// The active shared placement bank with its published policy (<see cref="CurrentAsync"/>) and whether a published assessment
    /// delivers that policy, in one statement. Null without such a bank.
    /// </summary>
    internal static async Task<PlacementLiveSetup?> LiveSetupAsync(IApplicationDbContext db,CancellationToken ct)
    {
        var algorithms=AdaptivePlacementPolicy.SupportedAlgorithms;
        var row=await db.CatalogBanks.AsNoTracking()
            .Where(b=>b.ManagementScope==CatalogWorkflowPolicy.SharedScope && b.Status=="Active" && b.Bank.Type==BankType.Placement)
            .Select(b=>new
            {
                Retired=b.LegacyPlacementRetiredAt!=null,
                Policy=db.PlacementBlueprintVersions.Where(p=>p.BankId==b.BankId && p.ScopeKey=="global" && p.Status=="Published" &&
                    p.Code==Code && algorithms.Contains(p.AlgorithmVersion)).OrderBy(p=>p.Id).FirstOrDefault(),
                Delivered=db.AssessmentDeliveryConfigs.Any(c=>db.PlacementBlueprintVersions.Any(p=>p.Id==c.BlueprintVersionId &&
                        p.BankId==b.BankId && p.ScopeKey=="global" && p.Status=="Published" && p.Code==Code &&
                        algorithms.Contains(p.AlgorithmVersion)) &&
                    db.Assessments.Any(a=>a.Id==c.AssessmentId && a.Status==AssessmentStatus.Published)),
            })
            .SingleOrDefaultAsync(ct);
        return row is null?null:new(row.Retired,row.Policy,row.Delivered);
    }
    internal static PlacementPolicyInput Policy(PlacementBlueprintVersion p)=>AdaptivePlacementPolicy.FromSnapshot(AdaptivePlacementPolicy.Write(new
    {
        routing=JsonSerializer.Deserialize<JsonElement>(p.RoutingJson),stopping=JsonSerializer.Deserialize<JsonElement>(p.StoppingPolicyJson),
        time=JsonSerializer.Deserialize<JsonElement>(p.TimePolicyJson)
    }));
    internal static async Task<PlacementConfiguration> GetAsync(IApplicationDbContext db,CatalogBank bank,CancellationToken ct)
    {
        var published=await CurrentAsync(db,bank.BankId,ct);var policy=published is null?null:Policy(published);
        return new(published?.Id,published?.VersionNumber,published?.PublishedAt,bank.LegacyPlacementRetiredAt!=null,policy,
            policy is null ? [] : await AdaptivePlacementPool.CapacityAsync(db,bank.BankId,policy,ct),AdaptivePlacementPolicy.Skills,
            published?.AlgorithmVersion,await db.HasPlacementV3SchemaAsync(ct),
            policy?.Estimator is null || policy.Estimator==PlacementEstimatorSettings.Default);
    }
}
public sealed class GetPlacementConfigurationHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<GetPlacementConfigurationQuery,PlacementConfiguration>
{
    public async Task<PlacementConfiguration> Handle(GetPlacementConfigurationQuery r,CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        var bank=await CatalogAuthoringAccess.BankAsync(db,BankType.Placement,ct);
        return await PlacementConfigurationReader.GetAsync(db,bank,ct);
    }
}
public sealed class PreviewPlacementPolicyHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<PreviewPlacementPolicyQuery,IReadOnlyList<PlacementCapacity>>
{
    public async Task<IReadOnlyList<PlacementCapacity>> Handle(PreviewPlacementPolicyQuery r,CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        var policy=AdaptivePlacementPolicy.Normalize(r.Policy)!;AdaptivePlacementPolicy.Require(policy);
        var bank=await CatalogAuthoringAccess.BankAsync(db,BankType.Placement,ct);
        return await AdaptivePlacementPool.CapacityAsync(db,bank.BankId,policy,ct);
    }
}
public sealed class PublishPlacementPolicyHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<PublishPlacementPolicyCommand,PlacementConfiguration>
{
    public async Task<PlacementConfiguration> Handle(PublishPlacementPolicyCommand r,CancellationToken ct)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        // v3 once the database accepts it (otherwise the first question of a test could not be shown), v2 before that. Asking for v3
        // explicitly before the migration is applied is refused with a clear reason; asking for v2 is always the way back.
        var v3Ready=await db.HasPlacementV3SchemaAsync(ct);
        var algorithm=r.Algorithm ?? (v3Ready?AdaptivePlacementPolicy.AlgorithmV3:AdaptivePlacementPolicy.Algorithm);
        if(!AdaptivePlacementPolicy.PublishableAlgorithms.Contains(algorithm)) throw AdaptivePlacementPolicy.Error("ADAPTIVE_POLICY_UNSUPPORTED");
        if(algorithm==AdaptivePlacementPolicy.AlgorithmV3 && !v3Ready) throw AdaptivePlacementPolicy.Error("ADAPTIVE_V3_SCHEMA_REQUIRED");
        var policy=AdaptivePlacementPolicy.ForAlgorithm(AdaptivePlacementPolicy.Normalize(r.Policy)!,algorithm);AdaptivePlacementPolicy.Require(policy);
        CatalogBank bank=null!;
        await db.ExecuteCatalogAuthoringAsync(async token=>
        {
            bank=await CatalogAuthoringAccess.BankAsync(db,BankType.Placement,token);
            var old=await PlacementConfigurationReader.CurrentAsync(db,bank.BankId,token);
            if(old is null && await db.PlacementBlueprintVersions.AnyAsync(p=>p.BankId==bank.BankId && p.ScopeKey=="global" && p.Status=="Published",token))
                throw AdaptivePlacementPolicy.Error("ADAPTIVE_POLICY_UNSUPPORTED");
            if(old?.Id!=r.ExpectedPublishedId) throw AdaptivePlacementPolicy.Error("ADAPTIVE_POLICY_CHANGED");
            if(old?.AlgorithmVersion==algorithm && AdaptivePlacementPolicy.Equivalent(PlacementConfigurationReader.Policy(old),policy)) return;
            await AdaptivePlacementPool.RequireReadyAsync(db,bank.BankId,policy,token);
            if(old is not null)
            {
                var previous=await db.PlacementBlueprintVersions.SingleAsync(x=>x.Id==old.Id,token);
                previous.Status="Retired";await db.SaveChangesAsync(token);
            }
            var number=(await db.PlacementBlueprintVersions.Where(p=>p.Code==PlacementConfigurationReader.Code)
                .MaxAsync(p=>(int?)p.VersionNumber,token)??0)+1;
            var skills=await AdaptivePlacementPool.SkillsAsync(db,token);
            using var snapshot=JsonDocument.Parse(AdaptivePlacementPolicy.Snapshot(policy,skills));
            string Part(string name)=>snapshot.RootElement.GetProperty(name).GetRawText();
            var version=new PlacementBlueprintVersion { Code=PlacementConfigurationReader.Code,BankId=bank.BankId,
                VersionNumber=number,CreatedBy=actor.Id,AlgorithmVersion=algorithm,
                CoverageJson=Part("coverage"),RoutingJson=Part("routing"),StoppingPolicyJson=Part("stopping"),
                TimePolicyJson=Part("time"),ReleasePolicyJson=Part("release") };
            db.PlacementBlueprintVersions.Add(version);await db.SaveChangesAsync(token);
            version.Status="Published";await db.SaveChangesAsync(token);
            var assessment=new Assessment { Title="HELIX adaptive placement",Purpose=AssessmentPurpose.Placement,Status=AssessmentStatus.Published,
                BankId=bank.BankId,TimeLimitMinutes=policy.Minutes,MaxAttempts=1,CreatedBy=actor.Id };
            db.Assessments.Add(assessment);await db.SaveChangesAsync(token);
            db.AssessmentDeliveryConfigs.Add(new(){AssessmentId=assessment.Id,BlueprintVersionId=version.Id});
            await db.SaveChangesAsync(token);
        },ct);
        return await PlacementConfigurationReader.GetAsync(db,bank,ct);
    }
}
public sealed class ActivatePlacementHandler(IApplicationDbContext db,ICurrentUserService user)
    : IRequestHandler<ActivatePlacementCommand,PlacementConfiguration>
{
    public async Task<PlacementConfiguration> Handle(ActivatePlacementCommand r,CancellationToken ct)
    {
        var actor=await CatalogAuthoringAccess.RequireAsync(db,user,ct);
        CatalogBank bank=null!;
        await db.ExecuteCatalogAuthoringAsync(async token=>
        {
            bank=await CatalogAuthoringAccess.BankAsync(db,BankType.Placement,token);
            var current=await PlacementConfigurationReader.CurrentAsync(db,bank.BankId,token);
            if(current?.Id!=r.PublishedId) throw AdaptivePlacementPolicy.Error("ADAPTIVE_POLICY_CHANGED");
            await AdaptivePlacementPool.RequireReadyAsync(db,bank.BankId,PlacementConfigurationReader.Policy(current),token);
            if(!await db.AssessmentDeliveryConfigs.AnyAsync(c=>c.BlueprintVersionId==current.Id &&
                db.Assessments.Any(a=>a.Id==c.AssessmentId && a.Status==AssessmentStatus.Published),token))
                throw AdaptivePlacementPolicy.Error("ADAPTIVE_POLICY_INVALID");
            if(bank.LegacyPlacementRetiredAt is null)
            {
                bank.LegacyPlacementRetiredAt=DateTimeOffset.UtcNow;bank.LegacyPlacementRetiredBy=actor.Id;
                await db.SaveChangesAsync(token);
            }
        },ct);
        return await PlacementConfigurationReader.GetAsync(db,bank,ct);
    }
}
/// <summary>The shared placement bank as a student's availability needs it.</summary>
internal sealed record PlacementLiveSetup(bool Retired,PlacementBlueprintVersion? Policy,bool Delivered);
