namespace Helix.Domain.Enums;

/// <summary>Which code path answered a chat turn.</summary>
public enum AssistantTurnPath
{
    Agent = 0,
    Interpreter = 1,
    /// <summary>The interpreter answered because the agent had failed first.</summary>
    InterpreterFallback = 2
}
