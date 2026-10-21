using System.Security.Claims;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Identity;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Services;

public class CurrentAccountTokenValidatorTests
{
    [Theory]
    [InlineData("Coordinator", UserRole.Coordinator, UserStatus.Active, true)]
    [InlineData("coordinator", UserRole.Coordinator, UserStatus.Active, true)]
    [InlineData("hope_school_representative", UserRole.HopeSchoolRepresentative, UserStatus.Active, true)]
    [InlineData("Coordinator", UserRole.Student, UserStatus.Active, false)]
    [InlineData("Coordinator", UserRole.Coordinator, UserStatus.Inactive, false)]
    public async Task ValidateAsync_WithCurrentAccount_RejectsStalePrivileges(
        string tokenRole, UserRole currentRole, UserStatus status, bool accepted)
    {
        var db = new Mock<IApplicationDbContext>();
        db.SetupGet(c => c.Users).Returns(new List<User>
        {
            new() { Id = 1, Role = currentRole, Status = status }
        }.BuildMockDbSet().Object);
        using var services = new ServiceCollection().AddSingleton(db.Object).BuildServiceProvider();
        var context = CreateContext(services, "1", tokenRole);

        await CurrentAccountTokenValidator.ValidateAsync(context);

        Assert.Equal(accepted, context.Result?.Failure is null);
    }

    [Fact]
    public async Task ValidateAsync_WhenAccountMissing_RejectsToken()
    {
        var db = new Mock<IApplicationDbContext>();
        db.SetupGet(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        using var services = new ServiceCollection().AddSingleton(db.Object).BuildServiceProvider();
        var context = CreateContext(services, "1", "Coordinator");

        await CurrentAccountTokenValidator.ValidateAsync(context);

        Assert.NotNull(context.Result?.Failure);
    }

    [Fact]
    public async Task ValidateAsync_WithAdditionalElevatedRole_RejectsToken()
    {
        var db = new Mock<IApplicationDbContext>();
        db.SetupGet(c => c.Users).Returns(new List<User>
        {
            new() { Id = 1, Role = UserRole.Student }
        }.BuildMockDbSet().Object);
        using var services = new ServiceCollection().AddSingleton(db.Object).BuildServiceProvider();
        var context = CreateContext(services, "1", "Student");
        ((ClaimsIdentity)context.Principal!.Identity!).AddClaim(new Claim(ClaimTypes.Role, "Coordinator"));

        await CurrentAccountTokenValidator.ValidateAsync(context);

        Assert.NotNull(context.Result?.Failure);
    }

    private static TokenValidatedContext CreateContext(IServiceProvider services, string id, string role) =>
        new(new DefaultHttpContext { RequestServices = services },
            new AuthenticationScheme("Bearer", null, typeof(JwtBearerHandler)), new JwtBearerOptions())
        {
            Principal = new ClaimsPrincipal(new ClaimsIdentity(
                [new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Role, role)], "Bearer"))
        };
}
