using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Assessments;

public class AdaptivePlacementPolicyTests
{
    private static PlacementPolicyInput Policy=>new("A1",["A1","A2"],8,16,2,30,2,2,75,50,2);
    [Fact]
    public void Policy_RequiresExplicitConsistentLimits()
    {
        AdaptivePlacementPolicy.Require(Policy);
        foreach(var invalid in new[]{Policy with{MaximumItems=7},Policy with{MinimumItems=5},Policy with{AllowedLevels=["A2"]},
            Policy with{UpThresholdPercent=50},Policy with{RoutingWindowItems=1},Policy with{AudioGrants=0}})
            Assert.Throws<ConflictException>(()=>AdaptivePlacementPolicy.Require(invalid));
    }
    [Fact]
    public void Policy_ReorderedAllowedLevelsDoNotCreateANewAttemptAllowance()
    {
        Assert.True(AdaptivePlacementPolicy.Equivalent(Policy,Policy with{AllowedLevels=["A2","A1"]}));
        Assert.False(AdaptivePlacementPolicy.Equivalent(Policy,Policy with{Minutes=20}));
    }
    [Fact]
    public void Routing_WaitsForAFullWindowAndUsesOnlyTheCurrentSkill()
    {
        AdaptivePlacementPolicy.Observation[] first=[new("Grammar","A1",1,1,1),new("Reading","A1",1,1,2)];
        Assert.Equal("A1",AdaptivePlacementPolicy.RouteFor(Policy,"Grammar",first).Level);
        var next=first.Append(new("Grammar","A1",1,1,3)).ToArray();
        Assert.Equal("A2",AdaptivePlacementPolicy.RouteFor(Policy,"Grammar",next).Level);
        var down=next.Concat([new AdaptivePlacementPolicy.Observation("Grammar","A2",0,1,4),new("Grammar","A2",0,1,5)]).ToArray();
        Assert.Equal("A1",AdaptivePlacementPolicy.RouteFor(Policy,"Grammar",down).Level);
    }
    [Fact]
    public void Stopping_RequiresEverySkillAndStableEvidence()
    {
        var rows=AdaptivePlacementPolicy.Skills.SelectMany((s,index)=>new[]{new AdaptivePlacementPolicy.Observation(s,"A1",1,2,index*3),new(s,"A1",1,2,index*3+1),new(s,"A1",1,2,index*3+2)}).ToArray();
        Assert.True(AdaptivePlacementPolicy.CanStop(Policy,rows));
        Assert.False(AdaptivePlacementPolicy.CanStop(Policy,rows.Where(r=>r.Skill!="Reading").ToArray()));
    }
    // The published policy: all seven levels, start at A2, four-question window, 24 to 40 questions, 8 per skill.
    private static PlacementPolicyInput Published=>new("A2",["PreA1","A1","A2","B1","B2","C1","C2"],24,40,8,30,1,4,75,50,3);
    private static readonly string[] WithoutPreA1=["A1","A2","B1","B2","C1","C2"];
    private static AdaptivePlacementPolicy.Observation[] Answers(string skill,string level,int correct,int total,int firstSequence)=>
        Enumerable.Range(0,total).Select(i=>new AdaptivePlacementPolicy.Observation(skill,level,i<correct?1:0,1,firstSequence+i)).ToArray();

