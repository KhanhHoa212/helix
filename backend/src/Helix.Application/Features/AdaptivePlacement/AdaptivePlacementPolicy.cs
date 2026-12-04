using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;

namespace Helix.Application.Features.AdaptivePlacement;

public static class AdaptivePlacementPolicy
{
    /// <summary>v2: a ladder. Four answers at a level decide whether to move one level up or down; a skill's level is the highest one with
    /// three answers at 75 percent or more; the overall level is the lowest of the skills.</summary>
    public const string Algorithm = "adaptive-placement-rule-v2";
    public const string PreviousAlgorithm = "adaptive-placement-rule-v1";
    /// <summary>v3: a probability estimate per skill, updated after every answer; the next question is the one that teaches most; the test
    /// stops when every skill is estimated closely enough; the overall level is the rounded average of the skills.</summary>
    public const string AlgorithmV3 = "adaptive-placement-rule-v3";
    public static readonly string[] SupportedAlgorithms = [PreviousAlgorithm, Algorithm, AlgorithmV3];
    public enum AlgorithmKind { V1, V2, V3 }
    public static AlgorithmKind KindOf(string? algorithm)=>algorithm switch
    {
        PreviousAlgorithm=>AlgorithmKind.V1,
        Algorithm=>AlgorithmKind.V2,
        AlgorithmV3=>AlgorithmKind.V3,
        _=>throw Error("ADAPTIVE_POLICY_UNSUPPORTED")
    };
    /// <summary>One question at a time: v2 and v3. v1 delivers whole blocks.</summary>
    public static bool IsPerItem(string? algorithm)=>KindOf(algorithm)!=AlgorithmKind.V1;
    /// <summary>The algorithms a Coordinator may publish. v1 is only read.</summary>
    public static readonly string[] PublishableAlgorithms = [Algorithm, AlgorithmV3];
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
    /// <summary>The policy to publish for <paramref name="algorithm"/>: v3 carries the estimator settings in its snapshot, v2 carries none.</summary>
    public static PlacementPolicyInput ForAlgorithm(PlacementPolicyInput p,string algorithm)=>
        KindOf(algorithm)==AlgorithmKind.V3 ? p with{Estimator=p.Estimator ?? PlacementEstimatorSettings.Default} : p with{Estimator=null};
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
            p.DownThresholdPercent<0 || p.UpThresholdPercent>100 || p.DownThresholdPercent>=p.UpThresholdPercent ||
            p.Estimator is {IsValid:false})
            throw Error("ADAPTIVE_POLICY_INVALID");
    }
    public static PlacementPolicySummary Summary(PlacementPolicyInput p)=>new(p.MinimumItems,p.MaximumItems,p.MinimumItemsPerSkill,p.Minutes,p.AudioGrants,Skills);
    public static bool Equivalent(PlacementPolicyInput a,PlacementPolicyInput b)=>
        Write(a with{AllowedLevels=a.AllowedLevels.OrderBy(Rank).ToArray()})==
        Write(b with{AllowedLevels=b.AllowedLevels.OrderBy(Rank).ToArray()});
    public static string Snapshot(PlacementPolicyInput p,IReadOnlyDictionary<string,int> skills)=>Write(new
    {
        schemaVersion=p.Estimator is null?2:3,
        coverage=new{skillAreaIds=Skills.Select(s=>skills[s]).ToArray(),skillCodes=Skills},
        // A v2 snapshot stays exactly what it always was; only v3 adds the estimator settings.
        routing=p.Estimator is null
            ? (object)new{startingLevel=p.StartingLevel,allowedLevels=p.AllowedLevels,windowItems=p.RoutingWindowItems,
                upThresholdPercent=p.UpThresholdPercent,downThresholdPercent=p.DownThresholdPercent,minimumItemsPerBand=p.MinimumItemsPerBand}
            : new{startingLevel=p.StartingLevel,allowedLevels=p.AllowedLevels,windowItems=p.RoutingWindowItems,
                upThresholdPercent=p.UpThresholdPercent,downThresholdPercent=p.DownThresholdPercent,minimumItemsPerBand=p.MinimumItemsPerBand,
                estimator=p.Estimator},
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
                r.GetProperty("windowItems").GetInt32(),r.GetProperty("upThresholdPercent").GetDecimal(),r.GetProperty("downThresholdPercent").GetDecimal(),r.GetProperty("minimumItemsPerBand").GetInt32(),
                r.TryGetProperty("estimator",out var estimator) && estimator.ValueKind==JsonValueKind.Object ? estimator.Deserialize<PlacementEstimatorSettings>(Json) : null);
            Require(p);return p;
        }
        catch(Exception e) when(e is JsonException or KeyNotFoundException or InvalidOperationException or ArgumentException)
        {throw Error("ADAPTIVE_POLICY_INVALID");}
    }
    /// <summary>One answer of the attempt. <paramref name="Repeated"/> is set when the question had been seen in an earlier attempt.</summary>
    public sealed record Observation(string Skill,string Level,decimal Earned,decimal Maximum,long Sequence,bool Repeated=false);
    public sealed record Route(string Level,bool Stable);
    /// <summary>The levels the router moves between for one skill. Routing only counts answers given at the level it is on, so
    /// a level the bank holds less than one window of questions for can be entered but never left: the skill would stay
    /// "unstable" and the test would run to its maximum. <paramref name="routable"/> is the levels that do hold a window;
    /// the first and last of them are then the floor and ceiling, and reaching one makes the skill stable. Without it
    /// (older attempts, tests) every allowed level is used. If none qualifies the allowed levels are kept rather than
    /// leaving the router with nowhere to go.</summary>
    public static string[] RoutingLevels(PlacementPolicyInput p,IReadOnlyCollection<string>? routable)
    {
        var allowed=p.AllowedLevels.OrderBy(Rank).ToArray();
        if(routable is null) return allowed;
        var usable=allowed.Where(routable.Contains).ToArray();
        return usable.Length==0?allowed:usable;
    }
    // The configured starting level if the router can use it, otherwise the nearest usable one (the lower on a tie).
    private static int StartIndex(string[] levels,string start)
    {
        var exact=Array.IndexOf(levels,start);
        if(exact>=0) return exact;
        var best=0;
        for(var i=1;i<levels.Length;i++)
            if(Math.Abs(Rank(levels[i])-Rank(start))<Math.Abs(Rank(levels[best])-Rank(start))) best=i;
        return best;
    }
    public static Route RouteFor(PlacementPolicyInput p,string skill,IReadOnlyList<Observation> history,IReadOnlyCollection<string>? routable=null)
    {
        var levels=RoutingLevels(p,routable);var index=StartIndex(levels,p.StartingLevel);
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
    public static bool CanStop(PlacementPolicyInput p,IReadOnlyList<Observation> history,IReadOnlyDictionary<string,string[]>? routable=null)=>
        history.Count>=p.MinimumItems && Skills.All(skill=>history.Count(x=>x.Skill==skill)>=p.MinimumItemsPerSkill &&
            RouteFor(p,skill,history,routable?.GetValueOrDefault(skill)).Stable);
    public static DateTimeOffset ExpiresAt(DateTimeOffset startedAt,PlacementPolicyInput p)=>startedAt.AddMinutes(p.Minutes);
    /// <summary>Days a student waits after a saved result before a new test. The agreed rule (2026-11-17) is 5. Overridable via
    /// configuration (<c>AdaptivePlacement:RetakeCooldownDays</c>) for local testing. A test the student quit, or that was
    /// cancelled for too few answers, never starts the wait, whatever this is.</summary>
    public const int RetakeCooldownDays=5;
    public static readonly TimeSpan RetakeCooldown=TimeSpan.FromDays(RetakeCooldownDays);
    /// <summary>Runtime cooldown resolved from configuration (defaults to <see cref="RetakeCooldown"/>).</summary>
    public sealed record RuntimeCooldown(TimeSpan RetakeCooldown)
    {
        public static RuntimeCooldown Default { get; } = new(AdaptivePlacementPolicy.RetakeCooldown);
    }
    /// <summary>The earliest moment a new test can start after a result saved at <paramref name="resultSavedAt"/>.</summary>
    public static DateTimeOffset RetakeAvailableAt(DateTimeOffset resultSavedAt,TimeSpan? cooldown=null)=>resultSavedAt+(cooldown ?? RetakeCooldown);
    public enum Settlement { Finish, Cancel, TooEarly }
    /// <summary>What ending an attempt means, by how much was answered. A result is only saved once the policy's minimum
    /// number of questions is answered: below that there is nothing to say, and a result saying so is worse than none.
    /// The student ending the test early is refused (the screen keeps the button off until then). Time running out below
    /// the minimum cancels the attempt, when the database can record that. Any other ending (question limit, empty pool)
    /// keeps its result, as before.</summary>
    public static Settlement Settle(string reason,int answered,PlacementPolicyInput p,bool canCancel)
    {
        if(answered>=p.MinimumItems) return Settlement.Finish;
        return reason switch
        {
            "StudentFinished"=>Settlement.TooEarly,
            "TimeExpired" when canCancel=>Settlement.Cancel,
            _=>Settlement.Finish
        };
    }
    /// <summary>What a finished attempt can say. <see cref="Level"/> is set when every skill has a supported level.
    /// <see cref="NotReachedLevel"/> is set when enough was answered everywhere yet no level held up: the lowest level
    /// at which a skill with no supported level was tested properly. That is "not yet at this level", which is a different
    /// message from "not enough answers".</summary>
    public sealed record Outcome(bool Enough,string? Level,string? NotReachedLevel);
    public static Outcome Decide(PlacementPolicyInput p,int answered,IReadOnlyList<PlacementSkillEvidence> skills)
    {
        if(answered>=p.MinimumItems && skills.All(s=>s.SupportedQuestionLevel is not null))
            return new(true,skills.OrderBy(s=>Rank(s.SupportedQuestionLevel!)).First().SupportedQuestionLevel,null);
        if(answered<p.MinimumItems || skills.Any(s=>s.Count<p.MinimumItemsPerSkill)) return new(false,null,null);
        // Every skill without a supported level needs a band with a real amount of evidence to say it was not reached;
        // a thin band proves nothing either way.
        var lowest=new List<string>();
        foreach(var skill in skills.Where(s=>s.SupportedQuestionLevel is null))
        {
            var solid=skill.Bands.Where(b=>b.Count>=p.MinimumItemsPerBand && b.Maximum>0).OrderBy(b=>Rank(b.Level)).FirstOrDefault();
            if(solid is null) return new(false,null,null);
            lowest.Add(solid.Level);
        }
        // The lowest level tested, PreA1 included. This used to stop at A1 because PreA1 had too few questions to say anything
        // about; the bank now has a full routing window at PreA1 for every skill (checked 2026-11-18), so "not yet at PreA1"
        // is something the test can measure.
        return new(false,null,Levels[lowest.Select(Rank).Min()]);
    }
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
