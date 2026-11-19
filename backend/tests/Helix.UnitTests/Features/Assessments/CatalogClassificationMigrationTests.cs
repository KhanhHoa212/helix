using Helix.Infrastructure.Persistence.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Helix.UnitTests.Features.Assessments;

// The SQL functions below run inside database triggers, so the rules they enforce are pinned here without a database.
public class CatalogClassificationMigrationTests
{
    private static string Script() =>
        string.Concat(new RelaxCatalogClassification().UpOperations.OfType<SqlOperation>().Select(o => o.Sql));

    private static string Function(string name)
    {
        var sql = Script();
        var start = sql.IndexOf($"FUNCTION {name}", StringComparison.Ordinal);
        Assert.True(start >= 0, $"{name} is missing from the migration.");
        var next = sql.IndexOf("CREATE OR REPLACE FUNCTION", start + 1, StringComparison.Ordinal);
        return next < 0 ? sql[start..] : sql[start..next];
    }

    [Fact]
    public void Eligibility_IgnoresWhetherAnObjectiveLabelIsActive()
    {
        // guard_learning_delivery_block calls this when a block is created. Legacy deactivated objectives
        // must not make approved content undeliverable.
        Assert.DoesNotContain("is_active", Function("catalog_set_is_eligible"));
    }

    [Fact]
    public void Eligibility_StillRejectsAnObjectiveFromAnotherSkill()
    {
        Assert.Contains("o.skill_area_id<>q.skill_area_id", Function("catalog_set_is_eligible"));
    }

    [Fact]
    public void Validation_NoLongerRequiresAnObjectiveOrATopic()
    {
        var validation = Function("catalog_validate_question");

        Assert.Contains("question_objectives WHERE question_version_id=v.id AND is_primary) > 1", validation);
        Assert.DoesNotContain("question_topics", validation);
        Assert.DoesNotContain("is_primary)<>1", validation);
    }

    [Fact]
    public void Validation_RejectsAnInactiveOrForeignPrimaryObjectiveWhenOneIsChosen()
    {
        var validation = Function("catalog_validate_question");

        Assert.Contains("o.skill_area_id<>v.skill_area_id OR NOT o.is_active", validation);
    }
}
