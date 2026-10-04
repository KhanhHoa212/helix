using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMaterialLibraryFolders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "content_hash",
                table: "materials",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "folder_id",
                table: "materials",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "library_owner_id",
                table: "materials",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "normalized_name",
                table: "materials",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "class_materials",
                columns: table => new
                {
                    class_id = table.Column<long>(type: "bigint", nullable: false),
                    material_id = table.Column<long>(type: "bigint", nullable: false),
                    attached_by = table.Column<long>(type: "bigint", nullable: false),
                    attached_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_class_materials", x => new { x.class_id, x.material_id });
                    table.ForeignKey(
                        name: "FK_class_materials_classes_class_id",
                        column: x => x.class_id,
                        principalTable: "classes",
                        principalColumn: "class_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_class_materials_materials_material_id",
                        column: x => x.material_id,
                        principalTable: "materials",
                        principalColumn: "material_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_class_materials_users_attached_by",
                        column: x => x.attached_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "material_folders",
                columns: table => new
                {
                    folder_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    normalized_name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    library_owner_id = table.Column<long>(type: "bigint", nullable: false),
                    parent_id = table.Column<long>(type: "bigint", nullable: true),
                    created_by = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_material_folders", x => x.folder_id);
                    table.CheckConstraint("ck_material_folders_owner", "library_owner_id >= 0");
                    table.ForeignKey(
                        name: "FK_material_folders_material_folders_parent_id",
                        column: x => x.parent_id,
                        principalTable: "material_folders",
                        principalColumn: "folder_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_material_folders_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_materials_folder_id",
                table: "materials",
                column: "folder_id");

            migrationBuilder.CreateIndex(
                name: "uq_materials_library_hash",
                table: "materials",
                columns: new[] { "library_owner_id", "content_hash" },
                unique: true,
                filter: "content_hash IS NOT NULL AND library_owner_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "uq_materials_library_name",
                table: "materials",
                columns: new[] { "library_owner_id", "folder_id", "normalized_name" },
                unique: true,
                filter: "library_owner_id IS NOT NULL")
                .Annotation("Npgsql:NullsDistinct", false);

            migrationBuilder.CreateIndex(
                name: "IX_class_materials_attached_by",
                table: "class_materials",
                column: "attached_by");

            migrationBuilder.CreateIndex(
                name: "IX_class_materials_material_id",
                table: "class_materials",
                column: "material_id");

            migrationBuilder.CreateIndex(
                name: "IX_material_folders_created_by",
                table: "material_folders",
                column: "created_by");

            migrationBuilder.CreateIndex(
                name: "IX_material_folders_parent_id",
                table: "material_folders",
                column: "parent_id");

            migrationBuilder.CreateIndex(
                name: "uq_material_folders_name",
                table: "material_folders",
                columns: new[] { "library_owner_id", "parent_id", "normalized_name" },
                unique: true)
                .Annotation("Npgsql:NullsDistinct", false);

            migrationBuilder.AddForeignKey(
                name: "FK_materials_material_folders_folder_id",
                table: "materials",
                column: "folder_id",
                principalTable: "material_folders",
                principalColumn: "folder_id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_materials_material_folders_folder_id",
                table: "materials");

            migrationBuilder.DropTable(
                name: "class_materials");

            migrationBuilder.DropTable(
                name: "material_folders");

            migrationBuilder.DropIndex(
                name: "IX_materials_folder_id",
                table: "materials");

            migrationBuilder.DropIndex(
                name: "uq_materials_library_hash",
                table: "materials");

            migrationBuilder.DropIndex(
                name: "uq_materials_library_name",
                table: "materials");

            migrationBuilder.DropColumn(
                name: "content_hash",
                table: "materials");

            migrationBuilder.DropColumn(
                name: "folder_id",
                table: "materials");

            migrationBuilder.DropColumn(
                name: "library_owner_id",
                table: "materials");

            migrationBuilder.DropColumn(
                name: "normalized_name",
                table: "materials");
        }
    }
}
