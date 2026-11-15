using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Helix.Infrastructure.Persistence;

/// <summary>Scaffolding never boots the API, reads .env, seeds, or migrates the team database.</summary>
public sealed class ApplicationDbContextDesignFactory : IDesignTimeDbContextFactory<ApplicationDbContext>
{
    public ApplicationDbContext CreateDbContext(string[] args) => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseNpgsql(Environment.GetEnvironmentVariable("HELIX_DESIGN_CONNECTION") ??
            "Host=127.0.0.1;Database=helix_design_only;Username=unused;Password=unused")
        .Options);
}