    [Fact]
    public void Routing_WhenTheBankHasNothingBelowALevel_TheSkillSettlesThereInsteadOfNeverFinishing()
    {
        // A student who fails A2 and then A1 is sent to PreA1, but the bank holds almost nothing there.
        var history=Answers("Grammar","A2",1,4,1).Concat(Answers("Grammar","A1",0,4,10)).ToArray();

        var unbounded=AdaptivePlacementPolicy.RouteFor(Published,"Grammar",history);
        Assert.Equal("PreA1",unbounded.Level);
        Assert.False(unbounded.Stable); // the defect: asked about a level it cannot fill, the skill never settles

        var bounded=AdaptivePlacementPolicy.RouteFor(Published,"Grammar",history,WithoutPreA1);
        Assert.Equal("A1",bounded.Level);
        Assert.True(bounded.Stable);
    }
    [Fact]
    public void Routing_AtTheTopOfWhatTheBankHolds_TheSkillSettlesThere()
    {
        string[] routable=["A1","A2"];
        var history=Answers("Reading","A2",4,4,1);

        var route=AdaptivePlacementPolicy.RouteFor(Published,"Reading",history,routable);

        Assert.Equal("A2",route.Level);
        Assert.True(route.Stable);
    }
    [Fact]
    public void Routing_WhenTheStartingLevelIsNotUsable_StartsAtTheNearestUsableLevel()
    {
        Assert.Equal("A1",AdaptivePlacementPolicy.RouteFor(Published,"Reading",[],["A1","B1"]).Level); // tie: the lower one
        Assert.Equal("B1",AdaptivePlacementPolicy.RouteFor(Published,"Reading",[],["PreA1","B1"]).Level);
        Assert.Equal("A2",AdaptivePlacementPolicy.RouteFor(Published,"Reading",[],["A1","A2","B1"]).Level);
    }
    [Fact]
    public void Routing_IgnoresAnswersGivenAtLevelsItCannotUse()
    {
        // Four answers at PreA1 (a level with too little content to route on) must not move a skill that works at A1 and up.
        var history=Answers("Grammar","PreA1",0,4,1);

        Assert.Equal("A2",AdaptivePlacementPolicy.RouteFor(Published,"Grammar",history,WithoutPreA1).Level);
    }
    [Fact]
    public void Routing_WhenNoAllowedLevelIsUsable_KeepsTheAllowedLevels()
    {
        Assert.Equal(Published.AllowedLevels,AdaptivePlacementPolicy.RoutingLevels(Published,["Z9"]));
        Assert.Equal(Published.AllowedLevels,AdaptivePlacementPolicy.RoutingLevels(Published,null));
        Assert.Equal(["A1","B1"],AdaptivePlacementPolicy.RoutingLevels(Published,["B1","A1","Z9"]));
    }
    [Fact]
    public void Stopping_WhenEverySkillSettlesAtTheFloorOfItsBank_TheTestCanEnd()
    {
        var history=AdaptivePlacementPolicy.Skills.SelectMany((skill,i)=>
            Answers(skill,"A2",1,4,i*100+1).Concat(Answers(skill,"A1",0,4,i*100+10))).ToArray();
        var routable=AdaptivePlacementPolicy.Skills.ToDictionary(s=>s,_=>WithoutPreA1);

        Assert.False(AdaptivePlacementPolicy.CanStop(Published,history));
        Assert.True(AdaptivePlacementPolicy.CanStop(Published,history,routable));
    }
    [Fact]
    public void Pool_LevelFilter_TranslatesToSqlWithoutTouchingADatabase()
    {
        // The mocked sets used elsewhere run LINQ in memory, so only this proves the filter is something the database can run.
        using var db=new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        string[] near=["A1","A2"];

        var sql=AdaptivePlacementPool.WithinLevels(AdaptivePlacementPool.ForSkill(db,1,Published,"Grammar",7),near).ToQueryString();

        Assert.Contains("@near",sql);
    }
    private static PlacementSkillEvidence Skill(string code,int count,string? supported,params PlacementBandEvidence[] bands)=>
        new(1,code,count,bands.Sum(b=>b.Earned),bands.Sum(b=>b.Maximum),supported,bands);
    private static PlacementBandEvidence Band(string level,int count,decimal earned)=>new(level,count,earned,count);

