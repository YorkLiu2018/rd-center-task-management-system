using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using RdCenter.Api.Auth;
using RdCenter.Api.BackgroundServices;
using RdCenter.Api.Middleware;
using RdCenter.Api.Startup;
using RdCenter.Core;
using RdCenter.Core.Caching;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Options;
using RdCenter.Core.Time;

var builder = WebApplication.CreateBuilder(args);

// 支持以 Windows 服务方式运行（桌面 / 控制台运行无影响；服务模式下内容根目录为程序所在目录）。
builder.Host.UseWindowsService();

// 本地开发凭据（连接串、JWT 密钥）放在未提交的 appsettings.Local.json 中（模板见 appsettings.Local.json.example）。
// 生产环境通过环境变量注入，不依赖该文件。
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false);
// 重新追加环境变量与命令行，保证优先级：环境变量 / 命令行 > appsettings.Local.json > appsettings.{Env}.json > appsettings.json。
builder.Configuration.AddEnvironmentVariables();
builder.Configuration.AddCommandLine(args);

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.Configure<BoardOptions>(builder.Configuration.GetSection(BoardOptions.SectionName));
builder.Services.Configure<CacheOptions>(builder.Configuration.GetSection(CacheOptions.SectionName));
builder.Services.Configure<AppTimeOptions>(builder.Configuration.GetSection(AppTimeOptions.SectionName));
builder.Services.Configure<AttachmentOptions>(builder.Configuration.GetSection(AttachmentOptions.SectionName));

var jwtOptions = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwtOptions.Secret) || Encoding.UTF8.GetByteCount(jwtOptions.Secret) < 32)
{
    throw new InvalidOperationException(
        "Jwt:Secret 未配置或长度不足 32 字节。开发环境请在 appsettings.Local.json 中配置（模板见 appsettings.Local.json.example）；生产环境请通过环境变量 Jwt__Secret 注入。");
}

var connectionString = builder.Configuration.GetConnectionString("Default");
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "ConnectionStrings:Default 未配置。开发环境请写入 appsettings.Local.json（模板见 appsettings.Local.json.example）；生产环境请通过环境变量 ConnectionStrings__Default 注入。");
}

// 单实例连接池：默认连接串显式设置 MaximumPoolSize=20；实例数 × 20 需小于 MySQL max_connections 的 80%。
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseMySql(connectionString, new MySqlServerVersion(new Version(8, 0, 27))));

var cacheOptions = builder.Configuration.GetSection(CacheOptions.SectionName).Get<CacheOptions>() ?? new CacheOptions();
if (string.Equals(cacheOptions.Provider, "Redis", StringComparison.OrdinalIgnoreCase))
{
    if (string.IsNullOrWhiteSpace(cacheOptions.ConnectionString))
    {
        throw new InvalidOperationException("Cache:Provider=Redis 时必须配置 Cache:ConnectionString。");
    }
    builder.Services.AddSingleton(cacheOptions);
    builder.Services.AddSingleton<IBoardReadCache, RedisBoardReadCache>();
}
else
{
    builder.Services.AddSingleton<IBoardReadCache, NoOpBoardReadCache>();
}

