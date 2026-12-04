using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class DailyStudyPlanConfiguration : IEntityTypeConfiguration<DailyStudyPlan>
{
    public void Configure(EntityTypeBuilder<DailyStudyPlan> b)
    {
        // The goals are written literally by the migration, so changing the list is a new migration.
        b.ToTable("daily_study_plans", t =>
        {
            t.HasCheckConstraint("ck_daily_study_plans_goal", "goal_minutes IN (5, 10, 15)");
            t.HasCheckConstraint("ck_daily_study_plans_steps_array", "jsonb_typeof(steps_json) = 'array'");
        });

        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        b.Property(x => x.StudentId).HasColumnName("student_id");
        b.Property(x => x.PlanDate).HasColumnName("plan_date");
        b.Property(x => x.GoalMinutes).HasColumnName("goal_minutes");
        b.Property(x => x.StepsJson).HasColumnName("steps_json").HasColumnType("jsonb").IsRequired();
        b.Property(x => x.CreatedAt).HasColumnName("created_at");
        b.Property(x => x.UpdatedAt).HasColumnName("updated_at");

        // A student's practice history must not disappear because something else was deleted (as for self-study sessions).
        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);

        // One plan a day. Also serves "the newest plan of the student" (goal carried over to a new day).
        b.HasIndex(x => new { x.StudentId, x.PlanDate }).IsUnique().HasDatabaseName("uq_daily_study_plans_student_date");
    }
}
