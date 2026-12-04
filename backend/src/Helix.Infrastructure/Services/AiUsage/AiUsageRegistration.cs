using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services.AiUsage;

internal static class AiUsageRegistration
{
    /// <summary>Adds <see cref="AiUsageHttpHandler"/> to an AI client; <paramref name="defaultFeature"/> null = several features.</summary>
    internal static IHttpClientBuilder AddAiUsageHandler(
        this IHttpClientBuilder builder, AiFeature? defaultFeature, bool readGeminiUsage) =>
        builder.AddHttpMessageHandler(sp => new AiUsageHttpHandler(
            defaultFeature,
            readGeminiUsage,
            sp.GetRequiredService<AiUsageQueue>(),
            sp.GetRequiredService<ICurrentUserService>(),
            sp.GetRequiredService<IDateTimeService>(),
            sp.GetRequiredService<ILogger<AiUsageHttpHandler>>()));
}
