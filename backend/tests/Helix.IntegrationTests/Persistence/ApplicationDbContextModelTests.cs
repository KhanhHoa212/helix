using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Helix.IntegrationTests.Persistence;

public class ApplicationDbContextModelTests
{
    [Fact]
    public void Model_configures_database_invariants()
    {
        using var context = CreateContext();

        var model = context.GetService<IDesignTimeModel>().Model;
        var user = model.FindEntityType(typeof(User));
        var grade = model.FindEntityType(typeof(Grade));

        Assert.NotNull(user);
        Assert.NotNull(grade);
        Assert.Contains(user.GetCheckConstraints(), constraint => constraint.Name == "ck_users_role");
        Assert.Contains(grade.GetIndexes(), index =>
            index.GetDatabaseName() == "uq_grades_one_current" &&
            index.IsUnique);
    }

    [Fact]
    public void Migration_script_creates_updated_at_triggers()
    {
        using var context = CreateContext();

        var migrator = context.Database.GetService<IMigrator>();
        var script = migrator.GenerateScript();

        Assert.Contains("CREATE OR REPLACE FUNCTION public.set_updated_at()", script);
        Assert.Contains("CREATE TRIGGER trg_attendance_records_updated_at", script);
        Assert.Contains("CREATE UNIQUE INDEX uq_grades_one_current ON grades (submission_id) WHERE \"is_current\" = TRUE", script);
    }

    private static ApplicationDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=helix_model_tests;Username=postgres;Password=unused")
            .Options;

        return new ApplicationDbContext(options);
    }
}
