namespace Helix.Domain.Enums;

public enum UserStatus
{
    Active = 0,
    Inactive = 1,

    /// <summary>
    /// Account created (imported by Hope School Representative) but not yet approved by Coordinator.
    /// Users with Pending status cannot log in.
    /// </summary>
    Pending = 2
}
