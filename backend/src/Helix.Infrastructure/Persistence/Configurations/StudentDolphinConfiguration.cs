using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class StudentDolphinConfiguration : IEntityTypeConfiguration<StudentDolphin>
{
    public void Configure(EntityTypeBuilder<StudentDolphin> builder)
    {
        builder.ToTable("student_dolphins", t =>
        {
            t.HasCheckConstraint("ck_student_dolphins_weight", "weight_grams > 0");
            t.HasCheckConstraint("ck_student_dolphins_coin_balance", "coin_balance >= 0");
            t.HasCheckConstraint("ck_student_dolphins_coins_earned", "coins_earned_total >= 0");
            t.HasCheckConstraint("ck_student_dolphins_growth_level", "growth_level IS NULL OR growth_level BETWEEN 1 AND 5");
            t.HasCheckConstraint("ck_student_dolphins_upgrade_attempts", "upgrade_attempts >= 0");
            t.HasCheckConstraint("ck_student_dolphins_nutrition", "stored_nutrition_grams >= 0 AND weight_grams::bigint + stored_nutrition_grams <= 2147483647");
            t.HasCheckConstraint("ck_student_dolphins_feeding_cycle", "feeding_cycle BETWEEN 0 AND 2");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.Name).HasColumnName("name").HasMaxLength(40).IsRequired();
        builder.Property(x => x.Species).HasColumnName("species").HasMaxLength(40).IsRequired();
        builder.Property(x => x.WeightGrams).HasColumnName("weight_grams");
        builder.Property(x => x.GrowthLevel).HasColumnName("growth_level");
        builder.Property(x => x.UpgradeAttempts).HasColumnName("upgrade_attempts");
        builder.Property(x => x.StoredNutritionGrams).HasColumnName("stored_nutrition_grams").HasDefaultValue(0);
        builder.Property(x => x.FeedingCycle).HasColumnName("feeding_cycle").HasDefaultValue(0);
        builder.Property(x => x.DietHistory).HasColumnName("diet_history").HasMaxLength(160).HasDefaultValue("").IsRequired();
        builder.Property(x => x.CoinBalance).HasColumnName("coin_balance");
        builder.Property(x => x.CoinsEarnedTotal).HasColumnName("coins_earned_total");
        builder.Property(x => x.EquippedHat).HasColumnName("equipped_hat").HasMaxLength(60);
        builder.Property(x => x.EquippedGlasses).HasColumnName("equipped_glasses").HasMaxLength(60);
        builder.Property(x => x.EquippedNeck).HasColumnName("equipped_neck").HasMaxLength(60);
        builder.Property(x => x.EquippedBack).HasColumnName("equipped_back").HasMaxLength(60);
        builder.Property(x => x.EquippedSkin).HasColumnName("equipped_skin").HasMaxLength(60).IsRequired();
        builder.Property(x => x.EquippedBackground).HasColumnName("equipped_background").HasMaxLength(60).IsRequired();
        builder.Property(x => x.EquippedEffect).HasColumnName("equipped_effect").HasMaxLength(60);
        builder.Property(x => x.DecorLayout).HasColumnName("decor_layout").HasMaxLength(600).IsRequired();
        builder.Property(x => x.WeightUpdatedOn).HasColumnName("weight_updated_on");
        builder.Property(x => x.LastFedOn).HasColumnName("last_fed_on");
        builder.Property(x => x.LastCheckInDate).HasColumnName("last_check_in_date");
        builder.Property(x => x.CheckInStreak).HasColumnName("check_in_streak");
        builder.Property(x => x.RankScore).HasColumnName("rank_score");
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(x => x.StudentId).IsUnique().HasDatabaseName("uq_student_dolphins_student_id");
        builder.HasIndex(x => new { x.RankScore, x.CoinsEarnedTotal, x.Id })
            .IsDescending(true, true, false)
            .HasDatabaseName("idx_student_dolphins_rank");

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.CoinEntries)
            .WithOne(x => x.Dolphin)
            .HasForeignKey(x => x.DolphinId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.Inventory)
            .WithOne(x => x.Dolphin)
            .HasForeignKey(x => x.DolphinId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DolphinCoinEntryConfiguration : IEntityTypeConfiguration<DolphinCoinEntry>
{
    public void Configure(EntityTypeBuilder<DolphinCoinEntry> builder)
    {
        builder.ToTable("dolphin_coin_entries");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.DolphinId).HasColumnName("dolphin_id");
        builder.Property(x => x.SourceKey).HasColumnName("source_key").HasMaxLength(120).IsRequired();
        builder.Property(x => x.SourceType).HasColumnName("source_type").HasMaxLength(40).IsRequired();
        builder.Property(x => x.Amount).HasColumnName("amount");
        builder.Property(x => x.Detail).HasColumnName("detail").HasMaxLength(200);
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(x => new { x.DolphinId, x.SourceKey })
            .IsUnique()
            .HasDatabaseName("uq_dolphin_coin_entries_dolphin_source");
        builder.HasIndex(x => new { x.DolphinId, x.CreatedAt })
            .HasDatabaseName("idx_dolphin_coin_entries_dolphin_created");
    }
}

public sealed class DolphinInventoryItemConfiguration : IEntityTypeConfiguration<DolphinInventoryItem>
{
    public void Configure(EntityTypeBuilder<DolphinInventoryItem> builder)
    {
        builder.ToTable("dolphin_inventory_items", t => t.HasCheckConstraint("ck_dolphin_inventory_quantity", "quantity >= 0"));

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.DolphinId).HasColumnName("dolphin_id");
        builder.Property(x => x.ItemKey).HasColumnName("item_key").HasMaxLength(60).IsRequired();
        builder.Property(x => x.Quantity).HasColumnName("quantity").HasDefaultValue(1);
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(x => new { x.DolphinId, x.ItemKey })
            .IsUnique()
            .HasDatabaseName("uq_dolphin_inventory_items_dolphin_item");
    }
}
