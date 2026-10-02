using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssignmentFileDeletionConfiguration : IEntityTypeConfiguration<AssignmentFileDeletion>
{
    public void Configure(EntityTypeBuilder<AssignmentFileDeletion> builder)
    {
        builder.ToTable("assignment_file_deletions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        builder.Property(x => x.StorageKey).HasColumnName("storage_key").IsRequired();
        builder.Property(x => x.RetryAt).HasColumnName("retry_at");
        builder.HasIndex(x => x.RetryAt);
    }
}
