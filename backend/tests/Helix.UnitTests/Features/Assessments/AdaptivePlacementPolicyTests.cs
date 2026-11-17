using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AdaptivePlacement;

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
