using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDolphinPondEvolution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "student_dolphins",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    name = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    species = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    weight_grams = table.Column<int>(type: "integer", nullable: false),
                    growth_level = table.Column<int>(type: "integer", nullable: true),
                    upgrade_attempts = table.Column<int>(type: "integer", nullable: false),
                    coin_balance = table.Column<int>(type: "integer", nullable: false),
                    coins_earned_total = table.Column<int>(type: "integer", nullable: false),
                    equipped_hat = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    equipped_glasses = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    equipped_neck = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    equipped_back = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    equipped_skin = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    equipped_background = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    equipped_effect = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    decor_layout = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    weight_updated_on = table.Column<DateOnly>(type: "date", nullable: false),
                    last_fed_on = table.Column<DateOnly>(type: "date", nullable: true),
                    last_check_in_date = table.Column<DateOnly>(type: "date", nullable: true),
                    check_in_streak = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_dolphins", x => x.id);
                    table.CheckConstraint("ck_student_dolphins_coin_balance", "coin_balance >= 0");
                    table.CheckConstraint("ck_student_dolphins_coins_earned", "coins_earned_total >= 0");
                    table.CheckConstraint("ck_student_dolphins_growth_level", "growth_level IS NULL OR growth_level BETWEEN 1 AND 5");
                    table.CheckConstraint("ck_student_dolphins_upgrade_attempts", "upgrade_attempts >= 0");
                    table.CheckConstraint("ck_student_dolphins_weight", "weight_grams > 0");
                    table.ForeignKey(
                        name: "FK_student_dolphins_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "dolphin_coin_entries",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    dolphin_id = table.Column<long>(type: "bigint", nullable: false),
                    source_key = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    source_type = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    amount = table.Column<int>(type: "integer", nullable: false),
                    detail = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_dolphin_coin_entries", x => x.id);
                    table.ForeignKey(
                        name: "FK_dolphin_coin_entries_student_dolphins_dolphin_id",
                        column: x => x.dolphin_id,
                        principalTable: "student_dolphins",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "dolphin_inventory_items",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    dolphin_id = table.Column<long>(type: "bigint", nullable: false),
                    item_key = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false, defaultValue: 1),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_dolphin_inventory_items", x => x.id);
                    table.CheckConstraint("ck_dolphin_inventory_quantity", "quantity >= 0");
                    table.ForeignKey(
                        name: "FK_dolphin_inventory_items_student_dolphins_dolphin_id",
                        column: x => x.dolphin_id,
                        principalTable: "student_dolphins",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "idx_dolphin_coin_entries_dolphin_created",
                table: "dolphin_coin_entries",
                columns: new[] { "dolphin_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "uq_dolphin_coin_entries_dolphin_source",
                table: "dolphin_coin_entries",
                columns: new[] { "dolphin_id", "source_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "uq_dolphin_inventory_items_dolphin_item",
                table: "dolphin_inventory_items",
                columns: new[] { "dolphin_id", "item_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "idx_student_dolphins_leaderboard",
                table: "student_dolphins",
                columns: new[] { "weight_grams", "coins_earned_total" });

            migrationBuilder.CreateIndex(
                name: "uq_student_dolphins_student_id",
                table: "student_dolphins",
                column: "student_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "dolphin_coin_entries");

            migrationBuilder.DropTable(
                name: "dolphin_inventory_items");

            migrationBuilder.DropTable(
                name: "student_dolphins");
        }
    }
}
