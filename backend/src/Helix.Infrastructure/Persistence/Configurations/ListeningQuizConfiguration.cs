using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class ListeningQuizConfiguration : IEntityTypeConfiguration<ListeningQuiz>
{
    public void Configure(EntityTypeBuilder<ListeningQuiz> builder)
    {
        builder.ToTable("listening_quizzes");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.VideoId).HasColumnName("video_id").HasMaxLength(11).IsRequired();
        // Quizzes written before levels existed were pitched at A2-B2 learners, so they count as B1.
        builder.Property(x => x.CefrLevel).HasColumnName("cefr_level").HasMaxLength(2).IsRequired().HasDefaultValue("B1");
        builder.Property(x => x.Title).HasColumnName("title").HasMaxLength(300).IsRequired();
        builder.Property(x => x.ChannelTitle).HasColumnName("channel_title").HasMaxLength(200).IsRequired();
        builder.Property(x => x.CoveredUntilSeconds).HasColumnName("covered_until_seconds");
        builder.Property(x => x.CoversWholeVideo).HasColumnName("covers_whole_video");
        builder.Property(x => x.QuestionsJson).HasColumnName("questions_json").HasColumnType("jsonb").IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");

        builder.HasIndex(x => new { x.VideoId, x.CefrLevel }).IsUnique();
    }
}
