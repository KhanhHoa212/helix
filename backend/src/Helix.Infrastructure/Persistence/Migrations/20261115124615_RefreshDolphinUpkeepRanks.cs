using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RefreshDolphinUpkeepRanks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Only the derived sort key changes. Wallets, inventory, weight and dates stay intact.
            migrationBuilder.Sql("""
                UPDATE student_dolphins
                SET rank_score = CASE
                    WHEN weight_grams::bigint + stored_nutrition_grams <= 5000 THEN 0
                    ELSE LN((weight_grams::bigint + stored_nutrition_grams - 5000)::double precision)
                         + LN(CASE WHEN last_fed_on = weight_updated_on THEN 1::double precision ELSE 0.99::double precision END)
                         + (weight_updated_on - DATE '0001-01-01' + 1) * -LN(0.98::double precision)
                    END;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE student_dolphins
                SET rank_score = CASE
                    WHEN weight_grams::bigint + stored_nutrition_grams <= 5000 THEN 0
                    ELSE LN((weight_grams::bigint + stored_nutrition_grams - 5000)::double precision)
                         + (weight_updated_on - DATE '0001-01-01') * -LN(0.97::double precision)
                    END;
                """);
        }
    }
}
