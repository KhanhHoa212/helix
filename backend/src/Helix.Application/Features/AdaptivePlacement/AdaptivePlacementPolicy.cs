using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;

namespace Helix.Application.Features.AdaptivePlacement;

public static class AdaptivePlacementPolicy
{
    public const string Algorithm = "adaptive-placement-rule-v2";
    public const string PreviousAlgorithm = "adaptive-placement-rule-v1";
    public static readonly string[] SupportedAlgorithms = [PreviousAlgorithm, Algorithm];
    // Listening is deferred: catalog authoring can produce a transcript but never a real recording,
    // so no audio pipeline feeds the placement pool. Re-enable by adding "Listening" back to Skills -
    // delivery, audio grants and review paths already branch on it and stay dormant meanwhile.
    // Two student-facing strings name the skills too: assessments.adaptive.optionalIntro and .duringTest.
    public static readonly string[] Skills=["Grammar","Vocabulary","Reading"];
    public static readonly string[] DeferredSkills=["Listening"];
    public static readonly string[] Levels=["PreA1","A1","A2","B1","B2","C1","C2"];
    internal static readonly JsonSerializerOptions Json=new(JsonSerializerDefaults.Web);
    /// <summary>Measurement parameters owned by the system, not by coordinators. A 4-item routing window keeps
    /// the percentage signal above the noise of a single lucky or careless answer (0/25/50/75/100 instead of
    /// 0/50/100), and 3 items per band is the least evidence we accept before calling a CEFR level supported.</summary>
    public static class Defaults
    {
        public const int RoutingWindowItems=4;
        public const decimal UpThresholdPercent=75m;
        public const decimal DownThresholdPercent=50m;
        public const int MinimumItemsPerBand=3;
        public const int AudioGrants=1;
    }
    /// <summary>Applied to policies being published or previewed, never to stored snapshots: an attempt in flight
    /// must keep the policy it started under.</summary>
    public static PlacementPolicyInput? Normalize(PlacementPolicyInput? p)=>p is null?null:p with{
        RoutingWindowItems=Defaults.RoutingWindowItems,UpThresholdPercent=Defaults.UpThresholdPercent,
        DownThresholdPercent=Defaults.DownThresholdPercent,MinimumItemsPerBand=Defaults.MinimumItemsPerBand,
        AudioGrants=Defaults.AudioGrants};
    public static int Rank(string level)=>Array.IndexOf(Levels,level);
    public static string Write<T>(T value)=>JsonSerializer.Serialize(value,Json);
    public static T Read<T>(string value)=>JsonSerializer.Deserialize<T>(value,Json) ?? throw Error("ADAPTIVE_POLICY_INVALID");
    internal static ConflictException Error(string code)=>new("The placement request cannot be completed. Review the current test state and try again.",code);
    public static void Require(PlacementPolicyInput? p)
    {
        if(p is null || p.AllowedLevels is null || p.AllowedLevels.Length is <1 or >7 ||
            p.AllowedLevels.Any(l=>Rank(l)<0) || p.AllowedLevels.Distinct().Count()!=p.AllowedLevels.Length ||
            !p.AllowedLevels.Contains(p.StartingLevel) || p.MinimumItemsPerSkill is <2 or >12 ||
            p.MinimumItems<p.MinimumItemsPerSkill*Skills.Length || p.MaximumItems<p.MinimumItems || p.MaximumItems>64 ||
            p.Minutes is <5 or >120 || p.AudioGrants is <1 or >5 || p.RoutingWindowItems is <2 or >8 ||
            p.MinimumItemsPerBand is <2 or >12 || p.MinimumItemsPerBand>p.MinimumItemsPerSkill ||
            p.DownThresholdPercent<0 || p.UpThresholdPercent>100 || p.DownThresholdPercent>=p.UpThresholdPercent)
            throw Error("ADAPTIVE_POLICY_INVALID");
    }
    public static PlacementPolicySummary Summary(PlacementPolicyInput p)=>new(p.MinimumItems,p.MaximumItems,p.MinimumItemsPerSkill,p.Minutes,p.AudioGrants,Skills);
    public static bool Equivalent(PlacementPolicyInput a,PlacementPolicyInput b)=>
        Write(a with{AllowedLevels=a.AllowedLevels.OrderBy(Rank).ToArray()})==
        Write(b with{AllowedLevels=b.AllowedLevels.OrderBy(Rank).ToArray()});
    public static string Snapshot(PlacementPolicyInput p,IReadOnlyDictionary<string,int> skills)=>Write(new
    {
        schemaVersion=2,
        coverage=new{skillAreaIds=Skills.Select(s=>skills[s]).ToArray(),skillCodes=Skills},
        routing=new{startingLevel=p.StartingLevel,allowedLevels=p.AllowedLevels,windowItems=p.RoutingWindowItems,
            upThresholdPercent=p.UpThresholdPercent,downThresholdPercent=p.DownThresholdPercent,minimumItemsPerBand=p.MinimumItemsPerBand},
        stopping=new{minItems=p.MinimumItems,maxItems=p.MaximumItems,minItemsPerSkill=p.MinimumItemsPerSkill},
        time=new{minutes=p.Minutes,audio=new{allowedPlays=p.AudioGrants}},
        delivery=new{mode="SingleItem",retakesAllowed=true},
        release=new{showAnswersAfterCompletion=true,showResultOnCompletion=true}
    });
    public static PlacementPolicyInput FromSnapshot(string json)
    {
        try
        {
            using var doc=JsonDocument.Parse(json);var root=doc.RootElement;
            var r=root.GetProperty("routing");var s=root.GetProperty("stopping");var t=root.GetProperty("time");
            var p=new PlacementPolicyInput(r.GetProperty("startingLevel").GetString()!,r.GetProperty("allowedLevels").Deserialize<string[]>()!,
                s.GetProperty("minItems").GetInt32(),s.GetProperty("maxItems").GetInt32(),s.GetProperty("minItemsPerSkill").GetInt32(),
                t.GetProperty("minutes").GetInt32(),t.GetProperty("audio").GetProperty("allowedPlays").GetInt32(),
                r.GetProperty("windowItems").GetInt32(),r.GetProperty("upThresholdPercent").GetDecimal(),r.GetProperty("downThresholdPercent").GetDecimal(),r.GetProperty("minimumItemsPerBand").GetInt32());
            Require(p);return p;
        }
        catch(Exception e) when(e is JsonException or KeyNotFoundException or InvalidOperationException or ArgumentException)
        {throw Error("ADAPTIVE_POLICY_INVALID");}
    }
    public sealed record Observation(string Skill,string Level,decimal Earned,decimal Maximum,long Sequence);
    public sealed record Route(string Level,bool Stable);
    public static Route RouteFor(PlacementPolicyInput p,string skill,IReadOnlyList<Observation> history)
    {
        var levels=p.AllowedLevels.OrderBy(Rank).ToArray();var index=Array.IndexOf(levels,p.StartingLevel);
        var window=new List<Observation>();var stable=false;
        foreach(var item in history.Where(x=>x.Skill==skill).OrderBy(x=>x.Sequence))
        {
            if(item.Level!=levels[index]) continue;
            window.Add(item);
            if(window.Count<p.RoutingWindowItems) continue;
            var percent=100m*window.Sum(x=>x.Earned)/window.Sum(x=>x.Maximum);
            var next=percent>=p.UpThresholdPercent ? Math.Min(index+1,levels.Length-1)
                : percent<p.DownThresholdPercent ? Math.Max(index-1,0) : index;
            stable=next==index;
            index=next;window.Clear();
        }
        return new(levels[index],stable);
    }
    public static bool CanStop(PlacementPolicyInput p,IReadOnlyList<Observation> history)=>history.Count>=p.MinimumItems &&
        Skills.All(skill=>history.Count(x=>x.Skill==skill)>=p.MinimumItemsPerSkill && RouteFor(p,skill,history).Stable);
    public static int? MinimumLoad(IEnumerable<int> groupSizes,int required,int maximum)
    {
        var reachable=new bool[maximum+1];reachable[0]=true;
        foreach(var size in groupSizes.Where(n=>n>0 && n<=maximum))
            for(var n=maximum-size;n>=0;n--) if(reachable[n]) reachable[n+size]=true;
        for(var n=required;n<=maximum;n++) if(reachable[n]) return n;
        return null;
    }
}

public sealed class PublishPlacementPolicyValidator : AbstractValidator<PublishPlacementPolicyCommand>
{
    public PublishPlacementPolicyValidator()=>RuleFor(x=>x.Policy).Custom((policy,context)=>
    {
        try{AdaptivePlacementPolicy.Require(AdaptivePlacementPolicy.Normalize(policy));}catch(ConflictException){context.AddFailure("Policy","Provide a complete, valid Placement policy.");}
    });
}

internal static class PlacementAnswerValidation
{
    internal static void Require(long revision,PlacementAnswer[]? answers)
    {
        if(revision<0 || answers is null || answers.Length>64 || answers.Any(a=>a is null || a.ItemId<=0 || a.OptionKeys is null ||
            a.OptionKeys.Length>8 || a.OptionKeys.Any(k=>string.IsNullOrWhiteSpace(k) || k.Length>64) || a.OptionKeys.Distinct().Count()!=a.OptionKeys.Length) ||
            answers.Select(a=>a.ItemId).Distinct().Count()!=answers.Length)
            throw AdaptivePlacementPolicy.Error("ADAPTIVE_ANSWERS_INVALID");
    }
}
