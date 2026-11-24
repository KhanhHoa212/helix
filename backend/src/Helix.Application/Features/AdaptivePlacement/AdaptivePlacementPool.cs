using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

internal static class AdaptivePlacementPool
{
    internal static async Task<Dictionary<string,int>> SkillsAsync(IApplicationDbContext db,CancellationToken ct)
    {
        var skills=await db.SkillAreas.AsNoTracking().Where(s=>AdaptivePlacementPolicy.Skills.Contains(s.Name)).ToDictionaryAsync(s=>s.Name,s=>s.Id,ct);
        if(skills.Count!=AdaptivePlacementPolicy.Skills.Length) throw AdaptivePlacementPolicy.Error("ADAPTIVE_SKILLS_MISSING");
        return skills;
    }
    /// <summary>The bank a placement policy draws from, whether that bank is open, and the ids of the three skills, read in one round trip.</summary>
    internal sealed record PoolSetup(long BankId,bool Active,IReadOnlyDictionary<string,int> Skills);
    internal static async Task<PoolSetup> SetupAsync(IApplicationDbContext db,long blueprintVersionId,CancellationToken ct)
    {
        var rows=await (from p in db.PlacementBlueprintVersions.AsNoTracking() where p.Id==blueprintVersionId
            from k in db.SkillAreas.AsNoTracking() where AdaptivePlacementPolicy.Skills.Contains(k.Name)
            select new{p.BankId,Active=db.CatalogBanks.Any(b=>b.BankId==p.BankId && b.Status=="Active"),k.Name,SkillId=k.Id}).ToArrayAsync(ct);
        if(rows.Length!=AdaptivePlacementPolicy.Skills.Length) throw AdaptivePlacementPolicy.Error("ADAPTIVE_SKILLS_MISSING");
        return new(rows[0].BankId,rows[0].Active,rows.ToDictionary(r=>r.Name,r=>r.SkillId));
    }
    /// <param name="pendingBlockId">With <paramref name="studentId"/>: also treat the questions and the passage of this delivered block as seen by the
    /// student. Answering the last question of a block records exactly those as seen, so this gives the pool as it will be once that answer is
    /// in, which is what lets the next group be chosen before the answer arrives (see <see cref="PlacementAccelerator"/>).</param>
    internal static IQueryable<QuestionSetVersion> Eligible(IApplicationDbContext db,long bankId,PlacementPolicyInput policy,long? studentId=null,long? attemptId=null,long? pendingBlockId=null)
    {
        var query=db.QuestionSetVersions.AsNoTracking().Where(s=>s.BankId==bankId && s.DeletedAt==null && s.ReviewStatus=="Approved" &&
            s.EligibilityStatus=="Eligible" && s.IsCurrentForSelection && s.SealedAt!=null && s.Items.Any() && s.Items.Count<=policy.MaximumItems &&
            !s.Items.Any(i=>i.QuestionVersion.DeletedAt!=null || i.QuestionVersion.ReviewStatus!="Approved" ||
                i.QuestionVersion.EligibilityStatus!="Eligible" || i.QuestionVersion.SealedAt==null ||
                !policy.AllowedLevels.Contains(i.QuestionVersion.TargetCefr!) ||
                (i.QuestionVersion.Type!="SingleChoice" && i.QuestionVersion.Type!="MultipleChoice") ||
                i.QuestionVersion.GradingPolicyVersion!="objective-v1" || i.QuestionVersion.Family.ProtectedPurpose!="Placement"))
            .Where(s=>s.StimulusVersionId==null || db.ContentStimulusVersions.Any(v=>v.Id==s.StimulusVersionId && v.SealedAt!=null &&
                db.ContentStimuli.Any(c=>c.Id==v.StimulusId && (c.Status=="Draft" || c.Status=="Active"))));
        if(studentId is long learner) query=query.Where(Not(SeenBy(db,learner,pendingBlockId)));
        if (attemptId is long attempt)
            query = query.Where(set => !set.Items.Any(member => db.DeliveryItems.Any(item =>
                db.DeliveryBlocks.Any(block => block.Id == item.BlockId && block.AssessmentAttemptId == attempt) &&
                db.QuestionContentVersions.Any(previous => previous.Id == item.QuestionVersionId &&
                    (previous.FamilyId == member.QuestionVersion.FamilyId ||
                     member.QuestionVersion.DuplicateFingerprint != "" && previous.DuplicateFingerprint == member.QuestionVersion.DuplicateFingerprint)))) &&
                (set.StimulusVersionId == null || !db.ContentStimulusVersions.Any(stimulus => stimulus.Id == set.StimulusVersionId &&
                    db.DeliveryBlocks.Any(block => block.AssessmentAttemptId == attempt &&
                        db.QuestionSetVersions.Any(previous => previous.Id == block.QuestionSetVersionId &&
                            db.ContentStimulusVersions.Any(context => context.Id == previous.StimulusVersionId &&
                                (context.StimulusId == stimulus.StimulusId || context.ContentHash == stimulus.ContentHash)))))));
        return query;
    }
    /// <summary>
    /// Whether the student has seen any of a set: one of its questions (its family, or a question with the same duplicate fingerprint as one
    /// of a seen family), or its passage (the same passage, or one with the same content). <paramref name="pendingBlockId"/> also counts the
    /// questions and the passage of that delivered block as seen (see <see cref="Eligible"/>). One expression, used both to leave seen sets
    /// out and to flag them, so the two can never disagree.
    /// </summary>
    internal static Expression<Func<QuestionSetVersion,bool>> SeenBy(IApplicationDbContext db,long learner,long? pendingBlockId)
    {
        Expression<Func<QuestionSetVersion,bool>> seen=s=>
            s.Items.Any(i=>db.StudentContentExposures.Any(e=>e.StudentId==learner && e.QuestionFamilyId!=null &&
                (e.QuestionFamilyId==i.QuestionVersion.FamilyId || i.QuestionVersion.DuplicateFingerprint!="" &&
                    db.QuestionContentVersions.Any(p=>p.FamilyId==e.QuestionFamilyId && p.DuplicateFingerprint==i.QuestionVersion.DuplicateFingerprint)))) ||
            s.StimulusVersionId!=null && db.ContentStimulusVersions.Where(v=>v.Id==s.StimulusVersionId)
                .Any(v=>db.StudentContentExposures.Any(e=>e.StudentId==learner && e.StimulusId!=null &&
                    (e.StimulusId==v.StimulusId || db.ContentStimulusVersions.Any(p=>p.StimulusId==e.StimulusId && p.ContentHash==v.ContentHash))));
        if(pendingBlockId is not long pending) return seen;
        // The same two rules, with the block's questions and passage in place of the recorded exposures.
        Expression<Func<QuestionSetVersion,bool>> inBlock=s=>
            s.Items.Any(i=>db.DeliveryItems.Any(d=>d.BlockId==pending && db.QuestionContentVersions.Any(x=>x.Id==d.QuestionVersionId &&
                (x.FamilyId==i.QuestionVersion.FamilyId || i.QuestionVersion.DuplicateFingerprint!="" &&
                    db.QuestionContentVersions.Any(p=>p.FamilyId==x.FamilyId && p.DuplicateFingerprint==i.QuestionVersion.DuplicateFingerprint))))) ||
            s.StimulusVersionId!=null && db.ContentStimulusVersions.Where(v=>v.Id==s.StimulusVersionId)
                .Any(v=>db.DeliveryBlocks.Any(b=>b.Id==pending && db.QuestionSetVersions.Any(ps=>ps.Id==b.QuestionSetVersionId &&
                    db.ContentStimulusVersions.Any(pv=>pv.Id==ps.StimulusVersionId &&
                        (pv.StimulusId==v.StimulusId || db.ContentStimulusVersions.Any(p=>p.StimulusId==pv.StimulusId && p.ContentHash==v.ContentHash))))));
        return Expression.Lambda<Func<QuestionSetVersion,bool>>(Expression.OrElse(seen.Body,Substitute(inBlock.Body,inBlock.Parameters[0],seen.Parameters[0])),seen.Parameters);
    }
    internal static Expression<Func<T,bool>> Not<T>(Expression<Func<T,bool>> predicate)=>
        Expression.Lambda<Func<T,bool>>(Expression.Not(predicate.Body),predicate.Parameters);
    /// <summary>Puts <paramref name="with"/> where <paramref name="parameter"/> appears in <paramref name="body"/>: composes expressions EF can translate.</summary>
    internal static Expression Substitute(Expression body,ParameterExpression parameter,Expression with)=>new Substitution(parameter,with).Visit(body);
    private sealed class Substitution(ParameterExpression parameter,Expression with):ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node)=>node==parameter?with:base.VisitParameter(node);
    }
    internal static IQueryable<QuestionSetVersion> ForSkill(IApplicationDbContext db,long bankId,PlacementPolicyInput p,string skill,int skillId,long? student=null,long? attemptId=null,long? pendingBlockId=null)
    {
        var query=Eligible(db,bankId,p,student,attemptId,pendingBlockId).Where(s=>s.Items.All(i=>i.QuestionVersion.SkillAreaId==skillId));
        return skill is "Grammar" or "Vocabulary" ? query.Where(s=>s.StimulusVersionId==null && s.Items.Count==1) : query.Where(s=>
            db.ContentStimulusVersions.Any(v=>v.Id==s.StimulusVersionId && v.Kind==skill &&
                (skill!="Listening" || v.AudioStorageKey!=null && v.AudioStorageKey!="")));
    }
    internal static async Task<int?> MinimumLoadAsync(IQueryable<QuestionSetVersion> sets,int required,int maximum,CancellationToken ct)
    {
        if(required<=0) return 0;
        var sizes=await sets.GroupBy(s=>s.Items.Count).Select(g=>new{Size=g.Key,Count=g.Count()}).ToArrayAsync(ct);
        return AdaptivePlacementPolicy.MinimumLoad(sizes.SelectMany(g=>Enumerable.Repeat(g.Size,Math.Min(g.Count,maximum/Math.Max(1,g.Size)))),required,maximum);
    }
    /// <summary>The sets whose questions are all at one of <paramref name="near"/> (the requested level and its neighbours).</summary>
    internal static IQueryable<QuestionSetVersion> WithinLevels(IQueryable<QuestionSetVersion> pool,string[] near)=>
        pool.Where(s=>s.Items.All(i=>near.Contains(i.QuestionVersion.TargetCefr!)));
    /// <summary>How many distinct approved questions the bank holds for a skill, in total and at each level. This is the
    /// whole bank, not what one student has left.</summary>
    private static async Task<(Dictionary<string,int> PerLevel,int Total)> LevelCountsAsync(IQueryable<QuestionSetVersion> query,CancellationToken ct)
    {
        var levelled=await query.SelectMany(s=>s.Items)
            .Select(i=>new{i.QuestionVersionId,i.QuestionVersion.TargetCefr}).Distinct().ToArrayAsync(ct);
        var perLevel=levelled.Where(x=>x.TargetCefr!=null).GroupBy(x=>x.TargetCefr!)
            .ToDictionary(g=>g.Key,g=>g.Count(),StringComparer.Ordinal);
        return (perLevel,levelled.Length);
    }
    /// <summary>How many groups the bank holds for a skill at each level: a set counts at the rounded average of its questions' levels.</summary>
    private static async Task<Dictionary<string,int>> GroupsByLevelAsync(IQueryable<QuestionSetVersion> query,CancellationToken ct)
    {
        var averages=await query.Select(s=>s.Items.Average(i=>
            i.QuestionVersion.TargetCefr=="PreA1"?0.0:i.QuestionVersion.TargetCefr=="A1"?1.0:i.QuestionVersion.TargetCefr=="A2"?2.0:
            i.QuestionVersion.TargetCefr=="B1"?3.0:i.QuestionVersion.TargetCefr=="B2"?4.0:i.QuestionVersion.TargetCefr=="C1"?5.0:6.0)).ToListAsync(ct);
        return averages.GroupBy(a=>AdaptivePlacementPolicy.Levels[Math.Clamp((int)Math.Round(a,MidpointRounding.AwayFromZero),0,AdaptivePlacementPolicy.Levels.Length-1)])
            .ToDictionary(g=>g.Key,g=>g.Count(),StringComparer.Ordinal);
    }
    /// <summary>The levels of one skill that hold at least one routing window of questions: the levels the router can
    /// both enter and leave. See <see cref="AdaptivePlacementPolicy.RoutingLevels"/>.</summary>
    internal static async Task<string[]> RoutableLevelsAsync(IApplicationDbContext db,long bank,PlacementPolicyInput p,string skill,int skillId,CancellationToken ct)
    {
        var (perLevel,_)=await LevelCountsAsync(ForSkill(db,bank,p,skill,skillId),ct);
        return p.AllowedLevels.Where(level=>perLevel.GetValueOrDefault(level)>=p.RoutingWindowItems)
            .OrderBy(AdaptivePlacementPolicy.Rank).ToArray();
    }
    internal static async Task<PlacementCapacity[]> CapacityAsync(IApplicationDbContext db,long bank,PlacementPolicyInput p,CancellationToken ct)
    {
        var skills=await SkillsAsync(db,ct);var result=new List<PlacementCapacity>();
        foreach(var skill in AdaptivePlacementPolicy.Skills)
        {
            var query=ForSkill(db,bank,p,skill,skills[skill]);
            // Routing only counts answers given at the level it is currently on, so a level holding fewer
            // than one window of questions is a level routing can enter but never leave. Report those.
            var (perLevel,total)=await LevelCountsAsync(query,ct);
            var thin=p.AllowedLevels.Where(level=>perLevel.GetValueOrDefault(level)<p.RoutingWindowItems)
                .OrderBy(AdaptivePlacementPolicy.Rank).ToArray();
            result.Add(new(skill,total,
                await query.CountAsync(ct),await MinimumLoadAsync(query,p.MinimumItemsPerSkill,p.MaximumItems,ct),
                perLevel.GetValueOrDefault(p.StartingLevel),p.RoutingWindowItems,thin,await GroupsByLevelAsync(query,ct),perLevel));
        }
        return result.ToArray();
    }
    /// <summary>One question of one set that is eligible for a skill, with the size of its set. Everything the readiness checks need comes from these.</summary>
    private sealed class ReadyRow
    {
        public string Skill { get; set; } = "";
        public long SetId { get; set; }
        public int Size { get; set; }
        public long QuestionId { get; set; }
        public string? Level { get; set; }
    }
    /// <summary>Checks that the bank can serve the policy, and returns the skills' ids (the caller needs them next). The three skills are read in one
    /// statement: this runs while a student waits for a test to start.</summary>
    internal static async Task<Dictionary<string,int>> RequireReadyAsync(IApplicationDbContext db,long bank,PlacementPolicyInput p,CancellationToken ct)
    {
        var skills=await SkillsAsync(db,ct);
        IQueryable<ReadyRow>? union=null;
        foreach(var skill in AdaptivePlacementPolicy.Skills)
        {
            var name=skill;
            var part=ForSkill(db,bank,p,skill,skills[skill]).SelectMany(s=>s.Items,(s,i)=>new ReadyRow{Skill=EF.Constant(name),SetId=s.Id,Size=s.Items.Count,
                QuestionId=i.QuestionVersionId,Level=i.QuestionVersion.TargetCefr});
            union=union is null?part:union.Concat(part);
        }
        var rows=await union!.ToListAsync(ct);
        var loads=new List<int?>();var questions=0;var atStart=new List<int>();
        foreach(var skill in AdaptivePlacementPolicy.Skills)
        {
            var own=rows.Where(r=>r.Skill==skill).ToList();
            // The sets and how large each is; the distinct questions and the level each sits at.
            var sizes=own.GroupBy(r=>r.SetId).Select(g=>g.First().Size).GroupBy(size=>size).Select(g=>new{Size=g.Key,Count=g.Count()}).ToArray();
            var distinct=own.Select(r=>new{r.QuestionId,r.Level}).Distinct().ToArray();
            questions+=distinct.Length;
            atStart.Add(distinct.Count(x=>x.Level==p.StartingLevel));
            var required=p.MinimumItemsPerSkill;
            loads.Add(required<=0?0:AdaptivePlacementPolicy.MinimumLoad(sizes.SelectMany(g=>Enumerable.Repeat(g.Size,Math.Min(g.Count,p.MaximumItems/Math.Max(1,g.Size)))),required,p.MaximumItems));
        }
        if(loads.Any(l=>l is null) || loads.Sum(l=>l!.Value)>p.MaximumItems || questions<p.MinimumItems)
            throw AdaptivePlacementPolicy.Error("ADAPTIVE_POOL_INCOMPLETE");
        // Routing reads a window of answers at the current level and ignores everything else, so a skill
        // with fewer than a full window at the starting level can never move off it: that skill would be
        // pinned to the starting level for every student and drag the whole estimate down with it.
        if(atStart.Any(n=>n<p.RoutingWindowItems))
            throw AdaptivePlacementPolicy.Error("ADAPTIVE_START_LEVEL_MISSING");
        return skills;
    }
}
