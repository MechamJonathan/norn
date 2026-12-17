using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Norn.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestVersion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "quests",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "xmin",
                table: "quests");
        }
    }
}
