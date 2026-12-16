using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using RdCenter.Core.Data;

#nullable disable

namespace RdCenter.Core.Data.Migrations;

/// <summary>
/// work_logs 是工时的唯一真相源；通过数据库触发器保证 tasks.actual_hours 永远等于该任务 work_logs 的 SUM(hours)。
/// 应用层没有任何写入 tasks.actual_hours 的入口（任务创建时置 0 除外）。
/// </summary>
[DbContext(typeof(AppDbContext))]
[Migration("20261215145000_AddWorkLogTriggers")]
public partial class AddWorkLogTriggers : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TRIGGER trg_work_logs_after_insert
            AFTER INSERT ON work_logs FOR EACH ROW
            UPDATE tasks
            SET actual_hours = (SELECT COALESCE(SUM(w.hours), 0) FROM work_logs w WHERE w.task_id = NEW.task_id)
            WHERE id = NEW.task_id
            """);

        migrationBuilder.Sql("""
            CREATE TRIGGER trg_work_logs_after_update
            AFTER UPDATE ON work_logs FOR EACH ROW
            UPDATE tasks
            SET actual_hours = (SELECT COALESCE(SUM(w.hours), 0) FROM work_logs w WHERE w.task_id = NEW.task_id)
            WHERE id = NEW.task_id
            """);

        migrationBuilder.Sql("""
            CREATE TRIGGER trg_work_logs_after_delete
            AFTER DELETE ON work_logs FOR EACH ROW
            UPDATE tasks
            SET actual_hours = (SELECT COALESCE(SUM(w.hours), 0) FROM work_logs w WHERE w.task_id = OLD.task_id)
            WHERE id = OLD.task_id
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DROP TRIGGER IF EXISTS trg_work_logs_after_insert");
        migrationBuilder.Sql("DROP TRIGGER IF EXISTS trg_work_logs_after_update");
        migrationBuilder.Sql("DROP TRIGGER IF EXISTS trg_work_logs_after_delete");
    }
}
