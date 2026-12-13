using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class ListeningDictationAttemptConfiguration : IEntityTypeConfiguration<ListeningDictationAttempt>
{
    public void Configure(EntityTypeBuilder<ListeningDictationAttempt> builder)
    {
        builder.ToTable("listening_dictation_attempts", t =>
        {
            t.HasCheckConstraint("ck_listening_dictation_attempts_counts",
                "correct_sentences >= 0 AND correct_sentences <= total_sentences AND correct_words >= 0 AND correct_words <= total_words");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.VideoId).HasColumnName("video_id").HasMaxLength(11).IsRequired();
        builder.Property(x => x.DictationId).HasColumnName("dictation_id").HasMaxLength(64).IsRequired();
        builder.Property(x => x.CefrLevel).HasColumnName("cefr_level").HasMaxLength(4).IsRequired();
        builder.Property(x => x.TotalSentences).HasColumnName("total_sentences");
        builder.Property(x => x.CorrectSentences).HasColumnName("correct_sentences");
        builder.Property(x => x.TotalWords).HasColumnName("total_words");
        builder.Property(x => x.CorrectWords).HasColumnName("correct_words");
        builder.Property(x => x.AnswersJson).HasColumnName("answers_json").HasColumnType("jsonb").IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");

        builder.HasIndex(x => new { x.StudentId, x.VideoId });
        // One row per dictation: a token sent twice (a retry, or a replayed request) never counts twice.
        builder.HasIndex(x => new { x.StudentId, x.DictationId }).IsUnique();

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
