using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportPersistenceConfigurationTests
{
    [Fact]
    public void BatchModel_ReviewVersionAndSubmitRequestKey_ProtectConcurrentReviewsAndRetries()
    {
        using var context = Context();
        var batch = context.Model.FindEntityType(typeof(ImportBatch))!;

        Assert.True(batch.FindProperty(nameof(ImportBatch.UpdatedAt))!.IsConcurrencyToken);
        Assert.Contains(batch.GetIndexes(), index => index.IsUnique &&
            index.Properties.Select(property => property.Name)
                .SequenceEqual([nameof(ImportBatch.SubmittedById), nameof(ImportBatch.ClientRequestId)]));
    }

    [Fact]
    public void RowModel_PendingEmailReservation_IsGloballyUniqueOnlyWhilePresent()
    {
        using var context = Context();
        var row = context.Model.FindEntityType(typeof(ImportBatchRow))!;
        var reservation = Assert.Single(row.GetIndexes(), index =>
            index.Properties.Select(property => property.Name).SequenceEqual([nameof(ImportBatchRow.PendingEmail)]));

        Assert.True(reservation.IsUnique);
        Assert.Equal("pending_email IS NOT NULL", reservation.GetFilter());
        Assert.True(row.FindProperty(nameof(ImportBatchRow.PendingEmail))!.IsNullable);
        Assert.Equal(150, row.FindProperty(nameof(ImportBatchRow.Email))!.GetMaxLength());
        Assert.Equal(150, row.FindProperty(nameof(ImportBatchRow.FullName))!.GetMaxLength());
    }

    [Fact]
    public void ImportModel_ForeignKeys_PreserveBatchHistoryWhenRelatedAccountsAreDeleted()
    {
        using var context = Context();
        var batch = context.Model.FindEntityType(typeof(ImportBatch))!;
        var row = context.Model.FindEntityType(typeof(ImportBatchRow))!;

        var nonEnrollmentKeys = batch.GetForeignKeys()
            .Concat(row.GetForeignKeys().Where(k => !k.Properties.Any(p => p.Name == nameof(ImportBatchRow.EnrollmentId))));
        Assert.All(nonEnrollmentKeys, foreignKey =>
            Assert.Equal(DeleteBehavior.Restrict, foreignKey.DeleteBehavior));

        var enrollmentKey = Assert.Single(row.GetForeignKeys(), k => k.Properties.Any(p => p.Name == nameof(ImportBatchRow.EnrollmentId)));
        Assert.Equal(DeleteBehavior.SetNull, enrollmentKey.DeleteBehavior);

        Assert.Contains(row.GetForeignKeys(), key =>
            key.Properties.Any(property => property.Name == nameof(ImportBatchRow.CreatedUserId)) &&
            key.PrincipalEntityType.ClrType == typeof(User));
    }

    private static ApplicationDbContext Context() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused")
        .Options);
}
