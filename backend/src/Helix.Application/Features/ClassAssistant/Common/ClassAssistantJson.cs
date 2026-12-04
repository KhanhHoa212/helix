using System.Text.Json;
using System.Text.Json.Serialization;

namespace Helix.Application.Features.ClassAssistant.Common;

internal static class ClassAssistantJson
{
    /// <summary>
    /// One configuration for every write and read of current_draft and message payloads, so a history opened later
    /// reads exactly what was saved: web defaults, enums as names, ISO dates and times.
    /// </summary>
    public static JsonSerializerOptions Options { get; } = Create();

    private static JsonSerializerOptions Create()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        return options;
    }
}
