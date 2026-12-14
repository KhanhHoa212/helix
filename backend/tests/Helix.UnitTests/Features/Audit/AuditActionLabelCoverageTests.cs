using System.Reflection;
using System.Runtime.CompilerServices;
using Helix.Application.Common.Security;
using Helix.Application.Features.Audit;
using Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;

namespace Helix.UnitTests.Features.Audit;

/// <summary>
/// Guards that every audit action the code can emit has an export label, so new
/// <see cref="IAuditableCommand"/> implementations cannot ship unlabelled in CSV/XLSX
/// exports. The frontend counterpart (scripts/audit-labels.unit.test.mjs) guards the UI.
/// </summary>
public class AuditActionLabelCoverageTests
{
    /// <summary>Actions that are not produced by a plain constant <c>AuditAction</c> property.</summary>
    private static readonly string[] ManuallyEmittedActions =
    [
        // ChangeSessionStatusCommand.AuditAction depends on its Status property, so a
        // default-initialised instance only reveals one branch; assert both explicitly.
        "Session.Cancelled",
        "Session.Completed",
        // ExportAuditLogsQueryHandler writes this row by hand rather than via IAuditableCommand.
        "Audit.Exported",
        // AuditLogArchiveWorker writes this row by hand, in the same save that completes the month.
        "Audit.Archived",
        // The Auth handlers (Login, ResetPassword, SetupPassword) write these rows by hand: they
        // must not be IAuditableCommand, or every successful sign-in would be logged too.
        "Auth.LoginFailed",
        "Auth.LoginSucceeded",
        "Auth.RefreshTokenReuse",
        "Auth.AccountLocked",
        "Auth.PasswordReset",
        "Account.Activated",
    ];

    [Fact]
    public void AuditActionLabels_EveryEmittedAction_HasExportLabel()
    {
        var emitted = DiscoverCommandActions().Concat(ManuallyEmittedActions).Distinct().ToList();

        Assert.NotEmpty(emitted);
        var missing = emitted.Where(action => !AuditActionLabels.Contains(action)).OrderBy(a => a).ToList();
        Assert.True(
            missing.Count == 0,
            "Audit actions without an export label in AuditActionLabels: " + string.Join(", ", missing));
    }

    /// <summary>Actions no current code emits, but historical audit rows still carry them.</summary>
    private static readonly string[] LegacyActions =
    [
        "Class.DeletedWithContents",
        "Course.DeletedWithContents",
        "Program.DeletedWithContents",
        "Attendance.LegacyReviewRequired",
        "HopeSchoolReport.SharingChanged",
    ];

    [Fact]
    public void AuditActionLabels_LegacyActions_KeepExportLabel()
    {
        var missing = LegacyActions.Where(action => !AuditActionLabels.Contains(action)).ToList();
        Assert.True(
            missing.Count == 0,
            "Legacy audit actions missing an export label: " + string.Join(", ", missing));
    }

    [Fact]
    public void AuditActionLabels_Resolve_UnknownActionFallsBackToRawCode()
    {
        Assert.Equal("Some.Unknown", AuditActionLabels.Resolve("Some.Unknown"));
        Assert.Equal("Xuất báo cáo nhật ký", AuditActionLabels.Resolve("Audit.Exported"));
    }

    private static IEnumerable<string> DiscoverCommandActions()
    {
        var commandTypes = typeof(IAuditableCommand).Assembly
            .GetTypes()
            .Where(t => typeof(IAuditableCommand).IsAssignableFrom(t)
                        && t is { IsClass: true, IsAbstract: false, IsGenericTypeDefinition: false });

        foreach (var type in commandTypes)
        {
            if (type == typeof(ChangeSessionStatusCommand))
            {
                continue; // covered explicitly through ManuallyEmittedActions
            }

            // AuditAction is an expression-bodied constant on every command, so an
            // uninitialised instance is enough and avoids needing constructor arguments.
            var instance = (IAuditableCommand)RuntimeHelpers.GetUninitializedObject(type);
            yield return instance.AuditAction;
        }
    }
}
