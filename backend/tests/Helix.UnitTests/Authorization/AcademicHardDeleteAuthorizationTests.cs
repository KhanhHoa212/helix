using System.Reflection;
using Helix.API.Controllers;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.UnitTests.Authorization;

/// <summary>
/// Permanent deletion of an unused Program/Course/Class is an Admin-only exception to the
/// "business data is not hard-deleted" rule. Coordinators archive instead.
/// </summary>
public class AcademicHardDeleteAuthorizationTests
{
    [Theory]
    [InlineData(typeof(ProgramsController))]
    [InlineData(typeof(CoursesController))]
    [InlineData(typeof(ClassesController))]
    public void DeleteEndpoint_RequiresAdminOnlyPolicy(Type controller)
    {
        var deletes = controller.GetMethods(BindingFlags.Public | BindingFlags.Instance)
            .Where(method => method.GetCustomAttribute<HttpDeleteAttribute>() is not null)
            .ToList();

        var delete = Assert.Single(deletes);
        var authorize = Assert.Single(delete.GetCustomAttributes<AuthorizeAttribute>());
        Assert.Equal(Policies.AdminOnly, authorize.Policy);
        Assert.Null(authorize.Roles);
    }
}
