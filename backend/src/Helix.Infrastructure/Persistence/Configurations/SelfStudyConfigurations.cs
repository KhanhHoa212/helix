using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

// The allowed values below are written literally by the migration, so changing a list is a new migration.
// Every foreign key is RESTRICT: a student's practice history must never disappear because something else was deleted.

internal static class SelfStudySql
{
    public static string In(string column, IEnumerable<string> values) =>
        column + " IN (" + string.Join(", ", values.Select(value => "'" + value + "'")) + ")";
}

public sealed class SelfStudySessionConfiguration : IEntityTypeConfiguration<SelfStudySession>
{
    public void Configure(EntityTypeBuilder<SelfStudySession> b)
    {
        b.ToTable("self_study_sessions", t =>
        {
            t.HasCheckConstraint("ck_self_study_sessions_skill", SelfStudySql.In("skill", SelfStudyPolicy.Skills));
            t.HasCheckConstraint("ck_self_study_sessions_level", SelfStudySql.In("practice_level", SelfStudyPolicy.Levels));
            t.HasCheckConstraint("ck_self_study_sessions_status", SelfStudySql.In("status", SelfStudyStatuses.All));
            t.HasCheckConstraint("ck_self_study_sessions_counts",
                "question_count > 0 AND correct_count >= 0 AND correct_count <= question_count");
            t.HasCheckConstraint("ck_self_study_sessions_ended", "(status = 'InProgress') = (ended_at IS NULL)");
            t.HasCheckConstraint("ck_self_study_sessions_passage_object",
                "passage_json IS NULL OR jsonb_typeof(passage_json) = 'object'");
        });

        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        b.Property(x => x.StudentId).HasColumnName("student_id");
        b.Property(x => x.Skill).HasColumnName("skill").HasMaxLength(24).IsRequired();
        b.Property(x => x.PracticeLevel).HasColumnName("practice_level").HasMaxLength(8).IsRequired();
        b.Property(x => x.FocusLabelKey).HasColumnName("focus_label_key").HasMaxLength(CatalogDetailLabel.MaxLength);
        b.Property(x => x.ReasonCode).HasColumnName("reason_code").HasMaxLength(32).IsRequired();
        b.Property(x => x.PassageJson).HasColumnName("passage_json").HasColumnType("jsonb");
        b.Property(x => x.Status).HasColumnName("status").HasMaxLength(12).IsRequired();
        b.Property(x => x.QuestionCount).HasColumnName("question_count");
        b.Property(x => x.CorrectCount).HasColumnName("correct_count").HasDefaultValue(0);
        b.Property(x => x.CreatedAt).HasColumnName("created_at");
        b.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken();
        b.Property(x => x.EndedAt).HasColumnName("ended_at");

        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);

        // A student has at most one open session per skill, so two taps on "start" cannot make two.
        b.HasIndex(x => new { x.StudentId, x.Skill }).IsUnique().HasFilter("status = 'InProgress'")
            .HasDatabaseName("uq_self_study_sessions_open");
        b.HasIndex(x => new { x.StudentId, x.Status, x.EndedAt }).IsDescending(false, false, true);
    }
}

