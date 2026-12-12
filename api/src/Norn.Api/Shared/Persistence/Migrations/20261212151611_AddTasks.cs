using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Norn.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddTasks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "ak_quests_id_member_id",
                table: "quests",
                columns: new[] { "id", "member_id" });

            migrationBuilder.CreateTable(
                name: "tasks",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    quest_id = table.Column<Guid>(type: "uuid", nullable: false),
                    member_id = table.Column<Guid>(type: "uuid", nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    is_done = table.Column<bool>(type: "boolean", nullable: false),
                    rank = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, collation: "C"),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_tasks", x => x.id);
                    table.CheckConstraint("ck_tasks_title", "char_length(title) BETWEEN 1 AND 200");
                    table.ForeignKey(
                        name: "fk_tasks_quests_quest_id_member_id",
                        columns: x => new { x.quest_id, x.member_id },
                        principalTable: "quests",
                        principalColumns: new[] { "id", "member_id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_tasks_quest_id_member_id",
                table: "tasks",
                columns: new[] { "quest_id", "member_id" });

            migrationBuilder.CreateIndex(
                name: "ix_tasks_quest_id_rank",
                table: "tasks",
                columns: new[] { "quest_id", "rank" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "tasks");

            migrationBuilder.DropUniqueConstraint(
                name: "ak_quests_id_member_id",
                table: "quests");
        }
    }
}
