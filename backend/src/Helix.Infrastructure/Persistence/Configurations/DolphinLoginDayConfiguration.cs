using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class DolphinLoginDayConfiguration : IEntityTypeConfiguration<DolphinLoginDay>
{
    public void Configure(EntityTypeBuilder<DolphinLoginDay> builder)
    {
        builder.ToTable("dolphin_login_days", table =>
        {
            table.HasCheckConstraint("ck_dolphin_login_days_streak", "streak > 0");
            table.HasCheckConstraint("ck_dolphin_login_days_coins", "coins > 0");
        });
        builder.HasKey(x => new { x.StudentId, x.Date });
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.Date).HasColumnName("date");
        builder.Property(x => x.Streak).HasColumnName("streak");
        builder.Property(x => x.Coins).HasColumnName("coins");
        builder.Property(x => x.Paid).HasColumnName("paid");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
    }
}
