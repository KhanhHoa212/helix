using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Sessions;

public class SessionPersistenceConfigurationTests
{
    [Fact]
    public void SessionModel_UpdatedAt_IsConfiguredAsConcurrencyToken()
    {
        // Arrange
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused")
            .Options;
        using var context = new ApplicationDbContext(options);

        // Act
        var updatedAt = context.Model
            .FindEntityType(typeof(Session))!
            .FindProperty(nameof(Session.UpdatedAt));

        // Assert
        Assert.NotNull(updatedAt);
        Assert.True(updatedAt.IsConcurrencyToken);
    }
}
