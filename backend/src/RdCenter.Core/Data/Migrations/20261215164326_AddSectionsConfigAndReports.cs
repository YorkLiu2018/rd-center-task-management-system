using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RdCenter.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSectionsConfigAndReports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "section_id",
                table: "work_logs",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "section_id",
                table: "users",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "token_version",
                table: "users",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<long>(
                name: "section_id",
                table: "tasks",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "section_id",
                table: "task_status_history",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "active",
                table: "departments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "sort_order",
                table: "departments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<long>(
                name: "section_id",
                table: "board_snapshots",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "sections",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    department_id = table.Column<long>(type: "bigint", nullable: false),
                    name = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    sort_order = table.Column<int>(type: "int", nullable: false),
                    active = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sections", x => x.id);
                    table.ForeignKey(
                        name: "FK_sections_departments_department_id",
                        column: x => x.department_id,
                        principalTable: "departments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "system_settings",
                columns: table => new
                {
                    setting_key = table.Column<string>(type: "varchar(100)", maxLength: 100, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    value = table.Column<string>(type: "varchar(1000)", maxLength: 1000, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_system_settings", x => x.setting_key);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "ix_work_logs_section_id",
                table: "work_logs",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "ix_users_section_id",
                table: "users",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "ix_tasks_assignee_id_due_date",
                table: "tasks",
                columns: new[] { "assignee_id", "due_date" });

            migrationBuilder.CreateIndex(
                name: "ix_tasks_section_id",
                table: "tasks",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "ix_task_status_history_section_id",
                table: "task_status_history",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "ix_board_snapshots_section_id",
                table: "board_snapshots",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "ix_sections_department_id_active",
                table: "sections",
                columns: new[] { "department_id", "active" });

            migrationBuilder.CreateIndex(
                name: "ux_sections_department_id_name",
                table: "sections",
                columns: new[] { "department_id", "name" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_board_snapshots_sections_section_id",
                table: "board_snapshots",
                column: "section_id",
                principalTable: "sections",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_task_status_history_sections_section_id",
                table: "task_status_history",
                column: "section_id",
                principalTable: "sections",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_tasks_sections_section_id",
                table: "tasks",
                column: "section_id",
                principalTable: "sections",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_users_sections_section_id",
                table: "users",
                column: "section_id",
                principalTable: "sections",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_work_logs_sections_section_id",
                table: "work_logs",
                column: "section_id",
                principalTable: "sections",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            // 为已有部门补一个默认“综合科”，并把历史用户 / 任务 / 工时 / 历史 / 快照的 section_id 回填，保证升级后数据完整。
            migrationBuilder.Sql("""
                INSERT INTO sections (department_id, name, sort_order, active, created_at)
                SELECT d.id, CONCAT(d.name, '综合科'), 0, 1, UTC_TIMESTAMP(6)
                FROM departments d
                WHERE NOT EXISTS (SELECT 1 FROM sections s WHERE s.department_id = d.id)
                """);

            migrationBuilder.Sql("""
                UPDATE users u
                JOIN (SELECT department_id, MIN(id) AS section_id FROM sections GROUP BY department_id) x
                  ON x.department_id = u.department_id
                SET u.section_id = x.section_id
                WHERE u.section_id IS NULL
                """);

            migrationBuilder.Sql("""
                UPDATE tasks t JOIN users u ON u.id = t.assignee_id
                SET t.section_id = u.section_id
                WHERE t.section_id IS NULL
                """);

            migrationBuilder.Sql("""
                UPDATE work_logs w JOIN users u ON u.id = w.user_id
                SET w.section_id = u.section_id
                WHERE w.section_id IS NULL
                """);

            migrationBuilder.Sql("""
                UPDATE task_status_history h JOIN tasks t ON t.id = h.task_id
                SET h.section_id = t.section_id
                WHERE h.section_id IS NULL
                """);

            migrationBuilder.Sql("""
                UPDATE board_snapshots s JOIN users u ON u.id = s.user_id
                SET s.section_id = u.section_id
                WHERE s.section_id IS NULL
                """);

            migrationBuilder.Sql("""
                INSERT INTO system_settings (setting_key, value, updated_at)
                VALUES ('contact.developer_name', '刘昌元', UTC_TIMESTAMP(6)),
                       ('contact.email', 'liuchangyuan@btl-auto.com', UTC_TIMESTAMP(6))
                ON DUPLICATE KEY UPDATE value = VALUES(value)
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_board_snapshots_sections_section_id",
                table: "board_snapshots");

            migrationBuilder.DropForeignKey(
                name: "FK_task_status_history_sections_section_id",
                table: "task_status_history");

            migrationBuilder.DropForeignKey(
                name: "FK_tasks_sections_section_id",
                table: "tasks");

            migrationBuilder.DropForeignKey(
                name: "FK_users_sections_section_id",
                table: "users");

            migrationBuilder.DropForeignKey(
                name: "FK_work_logs_sections_section_id",
                table: "work_logs");

            migrationBuilder.DropTable(
                name: "sections");

            migrationBuilder.DropTable(
                name: "system_settings");

            migrationBuilder.DropIndex(
                name: "ix_work_logs_section_id",
                table: "work_logs");

            migrationBuilder.DropIndex(
                name: "ix_users_section_id",
                table: "users");

            migrationBuilder.DropIndex(
                name: "ix_tasks_assignee_id_due_date",
                table: "tasks");

            migrationBuilder.DropIndex(
                name: "ix_tasks_section_id",
                table: "tasks");

            migrationBuilder.DropIndex(
                name: "ix_task_status_history_section_id",
                table: "task_status_history");

            migrationBuilder.DropIndex(
                name: "ix_board_snapshots_section_id",
                table: "board_snapshots");

            migrationBuilder.DropColumn(
                name: "section_id",
                table: "work_logs");

            migrationBuilder.DropColumn(
                name: "section_id",
                table: "users");

            migrationBuilder.DropColumn(
                name: "token_version",
                table: "users");

            migrationBuilder.DropColumn(
                name: "section_id",
                table: "tasks");

            migrationBuilder.DropColumn(
                name: "section_id",
                table: "task_status_history");

            migrationBuilder.DropColumn(
                name: "active",
                table: "departments");

            migrationBuilder.DropColumn(
                name: "sort_order",
                table: "departments");

            migrationBuilder.DropColumn(
                name: "section_id",
                table: "board_snapshots");
        }
    }
}
