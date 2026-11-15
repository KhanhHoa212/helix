using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAudioMaterialType : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_materials_file_type",
                table: "materials");

            migrationBuilder.AddCheckConstraint(
                name: "ck_materials_file_type",
                table: "materials",
                sql: "file_type IN ('pdf', 'docx', 'video', 'link', 'audio')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_materials_file_type",
                table: "materials");

            migrationBuilder.AddCheckConstraint(
                name: "ck_materials_file_type",
                table: "materials",
                sql: "file_type IN ('pdf', 'docx', 'video', 'link')");
        }
    }
}
