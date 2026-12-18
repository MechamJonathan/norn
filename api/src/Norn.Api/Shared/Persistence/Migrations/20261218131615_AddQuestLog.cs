using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Norn.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestLog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "quest_log",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    quest_id = table.Column<Guid>(type: "uuid", nullable: false),
                    member_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    data = table.Column<string>(type: "jsonb", nullable: true),
                    body = table.Column<string>(type: "text", nullable: true),
                    at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    edited_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_quest_log", x => x.id);
                    table.CheckConstraint("ck_quest_log_body", "body IS NULL OR char_length(body) BETWEEN 1 AND 2000");
                    table.CheckConstraint("ck_quest_log_kind", "kind IN ('Created', 'Moved', 'Edited', 'Task', 'Archived', 'Restored', 'Note')");
                    table.CheckConstraint("ck_quest_log_note", "(kind = 'Note') = (body IS NOT NULL) AND (kind = 'Note') = (data IS NULL)");
                    table.ForeignKey(
                        name: "fk_quest_log_quests_quest_id_member_id",
                        columns: x => new { x.quest_id, x.member_id },
                        principalTable: "quests",
                        principalColumns: new[] { "id", "member_id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_quest_log_quest_id_id",
                table: "quest_log",
                columns: new[] { "quest_id", "id" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "ix_quest_log_quest_id_member_id",
                table: "quest_log",
                columns: new[] { "quest_id", "member_id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "quest_log");
        }
    }
}
