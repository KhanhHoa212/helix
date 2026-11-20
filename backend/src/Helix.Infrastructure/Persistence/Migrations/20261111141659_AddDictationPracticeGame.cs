using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDictationPracticeGame : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "practice_decks",
                columns: table => new
                {
                    deck_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    slug = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    description = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    category = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    cefr_level = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    topic_tag = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    estimated_minutes = table.Column<int>(type: "integer", nullable: false, defaultValue: 3),
                    sort_order = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    source = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    owner_student_id = table.Column<long>(type: "bigint", nullable: true),
                    is_published = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_practice_decks", x => x.deck_id);
                    table.CheckConstraint("ck_practice_decks_cefr", "cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')");
                    table.CheckConstraint("ck_practice_decks_source", "source IN ('System', 'AiGenerated')");
                    table.ForeignKey(
                        name: "FK_practice_decks_users_owner_student_id",
                        column: x => x.owner_student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "dictation_game_attempts",
                columns: table => new
                {
                    attempt_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    deck_id = table.Column<long>(type: "bigint", nullable: false),
                    game_mode = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    play_style = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    blank_strategy = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    total_items = table.Column<int>(type: "integer", nullable: false),
                    correct_items = table.Column<int>(type: "integer", nullable: false),
                    accuracy_percent = table.Column<int>(type: "integer", nullable: false),
                    score_xp = table.Column<int>(type: "integer", nullable: false),
                    max_combo = table.Column<int>(type: "integer", nullable: false),
                    stars_earned = table.Column<int>(type: "integer", nullable: false),
                    rank_grade = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: false),
                    duration_seconds = table.Column<int>(type: "integer", nullable: false),
                    hints_used_count = table.Column<int>(type: "integer", nullable: false),
                    hearts_remaining = table.Column<int>(type: "integer", nullable: false),
                    is_completed = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    item_results_json = table.Column<string>(type: "jsonb", nullable: true),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_dictation_game_attempts", x => x.attempt_id);
                    table.CheckConstraint("ck_dictation_attempts_blank", "blank_strategy IN ('QuickFill', 'FullSentence')");
                    table.CheckConstraint("ck_dictation_attempts_metrics", "stars_earned BETWEEN 0 AND 3 AND accuracy_percent BETWEEN 0 AND 100 AND score_xp >= 0");
                    table.CheckConstraint("ck_dictation_attempts_mode", "game_mode IN ('ListenAndType', 'MeaningRecall')");
                    table.CheckConstraint("ck_dictation_attempts_style", "play_style IN ('Challenge', 'Chill')");
                    table.ForeignKey(
                        name: "FK_dictation_game_attempts_practice_decks_deck_id",
                        column: x => x.deck_id,
                        principalTable: "practice_decks",
                        principalColumn: "deck_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_dictation_game_attempts_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "practice_items",
                columns: table => new
                {
                    item_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    deck_id = table.Column<long>(type: "bigint", nullable: false),
                    order_index = table.Column<int>(type: "integer", nullable: false),
                    english_text = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    vietnamese_meaning = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: false),
                    ipa_transcription = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: true),
                    grammar_note = table.Column<string>(type: "character varying(600)", maxLength: 600, nullable: true),
                    hints_json = table.Column<string>(type: "jsonb", nullable: true),
                    focus_words_json = table.Column<string>(type: "jsonb", nullable: true),
                    default_voice_name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    difficulty_rank = table.Column<int>(type: "integer", nullable: false, defaultValue: 1),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_practice_items", x => x.item_id);
                    table.CheckConstraint("ck_practice_items_order", "order_index > 0 AND difficulty_rank BETWEEN 1 AND 3");
                    table.ForeignKey(
                        name: "FK_practice_items_practice_decks_deck_id",
                        column: x => x.deck_id,
                        principalTable: "practice_decks",
                        principalColumn: "deck_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "idx_dictation_attempts_student_completed",
                table: "dictation_game_attempts",
                columns: new[] { "student_id", "completed_at" });

            migrationBuilder.CreateIndex(
                name: "idx_dictation_attempts_student_deck_mode",
                table: "dictation_game_attempts",
                columns: new[] { "student_id", "deck_id", "game_mode" });

            migrationBuilder.CreateIndex(
                name: "IX_dictation_game_attempts_deck_id",
                table: "dictation_game_attempts",
                column: "deck_id");

            migrationBuilder.CreateIndex(
                name: "idx_practice_decks_discovery",
                table: "practice_decks",
                columns: new[] { "source", "owner_student_id", "cefr_level", "is_published" });

            migrationBuilder.CreateIndex(
                name: "idx_practice_decks_slug",
                table: "practice_decks",
                column: "slug",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_practice_decks_owner_student_id",
                table: "practice_decks",
                column: "owner_student_id");

            migrationBuilder.CreateIndex(
                name: "idx_practice_items_deck_order",
                table: "practice_items",
                columns: new[] { "deck_id", "order_index" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "dictation_game_attempts");

            migrationBuilder.DropTable(
                name: "practice_items");

            migrationBuilder.DropTable(
                name: "practice_decks");
        }
    }
}
