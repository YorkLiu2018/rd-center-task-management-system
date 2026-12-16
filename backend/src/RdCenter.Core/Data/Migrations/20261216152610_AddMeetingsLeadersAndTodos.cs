using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RdCenter.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMeetingsLeadersAndTodos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "direct_leader_id",
                table: "users",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "indirect_leader_id",
                table: "users",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "meeting_minutes",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    title = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    meeting_type = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    department_id = table.Column<long>(type: "bigint", nullable: false),
                    section_id = table.Column<long>(type: "bigint", nullable: true),
                    project_id = table.Column<long>(type: "bigint", nullable: true),
                    meeting_date = table.Column<DateOnly>(type: "date", nullable: false),
                    location = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    attendees = table.Column<string>(type: "varchar(1000)", maxLength: 1000, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    content = table.Column<string>(type: "varchar(8000)", maxLength: 8000, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    decisions = table.Column<string>(type: "varchar(4000)", maxLength: 4000, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    created_by_id = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_meeting_minutes", x => x.id);
                    table.ForeignKey(
                        name: "FK_meeting_minutes_departments_department_id",
                        column: x => x.department_id,
                        principalTable: "departments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_meeting_minutes_projects_project_id",
                        column: x => x.project_id,
                        principalTable: "projects",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_meeting_minutes_sections_section_id",
                        column: x => x.section_id,
                        principalTable: "sections",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_meeting_minutes_users_created_by_id",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "meeting_todos",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    meeting_id = table.Column<long>(type: "bigint", nullable: false),
                    department_id = table.Column<long>(type: "bigint", nullable: false),
                    section_id = table.Column<long>(type: "bigint", nullable: true),
                    title = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    description = table.Column<string>(type: "varchar(2000)", maxLength: 2000, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    assignee_id = table.Column<long>(type: "bigint", nullable: false),
                    due_date = table.Column<DateOnly>(type: "date", nullable: true),
                    status = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    progress_note = table.Column<string>(type: "varchar(1000)", maxLength: 1000, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    closed_at = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_meeting_todos", x => x.id);
                    table.ForeignKey(
                        name: "FK_meeting_todos_departments_department_id",
                        column: x => x.department_id,
                        principalTable: "departments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_meeting_todos_meeting_minutes_meeting_id",
                        column: x => x.meeting_id,
                        principalTable: "meeting_minutes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_meeting_todos_sections_section_id",
                        column: x => x.section_id,
                        principalTable: "sections",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_meeting_todos_users_assignee_id",
                        column: x => x.assignee_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "meeting_todo_logs",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    meeting_todo_id = table.Column<long>(type: "bigint", nullable: false),
                    department_id = table.Column<long>(type: "bigint", nullable: false),
                    from_status = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    to_status = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    note = table.Column<string>(type: "varchar(1000)", maxLength: 1000, nullable: true)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    created_by_id = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_meeting_todo_logs", x => x.id);
                    table.ForeignKey(
                        name: "FK_meeting_todo_logs_meeting_todos_meeting_todo_id",
                        column: x => x.meeting_todo_id,
                        principalTable: "meeting_todos",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_meeting_todo_logs_users_created_by_id",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "ix_users_direct_leader_id",
                table: "users",
                column: "direct_leader_id");

            migrationBuilder.CreateIndex(
                name: "ix_users_indirect_leader_id",
                table: "users",
                column: "indirect_leader_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_minutes_created_by_id",
                table: "meeting_minutes",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_minutes_department_id",
                table: "meeting_minutes",
                column: "department_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_minutes_meeting_date_type",
                table: "meeting_minutes",
                columns: new[] { "meeting_date", "meeting_type" });

            migrationBuilder.CreateIndex(
                name: "ix_meeting_minutes_project_id",
                table: "meeting_minutes",
                column: "project_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_minutes_section_id",
                table: "meeting_minutes",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "IX_meeting_todo_logs_created_by_id",
                table: "meeting_todo_logs",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_todo_logs_department_id",
                table: "meeting_todo_logs",
                column: "department_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_todo_logs_todo_id_created_at",
                table: "meeting_todo_logs",
                columns: new[] { "meeting_todo_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_meeting_todos_assignee_id_status",
                table: "meeting_todos",
                columns: new[] { "assignee_id", "status" });

            migrationBuilder.CreateIndex(
                name: "ix_meeting_todos_department_id",
                table: "meeting_todos",
                column: "department_id");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_todos_due_date",
                table: "meeting_todos",
                column: "due_date");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_todos_meeting_id",
                table: "meeting_todos",
                column: "meeting_id");

            migrationBuilder.CreateIndex(
                name: "IX_meeting_todos_section_id",
                table: "meeting_todos",
                column: "section_id");

            migrationBuilder.AddForeignKey(
                name: "FK_users_users_direct_leader_id",
                table: "users",
                column: "direct_leader_id",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_users_users_indirect_leader_id",
                table: "users",
                column: "indirect_leader_id",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_users_users_direct_leader_id",
                table: "users");

            migrationBuilder.DropForeignKey(
                name: "FK_users_users_indirect_leader_id",
                table: "users");

            migrationBuilder.DropTable(
                name: "meeting_todo_logs");

            migrationBuilder.DropTable(
                name: "meeting_todos");

            migrationBuilder.DropTable(
                name: "meeting_minutes");

            migrationBuilder.DropIndex(
                name: "ix_users_direct_leader_id",
                table: "users");

            migrationBuilder.DropIndex(
                name: "ix_users_indirect_leader_id",
                table: "users");

            migrationBuilder.DropColumn(
                name: "direct_leader_id",
                table: "users");

            migrationBuilder.DropColumn(
                name: "indirect_leader_id",
                table: "users");
        }
    }
}