public sealed class SelfStudyItemConfiguration : IEntityTypeConfiguration<SelfStudyItem>
{
    public void Configure(EntityTypeBuilder<SelfStudyItem> b)
    {
        b.ToTable("self_study_items", t =>
        {
            t.HasCheckConstraint("ck_self_study_items_source", SelfStudySql.In("source", SelfStudySources.All));
            t.HasCheckConstraint("ck_self_study_items_position", "position >= 1");
            // An answer is the chosen keys, the verdict and the time together, or nothing.
            t.HasCheckConstraint("ck_self_study_items_answer_shape",
                "(answered_at IS NULL) = (selected_keys_json IS NULL) AND (answered_at IS NULL) = (is_correct IS NULL)");
            t.HasCheckConstraint("ck_self_study_items_selected_array",
                "selected_keys_json IS NULL OR jsonb_typeof(selected_keys_json) = 'array'");
            t.HasCheckConstraint("ck_self_study_items_snapshot_object", "jsonb_typeof(snapshot_json) = 'object'");
            t.HasCheckConstraint("ck_self_study_items_label_pair", "(detail_label IS NULL) = (detail_label_key IS NULL)");
        });

        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        b.Property(x => x.SessionId).HasColumnName("session_id");
        b.Property(x => x.Position).HasColumnName("position");
        b.Property(x => x.QuestionVersionId).HasColumnName("question_version_id");
        b.Property(x => x.FamilyId).HasColumnName("family_id");
        b.Property(x => x.Source).HasColumnName("source").HasMaxLength(10).IsRequired();
        b.Property(x => x.IsReview).HasColumnName("is_review");
        b.Property(x => x.DetailLabel).HasColumnName("detail_label").HasMaxLength(CatalogDetailLabel.MaxLength);
        b.Property(x => x.DetailLabelKey).HasColumnName("detail_label_key").HasMaxLength(CatalogDetailLabel.MaxLength);
        b.Property(x => x.SnapshotJson).HasColumnName("snapshot_json").HasColumnType("jsonb").IsRequired();
        b.Property(x => x.SelectedKeysJson).HasColumnName("selected_keys_json").HasColumnType("jsonb");
        b.Property(x => x.IsCorrect).HasColumnName("is_correct");
        b.Property(x => x.AnsweredAt).HasColumnName("answered_at");

        b.HasOne(x => x.Session).WithMany(x => x.Items).HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionFamily>().WithMany().HasForeignKey(x => x.FamilyId).OnDelete(DeleteBehavior.Restrict);

        b.HasIndex(x => new { x.SessionId, x.Position }).IsUnique();
        b.HasIndex(x => new { x.SessionId, x.QuestionVersionId }).IsUnique();
        b.HasIndex(x => x.QuestionVersionId);
        b.HasIndex(x => x.FamilyId);
    }
}

public sealed class SelfStudyQuestionReportConfiguration : IEntityTypeConfiguration<SelfStudyQuestionReport>
{
    public void Configure(EntityTypeBuilder<SelfStudyQuestionReport> b)
    {
        b.ToTable("self_study_question_reports", t =>
        {
            t.HasCheckConstraint("ck_self_study_question_reports_reason", SelfStudySql.In("reason", SelfStudyReportReasons.All));
            t.HasCheckConstraint("ck_self_study_question_reports_status", SelfStudySql.In("status", SelfStudyReportStatuses.All));
            t.HasCheckConstraint("ck_self_study_question_reports_resolved", "(status = 'Resolved') = (resolved_at IS NOT NULL)");
        });

        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        b.Property(x => x.ItemId).HasColumnName("item_id");
        b.Property(x => x.StudentId).HasColumnName("student_id");
        b.Property(x => x.QuestionVersionId).HasColumnName("question_version_id");
        b.Property(x => x.Reason).HasColumnName("reason").HasMaxLength(20).IsRequired();
        b.Property(x => x.Note).HasColumnName("note").HasMaxLength(SelfStudyPolicy.Default.MaxReportNoteLength);
        b.Property(x => x.Status).HasColumnName("status").HasMaxLength(10).IsRequired();
        b.Property(x => x.ResolvedBy).HasColumnName("resolved_by");
        b.Property(x => x.ResolvedAt).HasColumnName("resolved_at");
        b.Property(x => x.CreatedAt).HasColumnName("created_at");

        b.HasOne<SelfStudyItem>().WithMany().HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.ResolvedBy).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);

        // One report per student per question, however many sessions showed it.
        b.HasIndex(x => new { x.StudentId, x.QuestionVersionId }).IsUnique();
        b.HasIndex(x => new { x.QuestionVersionId, x.Status });
        b.HasIndex(x => new { x.StudentId, x.CreatedAt });
    }
}
