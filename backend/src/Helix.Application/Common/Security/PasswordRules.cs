using System.Text;
using FluentValidation;

namespace Helix.Application.Common.Security;

/// <summary>
/// BCrypt only uses the first 72 bytes of a password. A longer password (easy to reach with
/// Vietnamese diacritics, 2–3 bytes per character) would be silently truncated, so everything
/// after byte 72 would not matter at sign-in. New passwords are bounded in bytes, not characters.
/// </summary>
public static class PasswordRules
{
    public const int MaxBcryptBytes = 72;

    public static IRuleBuilderOptions<T, string> WithinBcryptLimit<T>(this IRuleBuilder<T, string> rule) =>
        rule.Must(password => password is null || Encoding.UTF8.GetByteCount(password) <= MaxBcryptBytes)
            .WithMessage("Password is too long (maximum 72 bytes; accented characters count as more than one).");
}