builder.Services.AddSingleton(jwtOptions);
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddCoreServices();
builder.Services.AddHostedService<BoardSnapshotRefreshBackgroundService>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Secret)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            NameClaimType = JwtTokenService.UsernameClaim,
            RoleClaimType = JwtTokenService.RoleClaim,
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                // 无状态 JWT + 每次请求回查账号启用状态与令牌版本：停用账号或改密/复位密码后旧令牌立即失效，无需服务端会话。
                var rawId = context.Principal?.FindFirst(JwtTokenService.UserIdClaim)?.Value;
                if (!long.TryParse(rawId, out var userId))
                {
                    context.Fail("令牌缺少用户标识。");
                    return;
                }
                var rawVersion = context.Principal?.FindFirst(JwtTokenService.TokenVersionClaim)?.Value;
                var tokenVersion = int.TryParse(rawVersion, out var parsedVersion) ? parsedVersion : 0;
                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var account = await db.Users.AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => new { u.Active, u.TokenVersion })
                    .FirstOrDefaultAsync(context.HttpContext.RequestAborted);
                if (account is null || !account.Active || account.TokenVersion != tokenVersion)
                {
                    context.Fail("账号不存在、已停用或登录状态已失效。");
                }
            },
            OnChallenge = async context =>
            {
                context.HandleResponse();
                await ExceptionHandlingMiddleware.WriteAsync(context.HttpContext, StatusCodes.Status401Unauthorized,
                    new ErrorResponse("UNAUTHORIZED", "登录已失效，请重新登录。"));
            },
            OnForbidden = async context =>
            {
                await ExceptionHandlingMiddleware.WriteAsync(context.HttpContext, StatusCodes.Status403Forbidden,
                    new ErrorResponse("FORBIDDEN", "当前账号无权执行该操作。"));
            },
        };
    });

builder.Services.AddAuthorization(options =>
{
    // 默认所有端点都要求登录；公开端点显式 [AllowAnonymous]。
    options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
});

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        if (allowedOrigins.Length > 0) policy.WithOrigins(allowedOrigins);
        policy.AllowAnyHeader().AllowAnyMethod();
    });
});

builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase);
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var errors = context.ModelState
            .Where(kv => kv.Value is { Errors.Count: > 0 })
            .ToDictionary(kv => kv.Key, kv => kv.Value!.Errors.Select(_ => "参数格式不正确。").ToArray());
        return new BadRequestObjectResult(
            new ErrorResponse("VALIDATION_ERROR", "请求参数格式不正确，请检查后重试。", errors));
    };
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo { Title = "研发中心北辰管理系统 API", Version = "v1" });
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "输入登录接口返回的 token（无需手动加 Bearer 前缀）。",
    });
    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" },
            },
            Array.Empty<string>()
        },
    });
});

var app = builder.Build();

// 数据库迁移与可选演示数据初始化（开发/首次部署使用；多实例生产部署请改为独立迁移步骤）。
using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;
    var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("Startup");
    var configuration = services.GetRequiredService<IConfiguration>();
    if (configuration.GetValue("Database:AutoMigrate", true))
    {
        await DatabaseInitializer.MigrateAsync(services, logger, configuration);
    }
    else
    {
        logger.LogInformation("Database:AutoMigrate=false，跳过启动自动迁移，现有数据保持不变。");
    }
    await BootstrapAdminSeeder.EnsureAsync(services, configuration, logger);
    if (configuration.GetValue("Database:SeedDemoData", false))
    {
        await DemoDataSeeder.SeedAsync(services, logger);
    }
}

app.UseMiddleware<ExceptionHandlingMiddleware>();
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "same-origin";
    if (!context.Request.Path.StartsWithSegments("/api"))
    {
        // SPA 入口（/、/index.html 与前端路由回退）都禁用强缓存，避免发版后客户端拿旧 index.html
        context.Response.OnStarting(() =>
        {
            if (context.Response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true)
            {
                context.Response.Headers.CacheControl = "no-cache";
            }
            return Task.CompletedTask;
        });
    }
    await next();
});

app.UseCors();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        if (ctx.File.Name.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers.CacheControl = "no-cache";
        }
        else if (ctx.Context.Request.Path.StartsWithSegments("/assets"))
        {
            ctx.Context.Response.Headers.CacheControl = "public,max-age=31536000,immutable";
        }
    },
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
// 未匹配的 /api/* 返回统一 JSON 404，避免被 SPA fallback 吞掉。
app.Map("/api/{**path}", () => Results.Json(new ErrorResponse("NOT_FOUND", "接口不存在。"), statusCode: 404))
    .AllowAnonymous();
// 生产环境由同一站点托管前端构建产物（wwwroot/index.html），前端路由回退到 index.html。
app.MapFallbackToFile("index.html").AllowAnonymous();

app.Run();

// 供 WebApplicationFactory<Program> 集成测试引用
public partial class Program { }
