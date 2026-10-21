using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddExpiredToRefreshTokenRevokedReason : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_refresh_tokens_revoked_reason",
                table: "refresh_tokens");

            migrationBuilder.AddCheckConstraint(
                name: "ck_refresh_tokens_revoked_reason",
                table: "refresh_tokens",
                sql: "revoked_reason IS NULL OR revoked_reason IN ('logout', 'rotated', 'compromised', 'expired')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_refresh_tokens_revoked_reason",
                table: "refresh_tokens");

            migrationBuilder.AddCheckConstraint(
                name: "ck_refresh_tokens_revoked_reason",
                table: "refresh_tokens",
                sql: "revoked_reason IS NULL OR revoked_reason IN ('logout', 'rotated', 'compromised')");
        }
    }
}
