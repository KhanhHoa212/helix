using System.Reflection;
using Helix.API.Controllers;
using Helix.Application.Common.Exceptions;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.UnitTests.Features.AiReports;

public class AiReportsControllerTests
{
    [Theory]
    [InlineData("PracticeConversation", AiFeature.PracticeConversation)]
    [InlineData("practiceconversation", AiFeature.PracticeConversation)]
    [InlineData("LISTENINGQUIZ", AiFeature.ListeningQuiz)]
    public void ParseFeature_Name_IsCaseInsensitive(string value, AiFeature expected) =>
        Assert.Equal(expected, AiReportsController.ParseFeature(value));

    [Theory]
    [InlineData("Nope")]
    [InlineData("99")]
    [InlineData("1")]
    [InlineData("ListeningQuiz,SkillWorkout")]
    [InlineData("")]
    public void ParseFeature_UnknownOrNumeric_ThrowsNotFound(string value) =>
        Assert.Throws<NotFoundException>(() => AiReportsController.ParseFeature(value));

    [Fact]
    public void Controller_HasExplicitRouteAndAdminPolicy()
    {
        var type = typeof(AiReportsController);

        Assert.Equal("api/ai-reports", type.GetCustomAttributes<RouteAttribute>(inherit: false).Single().Template);
        Assert.Equal(Policies.AdminOnly, type.GetCustomAttribute<AuthorizeAttribute>()!.Policy);
    }
}
