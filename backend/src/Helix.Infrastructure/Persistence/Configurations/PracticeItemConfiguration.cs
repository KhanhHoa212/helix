using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class PracticeItemConfiguration : IEntityTypeConfiguration<PracticeItem>
{
    public void Configure(EntityTypeBuilder<PracticeItem> builder)
    {
        builder.ToTable("practice_items", table =>
        {
            table.HasCheckConstraint(
                "ck_practice_items_order",
                "order_index > 0 AND difficulty_rank BETWEEN 1 AND 3");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("item_id");
        builder.Property(x => x.DeckId).HasColumnName("deck_id").IsRequired();
        builder.Property(x => x.OrderIndex).HasColumnName("order_index").IsRequired();
        builder.Property(x => x.EnglishText).HasColumnName("english_text").HasMaxLength(600).IsRequired();
        builder.Property(x => x.VietnameseMeaning).HasColumnName("vietnamese_meaning").HasMaxLength(600).IsRequired();
        builder.Property(x => x.IpaTranscription).HasColumnName("ipa_transcription").HasMaxLength(600);
        builder.Property(x => x.GrammarNote).HasColumnName("grammar_note").HasMaxLength(600);
        builder.Property(x => x.HintsJson).HasColumnName("hints_json").HasColumnType("jsonb");
        builder.Property(x => x.FocusWordsJson).HasColumnName("focus_words_json").HasColumnType("jsonb");
        builder.Property(x => x.DefaultVoiceName).HasColumnName("default_voice_name").HasMaxLength(80).IsRequired();
        builder.Property(x => x.DifficultyRank).HasColumnName("difficulty_rank").HasDefaultValue(1);
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsRequired();

        builder.HasIndex(x => new { x.DeckId, x.OrderIndex })
            .IsUnique()
            .HasDatabaseName("idx_practice_items_deck_order");

        builder.HasOne(x => x.Deck)
            .WithMany(d => d.Items)
            .HasForeignKey(x => x.DeckId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
