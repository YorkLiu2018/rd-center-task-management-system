using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace RdCenter.Core.Data;

/// <summary>
/// 仅供 dotnet-ef 设计时使用；运行时由 Program.cs 从配置读取连接串。
/// 连接串优先级：环境变量 ConnectionStrings__Default → 未提交的 appsettings.Local.json（开发约定，见模板）。
/// </summary>
public sealed class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var connectionString = ResolveConnectionString();

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseMySql(connectionString, new MySqlServerVersion(new Version(8, 0, 27)))
            .Options;

        return new AppDbContext(options);
    }

    private static string ResolveConnectionString()
    {
        var fromEnv = Environment.GetEnvironmentVariable("ConnectionStrings__Default");
        if (!string.IsNullOrWhiteSpace(fromEnv)) return fromEnv;

        foreach (var file in CandidateLocalConfigFiles())
        {
            if (!File.Exists(file)) continue;
            using var doc = JsonDocument.Parse(File.ReadAllText(file));
            if (doc.RootElement.TryGetProperty("ConnectionStrings", out var cs)
                && cs.TryGetProperty("Default", out var def)
                && def.GetString() is { Length: > 0 } value)
            {
                return value;
            }
        }

        throw new InvalidOperationException(
            "未找到设计时数据库连接串。请设置环境变量 ConnectionStrings__Default，或在 backend/src/RdCenter.Api/appsettings.Local.json 中配置（模板见 appsettings.Local.json.example）。");
    }

    private static IEnumerable<string> CandidateLocalConfigFiles()
    {
        foreach (var start in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
        {
            var dir = new DirectoryInfo(start);
            while (dir is not null)
            {
                yield return Path.Combine(dir.FullName, "appsettings.Local.json");
                yield return Path.Combine(dir.FullName, "src", "RdCenter.Api", "appsettings.Local.json");
                yield return Path.Combine(dir.FullName, "backend", "src", "RdCenter.Api", "appsettings.Local.json");
                dir = dir.Parent;
            }
        }
    }
}
