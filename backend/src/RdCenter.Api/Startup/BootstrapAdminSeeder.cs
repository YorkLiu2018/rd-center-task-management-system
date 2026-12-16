using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;
using RdCenter.Core.Time;

namespace RdCenter.Api.Startup;

/// <summary>
/// 生产环境首次部署的引导管理员：仅当 BootstrapAdmin:Enabled=true 且库中没有任何用户时，
/// 创建一个部门与一个管理员账号。SeedDemoData=false 的生产环境用它可以安全完成首登。
/// </summary>
public static class BootstrapAdminSeeder
{
    private static readonly Regex UsernamePattern = new("^[A-Za-z0-9_.-]{3,32}$", RegexOptions.Compiled);

    public static async Task EnsureAsync(
        IServiceProvider services, IConfiguration configuration, ILogger logger, CancellationToken ct = default)
    {
        var configSection = configuration.GetSection("BootstrapAdmin");
        if (!configSection.GetValue("Enabled", false)) return;

        var db = services.GetRequiredService<AppDbContext>();
        if (await db.Users.AnyAsync(ct))
        {
            logger.LogInformation("数据库已存在用户，跳过引导管理员初始化。");
            return;
        }

        var username = (configSection["Username"] ?? "admin").Trim();
        var name = (configSection["Name"] ?? "系统管理员").Trim();
        var password = configSection["Password"];
        var usingDefaultPassword = string.IsNullOrWhiteSpace(password);
        if (usingDefaultPassword) password = InitialHintService.DefaultBootstrapPassword;
        var departmentName = (configSection["DepartmentName"] ?? "研发中心").Trim();

        if (!UsernamePattern.IsMatch(username))
        {
            throw new InvalidOperationException("BootstrapAdmin:Username 需为 3-32 位字母、数字、下划线、点或短横线。");
        }
        if (password!.Length < 8 || password.Length > 72)
        {
            throw new InvalidOperationException("BootstrapAdmin:Password 必须为 8-72 位强密码。");
        }
        if (string.IsNullOrEmpty(name) || name.Length > 64)
        {
            throw new InvalidOperationException("BootstrapAdmin:Name 不能为空且不能超过 64 个字符。");
        }
        if (string.IsNullOrEmpty(departmentName) || departmentName.Length > 100)
        {
            throw new InvalidOperationException("BootstrapAdmin:DepartmentName 不能为空且不能超过 100 个字符。");
        }

        var clock = services.GetRequiredService<IClock>();
        var hasher = services.GetRequiredService<PasswordHasher>();
        var now = clock.UtcNow;

        var department = await db.Departments.FirstOrDefaultAsync(d => d.Name == departmentName, ct);
        if (department is null)
        {
            department = new Department { Name = departmentName, Active = true, SortOrder = 1, CreatedAt = now };
            db.Departments.Add(department);
            await db.SaveChangesAsync(ct);
        }

        var section = await db.Sections.FirstOrDefaultAsync(s => s.DepartmentId == department.Id && s.Active, ct);
        if (section is null)
        {
            section = new Section
            {
                DepartmentId = department.Id,
                Name = "综合科",
                Active = true,
                SortOrder = 1,
                CreatedAt = now,
            };
            db.Sections.Add(section);
            await db.SaveChangesAsync(ct);
        }

        db.Users.Add(new User
        {
            Username = username,
            Name = name,
            DepartmentId = department.Id,
            SectionId = section.Id,
            Role = Roles.Admin,
            Active = true,
            PasswordHash = hasher.Hash(password),
            TokenVersion = 0,
            CreatedAt = now,
        });
        await db.SaveChangesAsync(ct);

        logger.LogWarning(
            usingDefaultPassword
                ? "已创建引导管理员账号 {Username}（部门：{Department}），使用默认初始密码（登录页会提示）。请登录后立即修改密码，并把 BootstrapAdmin:Enabled 改回 false。"
                : "已创建引导管理员账号 {Username}（部门：{Department}）。请登录后立即修改密码，并把 BootstrapAdmin:Enabled 改回 false。",
            username, department.Name);
    }
}
