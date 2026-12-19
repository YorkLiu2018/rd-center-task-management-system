using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RdCenter.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMeetingTypesAndHost : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "meeting_type",
                table: "meeting_minutes",
                type: "varchar(64)",
                maxLength: 64,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(20)",
                oldMaxLength: 20)
                .Annotation("MySql:CharSet", "utf8mb4")
                .OldAnnotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "host",
                table: "meeting_minutes",
                type: "varchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "")
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "meeting_types",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    code = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    name = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    active = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    sort_order = table.Column<int>(type: "int", nullable: false),
                    is_system = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_meeting_types", x => x.id);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "ix_meeting_types_active_sort_order",
                table: "meeting_types",
                columns: new[] { "active", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "ux_meeting_types_code",
                table: "meeting_types",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_meeting_types_name",
                table: "meeting_types",
                column: "name",
                unique: true);

            // 历史会议纪要：以创建人姓名回填会议主持人，确保每条会议都有明确主持人。
            migrationBuilder.Sql(@"
UPDATE `meeting_minutes` mm
JOIN `users` u ON u.`id` = mm.`created_by_id`
SET mm.`host` = LEFT(u.`name`, 100)
WHERE mm.`host` IS NULL OR mm.`host` = '';
");

            // 默认会议类型（系统内置，可在系统配置中改名 / 启停 / 排序，不可删除）。
            migrationBuilder.Sql(@"
INSERT INTO `meeting_types` (`code`, `name`, `active`, `sort_order`, `is_system`, `created_at`, `updated_at`)
SELECT 'department', '部门会议', 1, 10, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `meeting_types` WHERE `code` = 'department');

INSERT INTO `meeting_types` (`code`, `name`, `active`, `sort_order`, `is_system`, `created_at`, `updated_at`)
SELECT 'section', '科室会议', 1, 20, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `meeting_types` WHERE `code` = 'section');

INSERT INTO `meeting_types` (`code`, `name`, `active`, `sort_order`, `is_system`, `created_at`, `updated_at`)
SELECT 'project', '项目组会议', 1, 30, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `meeting_types` WHERE `code` = 'project');

INSERT INTO `meeting_types` (`code`, `name`, `active`, `sort_order`, `is_system`, `created_at`, `updated_at`)
SELECT 'other', '其它会议', 1, 40, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `meeting_types` WHERE `code` = 'other');
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "meeting_types");

            migrationBuilder.DropColumn(
                name: "host",
                table: "meeting_minutes");

            migrationBuilder.AlterColumn<string>(
                name: "meeting_type",
                table: "meeting_minutes",
                type: "varchar(20)",
                maxLength: 20,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(64)",
                oldMaxLength: 64)
                .Annotation("MySql:CharSet", "utf8mb4")
                .OldAnnotation("MySql:CharSet", "utf8mb4");
        }
    }
}
