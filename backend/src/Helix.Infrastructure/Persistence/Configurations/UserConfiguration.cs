using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("users", table =>
        {
            table.HasCheckConstraint("ck_users_role", "role IN ('admin', 'coordinator', 'mentor', 'student', 'hope_school_representative')");
            table.HasCheckConstraint("ck_users_status", "status IN ('active', 'inactive', 'pending')");
            table.HasCheckConstraint("ck_users_ui_theme", "ui_theme IS NULL OR ui_theme IN ('light', 'paper', 'dusk', 'lagoon')");
            table.HasCheckConstraint("ck_users_nav_layout", "nav_layout IS NULL OR nav_layout IN ('header', 'sidebar')");
        });

        builder.HasKey(u => u.Id);
        builder.Property(u => u.Id)
            .HasColumnName("user_id")
            .UseIdentityAlwaysColumn();

        builder.Property(u => u.FullName)
            .HasColumnName("full_name")
            .IsRequired()
            .HasMaxLength(150);

        builder.Property(u => u.Email)
            .HasColumnName("email")
            .IsRequired()
            .HasMaxLength(150);

        builder.Property(u => u.PasswordHash)
            .HasColumnName("password_hash")
            .HasMaxLength(255);

        builder.Property(u => u.GoogleId)
            .HasColumnName("google_id")
            .HasMaxLength(255);

        builder.Property(u => u.Phone)
            .HasColumnName("phone")
            .HasMaxLength(20);

        builder.Property(u => u.Role)
            .HasColumnName("role")
            .IsRequired()
            .HasMaxLength(50)
            .HasConversion(
                v => ConvertEnumToSnakeCase(v),
                v => ConvertSnakeCaseToEnum<UserRole>(v));

        builder.Property(u => u.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(UserStatus.Active)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => ConvertSnakeCaseToEnum<UserStatus>(v));

        builder.Property(u => u.AvatarUrl)
            .HasColumnName("avatar_url")
            .HasMaxLength(500);

        builder.Property(u => u.UiTheme)
            .HasColumnName("ui_theme")
            .HasMaxLength(24);

        builder.Property(u => u.NavLayout)
            .HasColumnName("nav_layout")
            .HasMaxLength(16);

        builder.Property(u => u.ActivationToken)
            .HasColumnName("activation_token")
            .HasMaxLength(128);

        builder.Property(u => u.ActivationTokenExpiresAt)
            .HasColumnName("activation_token_expires_at");

        builder.Property(u => u.FailedLoginAttempts)
            .HasColumnName("failed_login_attempts")
            .IsRequired()
            .HasDefaultValue(0);

        builder.Property(u => u.LockoutEnd)
            .HasColumnName("lockout_end");

        builder.Property(u => u.PasswordResetToken)
            .HasColumnName("password_reset_token")
            .HasMaxLength(128);

        builder.Property(u => u.PasswordResetTokenExpiresAt)
            .HasColumnName("password_reset_token_expires_at");

        builder.Property(u => u.SecurityVersion)
            .HasColumnName("security_version")
            .IsRequired()
            .HasDefaultValue(0);

        builder.Property(u => u.CreatedAt)
            .HasColumnName("created_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.Property(u => u.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP");

        // Indexes
        builder.HasIndex(u => u.Email).IsUnique().HasDatabaseName("uq_users_email");
        // NOTE: login/import/forgot lookups compare lower(email), which bypasses the
        // btree above. The functional index idx_users_email_lower is created via raw
        // SQL in migration AddUsersEmailLowerIndex (expression indexes cannot be
        // expressed in the EF model, so it intentionally stays out of the snapshot).
        builder.HasIndex(u => u.GoogleId).IsUnique().HasDatabaseName("uq_users_google_id");
        builder.HasIndex(u => new { u.Role, u.Status }).HasDatabaseName("idx_users_role_status");
        builder.HasIndex(u => u.FullName).HasDatabaseName("idx_users_name");
        builder.HasIndex(u => u.ActivationToken)
            .IsUnique()
            .HasDatabaseName("uq_users_activation_token")
            .HasFilter("activation_token IS NOT NULL");
        builder.HasIndex(u => u.PasswordResetToken)
            .IsUnique()
            .HasDatabaseName("uq_users_password_reset_token")
            .HasFilter("password_reset_token IS NOT NULL");
    }

    private static string ConvertEnumToSnakeCase<TEnum>(TEnum value) where TEnum : struct, Enum
    {
        var name = value.ToString()!;
        return string.Concat(name.Select((c, i) =>
            i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    }

    private static TEnum ConvertSnakeCaseToEnum<TEnum>(string value) where TEnum : struct, Enum
    {
        var pascalCase = string.Concat(value.Split('_').Select(s =>
            char.ToUpperInvariant(s[0]) + s[1..]));
        return Enum.Parse<TEnum>(pascalCase, ignoreCase: true);
    }
}
