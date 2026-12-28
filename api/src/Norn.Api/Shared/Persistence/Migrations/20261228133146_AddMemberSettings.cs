using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Norn.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMemberSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "show_hero",
                table: "members",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "show_progress_bar",
                table: "members",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "show_quest_complete",
                table: "members",
                type: "boolean",
                nullable: false,
                defaultValue: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "show_hero",
                table: "members");

            migrationBuilder.DropColumn(
                name: "show_progress_bar",
                table: "members");

            migrationBuilder.DropColumn(
                name: "show_quest_complete",
                table: "members");
        }
    }
}