    [Fact]
    public void Outcome_WithALevelInEverySkill_IsTheLowestOne()
    {
        var outcome=AdaptivePlacementPolicy.Decide(Published,26,[Skill("Grammar",9,"B1",Band("B1",4,4)),
            Skill("Vocabulary",9,"A2",Band("A2",4,4)),Skill("Reading",8,"B2",Band("B2",4,4))]);

        Assert.True(outcome.Enough);
        Assert.Equal("A2",outcome.Level);
        Assert.Null(outcome.NotReachedLevel);
    }
    [Fact]
    public void Outcome_WhenEnoughWasAnsweredButNoLevelHeldUp_SaysWhichLevelWasNotReached()
    {
        // The attempt that ran to its end with 9 of 40 right: every skill answered, none above A1.
        var outcome=AdaptivePlacementPolicy.Decide(Published,40,[
            Skill("Grammar",14,null,Band("A1",10,2),Band("A2",4,1)),
            Skill("Vocabulary",13,"A1",Band("A1",9,8)),
            Skill("Reading",13,null,Band("A1",4,1),Band("B1",9,3))]);

        Assert.False(outcome.Enough);
        Assert.Null(outcome.Level);
        Assert.Equal("A1",outcome.NotReachedLevel);
    }
    [Fact]
    public void Outcome_WhenTheLowestLevelTestedIsPreA1_IsReportedAsNotYetPreA1()
    {
        // PreA1 now has a full routing window in the bank, so a student who does not hold up even there is told exactly that.
        var outcome=AdaptivePlacementPolicy.Decide(Published,30,[Skill("Grammar",10,"A1",Band("A1",10,9)),
            Skill("Vocabulary",10,null,Band("PreA1",10,4)),Skill("Reading",10,"A1",Band("A1",10,9))]);

        Assert.Equal("PreA1",outcome.NotReachedLevel);
    }
    [Theory]
    [InlineData(23,8)] // fewer answers than the minimum
    [InlineData(30,7)] // one skill answered too little
    public void Outcome_WithTooFewAnswers_IsNotEnoughEvidenceRatherThanNotReached(int answered,int readingCount)
    {
        var outcome=AdaptivePlacementPolicy.Decide(Published,answered,[Skill("Grammar",8,null,Band("A1",8,1)),
            Skill("Vocabulary",8,null,Band("A1",8,1)),Skill("Reading",readingCount,null,Band("A1",readingCount,1))]);

        Assert.False(outcome.Enough);
        Assert.Null(outcome.NotReachedLevel);
    }
    [Fact]
    public void Outcome_WhenASkillWasOnlyTestedThinly_DoesNotClaimALevelWasNotReached()
    {
        // Vocabulary was spread over levels two answers each: no band has enough evidence to say a level was not reached.
        var outcome=AdaptivePlacementPolicy.Decide(Published,30,[Skill("Grammar",10,null,Band("A1",10,2)),
            Skill("Vocabulary",10,null,Band("A1",2,2),Band("A2",2,1),Band("B1",2,0),Band("B2",2,0),Band("C1",2,0)),
            Skill("Reading",10,"A1",Band("A1",10,9))]);

        Assert.Null(outcome.NotReachedLevel);
    }
    [Fact]
    public void Capacity_PreservesWholeGroupsAndRespectsTheQuestionBudget()
    {
        Assert.Equal(6,AdaptivePlacementPolicy.MinimumLoad([3,3,3],4,8));
        Assert.Null(AdaptivePlacementPolicy.MinimumLoad([9],4,8));
        Assert.Null(AdaptivePlacementPolicy.MinimumLoad([2],4,8));
    }
    [Fact]
    public void Snapshot_RoundTripsExplicitPolicyAndDynamicSkillIds()
    {
        var skills=AdaptivePlacementPolicy.Skills.Select((s,index)=>(s,id:index+100)).ToDictionary(x=>x.s,x=>x.id);
        var snapshot=AdaptivePlacementPolicy.Snapshot(Policy,skills);
        Assert.Contains("100",snapshot);
        var restored=AdaptivePlacementPolicy.FromSnapshot(snapshot);
        Assert.Equal(Policy.MaximumItems,restored.MaximumItems);
        Assert.Equal(Policy.AllowedLevels,restored.AllowedLevels);
        Assert.Equal(Policy.AudioGrants,restored.AudioGrants);
    }
}
