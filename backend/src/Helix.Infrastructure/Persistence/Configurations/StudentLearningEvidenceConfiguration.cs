using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class StudentLearningEvidenceConfiguration : IEntityTypeConfiguration<StudentLearningEvidence>
{
    // The levels and finalities a row may carry. The migration writes these literally, so changing a list is a new migration.
    private const string Bands = "'PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'";
    private const string Finalities = "'Final', 'Provisional', 'Engagement'";

    public void Configure(EntityTypeBuilder<StudentLearningEvidence> b)
    {
        b.ToTable("student_learning_evidence", t =>
        {
            t.HasCheckConstraint("ck_student_learning_evidence_skill",
                "skill IN (" + string.Join(", ", CompanionSkills.All.Select(s => "'" + s + "'")) + ")");
            t.HasCheckConstraint("ck_student_learning_evidence_finality", "finality IN (" + Finalities + ")");
            t.HasCheckConstraint("ck_student_learning_evidence_score_range",
                "score_ratio IS NULL OR (score_ratio >= 0 AND score_ratio <= 1)");
            t.HasCheckConstraint("ck_student_learning_evidence_shape",
                "(finality = 'Engagement' AND score_ratio IS NULL AND weight = 0) OR " +
                "(finality <> 'Engagement' AND score_ratio IS NOT NULL AND weight > 0)");
            t.HasCheckConstraint("ck_student_learning_evidence_band",
                "cefr_band IS NULL OR (finality = 'Final' AND cefr_band IN (" + Bands + "))");
            t.HasCheckConstraint("ck_student_learning_evidence_detail_object", "jsonb_typeof(detail_json) = 'object'");
            t.HasCheckConstraint("ck_student_learning_evidence_text_present",
                "source <> '' AND source_ref <> '' AND idempotency_key <> ''");
        });

        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        b.Property(x => x.StudentId).HasColumnName("student_id");
        b.Property(x => x.Source).HasColumnName("source").HasMaxLength(40).IsRequired();
        b.Property(x => x.SourceRef).HasColumnName("source_ref").HasMaxLength(80).IsRequired();
        b.Property(x => x.Skill).HasColumnName("skill").HasMaxLength(24).IsRequired();
        b.Property(x => x.DetailTag).HasColumnName("detail_tag").HasMaxLength(120);
        b.Property(x => x.ScoreRatio).HasColumnName("score_ratio").HasPrecision(5, 4);
        b.Property(x => x.Finality).HasColumnName("finality").HasMaxLength(12).IsRequired();
        b.Property(x => x.Weight).HasColumnName("weight").HasPrecision(4, 2);
        b.Property(x => x.CefrBand).HasColumnName("cefr_band").HasMaxLength(8);
        b.Property(x => x.NeedsRecheck).HasColumnName("needs_recheck").HasDefaultValue(false);
        b.Property(x => x.DetailJson).HasColumnName("detail_json").HasColumnType("jsonb").HasDefaultValueSql("'{}'::jsonb").IsRequired();
        b.Property(x => x.OccurredAt).HasColumnName("occurred_at");
        b.Property(x => x.RecordedAt).HasColumnName("recorded_at").HasDefaultValueSql("now()");
        b.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(160).IsRequired();

        // Users are deactivated, never deleted, so a student's history cannot be orphaned.
        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => x.IdempotencyKey).IsUnique();
        b.HasIndex(x => new { x.StudentId, x.OccurredAt }).IsDescending(false, true);
        b.HasIndex(x => new { x.StudentId, x.Skill, x.Finality });
    }
}
