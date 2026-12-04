using Helix.Application.Contracts.Services;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// AI questions for self-study: the policy, the writer and the option judge. They call Gemini directly, never through the
/// temporary DeepSeek bridge, because the gate was measured on Gemini.
/// </summary>
internal static class SelfStudyAiRegistration
{
    internal static void Add(IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<SelfStudyAiOptions>(configuration.GetSection(SelfStudyAiOptions.SectionName));
        services.AddSingleton(sp => sp.GetRequiredService<IOptions<SelfStudyAiOptions>>().Value.ToPolicy());
        services.AddHttpClient<ISelfStudyQuestionWriter, GeminiSelfStudyQuestionWriter>((sp, client) =>
            client.Timeout = Timeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value));
        services.AddHttpClient<ISelfStudyOptionJudge, GeminiSelfStudyOptionJudge>((sp, client) =>
            client.Timeout = Timeout(sp.GetRequiredService<IOptions<GeminiOptions>>().Value));

        // Only a process with the switch on queues and runs jobs. Off, nothing is queued and no worker starts.
        var enabled = configuration.GetSection(SelfStudyAiOptions.SectionName).Get<SelfStudyAiOptions>()?.Enabled == true;
        if (enabled)
        {
            services.AddSingleton<SelfStudyAiQueue>();
            services.AddSingleton<ISelfStudyAiQueue>(sp => sp.GetRequiredService<SelfStudyAiQueue>());
            services.AddHostedService<SelfStudyAiWorker>();
        }
        else
        {
            services.AddSingleton<ISelfStudyAiQueue, DisabledSelfStudyAiQueue>();
        }
    }

    private static TimeSpan Timeout(GeminiOptions options) => TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 10, 180));
}
