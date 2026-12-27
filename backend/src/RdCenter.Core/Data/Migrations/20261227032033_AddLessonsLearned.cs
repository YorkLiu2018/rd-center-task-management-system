using System;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace RdCenter.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLessonsLearned : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "lesson_domains",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    name = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    active = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    sort_order = table.Column<int>(type: "int", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_lesson_domains", x => x.id);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "lesson_tag_options",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    name = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    active = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    sort_order = table.Column<int>(type: "int", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_lesson_tag_options", x => x.id);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "lesson_types",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    code = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false)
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
                    table.PrimaryKey("PK_lesson_types", x => x.id);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "lesson_subcategories",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    domain_id = table.Column<long>(type: "bigint", nullable: false),
                    name = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    active = table.Column<bool>(type: "tinyint(1)", nullable: false),
                    sort_order = table.Column<int>(type: "int", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_lesson_subcategories", x => x.id);
                    table.ForeignKey(
                        name: "FK_lesson_subcategories_lesson_domains_domain_id",
                        column: x => x.domain_id,
                        principalTable: "lesson_domains",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "lessons",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    title = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    type_code = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    domain_id = table.Column<long>(type: "bigint", nullable: false),
                    subcategory_id = table.Column<long>(type: "bigint", nullable: false),
                    description = table.Column<string>(type: "longtext", nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    uploader_id = table.Column<long>(type: "bigint", nullable: false),
                    reviewer_id = table.Column<long>(type: "bigint", nullable: false),
                    created_by_id = table.Column<long>(type: "bigint", nullable: false),
                    department_id = table.Column<long>(type: "bigint", nullable: false),
                    section_id = table.Column<long>(type: "bigint", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_lessons", x => x.id);
                    table.ForeignKey(
                        name: "FK_lessons_departments_department_id",
                        column: x => x.department_id,
                        principalTable: "departments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_lessons_lesson_domains_domain_id",
                        column: x => x.domain_id,
                        principalTable: "lesson_domains",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_lessons_lesson_subcategories_subcategory_id",
                        column: x => x.subcategory_id,
                        principalTable: "lesson_subcategories",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_lessons_sections_section_id",
                        column: x => x.section_id,
                        principalTable: "sections",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_lessons_users_created_by_id",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_lessons_users_reviewer_id",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_lessons_users_uploader_id",
                        column: x => x.uploader_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "lesson_comments",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    lesson_id = table.Column<long>(type: "bigint", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    department_id = table.Column<long>(type: "bigint", nullable: false),
                    content = table.Column<string>(type: "longtext", nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_lesson_comments", x => x.id);
                    table.ForeignKey(
                        name: "FK_lesson_comments_departments_department_id",
                        column: x => x.department_id,
                        principalTable: "departments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_lesson_comments_lessons_lesson_id",
                        column: x => x.lesson_id,
                        principalTable: "lessons",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_lesson_comments_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "lesson_material_tags",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    lesson_id = table.Column<long>(type: "bigint", nullable: false),
                    tag = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_lesson_material_tags", x => x.id);
                    table.ForeignKey(
                        name: "FK_lesson_material_tags_lessons_lesson_id",
                        column: x => x.lesson_id,
                        principalTable: "lessons",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.InsertData(
                table: "lesson_domains",
                columns: new[] { "id", "active", "created_at", "name", "sort_order", "updated_at" },
                values: new object[,]
                {
                    { 1L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "MCU复杂驱动", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 2L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "AUTOSAR开发", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 3L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "项目管理", 30, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 4L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "质量管理", 40, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) }
                });

            migrationBuilder.InsertData(
                table: "lesson_tag_options",
                columns: new[] { "id", "active", "created_at", "name", "sort_order", "updated_at" },
                values: new object[,]
                {
                    { 1L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "电机控制", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 2L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "电源设计", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 3L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "EMC", 30, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 4L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "CAN总线", 40, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 5L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "UDS诊断", 50, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 6L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "功能安全", 60, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 7L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "ISO 26262", 70, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 8L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "AUTOSAR", 80, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 9L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "Bootloader", 90, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 10L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "传感器标定", 100, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 11L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "需求变更", 110, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 12L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "客户评审", 120, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 13L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "测试用例", 130, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 14L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "缺陷复盘", 140, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 15L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "经验沉淀", 150, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) }
                });

            migrationBuilder.InsertData(
                table: "lesson_types",
                columns: new[] { "id", "active", "code", "created_at", "is_system", "name", "sort_order", "updated_at" },
                values: new object[,]
                {
                    { 1L, true, "knowledge", new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), true, "知识分享", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 2L, true, "experience", new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), true, "经验教训", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) }
                });

            migrationBuilder.InsertData(
                table: "lesson_subcategories",
                columns: new[] { "id", "active", "created_at", "domain_id", "name", "sort_order", "updated_at" },
                values: new object[,]
                {
                    { 1L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 1L, "传感器", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 2L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 1L, "执行器", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 3L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 1L, "电源", 30, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 4L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 1L, "Bootloader", 40, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 5L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 1L, "通信接口", 50, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 6L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 1L, "时钟与复位", 60, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 7L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 2L, "BSW 配置", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 8L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 2L, "RTE 与 OS", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 9L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 2L, "UDS 诊断", 30, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 10L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 2L, "CAN 通信", 40, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 11L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 2L, "功能安全", 50, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 12L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 3L, "需求管理", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 13L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 3L, "进度管理", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 14L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 3L, "风险管理", 30, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 15L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 3L, "客户沟通", 40, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 16L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 3L, "跨部门协作", 50, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 17L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 4L, "缺陷管理", 10, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 18L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 4L, "设计评审", 20, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 19L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 4L, "测试验证", 30, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) },
                    { 20L, true, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), 4L, "过程改进", 40, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc) }
                });

            migrationBuilder.CreateIndex(
                name: "IX_lesson_comments_department_id",
                table: "lesson_comments",
                column: "department_id");

            migrationBuilder.CreateIndex(
                name: "ix_lesson_comments_lesson_id_created_at",
                table: "lesson_comments",
                columns: new[] { "lesson_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_lesson_comments_user_id",
                table: "lesson_comments",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "ix_lesson_domains_active_sort_order",
                table: "lesson_domains",
                columns: new[] { "active", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "ux_lesson_domains_name",
                table: "lesson_domains",
                column: "name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_lesson_material_tags_tag",
                table: "lesson_material_tags",
                column: "tag");

            migrationBuilder.CreateIndex(
                name: "ux_lesson_material_tags_lesson_id_tag",
                table: "lesson_material_tags",
                columns: new[] { "lesson_id", "tag" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_lesson_subcategories_domain_id_active_sort_order",
                table: "lesson_subcategories",
                columns: new[] { "domain_id", "active", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "ux_lesson_subcategories_domain_id_name",
                table: "lesson_subcategories",
                columns: new[] { "domain_id", "name" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_lesson_tag_options_active_sort_order",
                table: "lesson_tag_options",
                columns: new[] { "active", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "ux_lesson_tag_options_name",
                table: "lesson_tag_options",
                column: "name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_lesson_types_active_sort_order",
                table: "lesson_types",
                columns: new[] { "active", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "ux_lesson_types_code",
                table: "lesson_types",
                column: "code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_lesson_types_name",
                table: "lesson_types",
                column: "name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_lessons_created_at",
                table: "lessons",
                column: "created_at");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_created_by_id",
                table: "lessons",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_department_id",
                table: "lessons",
                column: "department_id");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_domain_id",
                table: "lessons",
                column: "domain_id");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_reviewer_id",
                table: "lessons",
                column: "reviewer_id");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_section_id",
                table: "lessons",
                column: "section_id");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_subcategory_id",
                table: "lessons",
                column: "subcategory_id");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_type_code",
                table: "lessons",
                column: "type_code");

            migrationBuilder.CreateIndex(
                name: "ix_lessons_uploader_id",
                table: "lessons",
                column: "uploader_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "lesson_comments");

            migrationBuilder.DropTable(
                name: "lesson_material_tags");

            migrationBuilder.DropTable(
                name: "lesson_tag_options");

            migrationBuilder.DropTable(
                name: "lesson_types");

            migrationBuilder.DropTable(
                name: "lessons");

            migrationBuilder.DropTable(
                name: "lesson_subcategories");

            migrationBuilder.DropTable(
                name: "lesson_domains");
        }
    }
}
