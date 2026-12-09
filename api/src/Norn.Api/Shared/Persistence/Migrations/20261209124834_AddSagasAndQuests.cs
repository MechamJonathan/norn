using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Norn.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSagasAndQuests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "sagas",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    member_id = table.Column<Guid>(type: "uuid", nullable: false),
                    key = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: false),
                    name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    color = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    next_quest_number = table.Column<int>(type: "integer", nullable: false),
                    archived_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_sagas", x => x.id);
                    table.UniqueConstraint("ak_sagas_id_member_id", x => new { x.id, x.member_id });
                    table.CheckConstraint("ck_sagas_key", "key ~ '^[A-Z]{2,5}$'");
                    table.CheckConstraint("ck_sagas_name", "char_length(name) BETWEEN 1 AND 80");
                    table.ForeignKey(
                        name: "fk_sagas_members_member_id",
                        column: x => x.member_id,
                        principalTable: "members",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "quests",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    saga_id = table.Column<Guid>(type: "uuid", nullable: false),
                    member_id = table.Column<Guid>(type: "uuid", nullable: false),
                    number = table.Column<int>(type: "integer", nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    description = table.Column<string>(type: "text", nullable: true),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    rank = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, collation: "C"),
                    priority = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    due_date = table.Column<DateOnly>(type: "date", nullable: true),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    archived_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_quests", x => x.id);
                    table.CheckConstraint("ck_quests_completed", "(status = 'Urd') = (completed_at IS NOT NULL)");
                    table.CheckConstraint("ck_quests_description", "description IS NULL OR char_length(description) <= 10000");
                    table.CheckConstraint("ck_quests_title", "char_length(title) BETWEEN 1 AND 200");
                    table.ForeignKey(
                        name: "fk_quests_sagas_saga_id_member_id",
                        columns: x => new { x.saga_id, x.member_id },
                        principalTable: "sagas",
                        principalColumns: new[] { "id", "member_id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_quests_member_id_due_date",
                table: "quests",
                columns: new[] { "member_id", "due_date" },
                filter: "archived_at IS NULL AND status <> 'Urd'");

            migrationBuilder.CreateIndex(
                name: "ix_quests_saga_id_member_id",
                table: "quests",
                columns: new[] { "saga_id", "member_id" });

            migrationBuilder.CreateIndex(
                name: "ix_quests_saga_id_number",
                table: "quests",
                columns: new[] { "saga_id", "number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_quests_saga_id_status_rank",
                table: "quests",
                columns: new[] { "saga_id", "status", "rank" },
                unique: true,
                filter: "archived_at IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_sagas_member_id_key",
                table: "sagas",
                columns: new[] { "member_id", "key" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "quests");

            migrationBuilder.DropTable(
                name: "sagas");
        }
    }
}
