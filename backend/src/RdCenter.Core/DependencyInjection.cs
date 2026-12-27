using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using RdCenter.Core.Options;
using RdCenter.Core.Services;
using RdCenter.Core.Time;

namespace RdCenter.Core;

public static class DependencyInjection
{
    public static IServiceCollection AddCoreServices(this IServiceCollection services)
    {
        services.AddSingleton<PasswordHasher>();
        services.AddSingleton<IClock>(sp => new SystemClock(sp.GetRequiredService<IOptions<AppTimeOptions>>().Value));

        services.AddScoped<AuthService>();
        services.AddScoped<DepartmentService>();
        services.AddScoped<ConfigService>();
        services.AddScoped<ProjectService>();
        services.AddScoped<LoadService>();
        services.AddScoped<SystemSettingService>();
        services.AddScoped<InitialHintService>();
        services.AddScoped<UserService>();
        services.AddScoped<TaskService>();
        services.AddScoped<WorkLogService>();
        services.AddScoped<BoardService>();
        services.AddScoped<PersonTrendService>();
        services.AddScoped<SummaryService>();
        services.AddScoped<ReportService>();
        services.AddScoped<MeetingService>();
        services.AddScoped<AttachmentService>();
        services.AddScoped<MeetingTypeService>();
        services.AddScoped<RoleService>();
        services.AddScoped<FeedbackService>();
        services.AddScoped<LessonConfigService>();
        services.AddScoped<LessonService>();
        services.AddScoped<BoardAnalyticsService>();
        services.AddSingleton<ReportExportService>();
        services.AddSingleton<FeedbackExportService>();
        return services;
    }
}
