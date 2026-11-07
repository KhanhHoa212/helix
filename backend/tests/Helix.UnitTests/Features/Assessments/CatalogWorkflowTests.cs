using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Persistence.Migrations;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogWorkflowTests
{
    [Fact]
    public async Task InitializedPlacementCatalog_KeepsLegacyEntryAvailableUntilExplicitCutover()
    {
        var db = new Mock<IApplicationDbContext>();
        db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var catalog = new CatalogBank { ManagementScope = "CoordinatorShared", Status = "Active",
            Bank = new QuestionBank { Type = BankType.Placement } };
        db.Setup(x => x.CatalogBanks).Returns(new[] { catalog }.AsQueryable().BuildMockDbSet().Object);
        Assert.False(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db.Object, default));
        catalog.LegacyPlacementRetiredAt = DateTimeOffset.UtcNow;
        catalog.LegacyPlacementRetiredBy = 42;
        Assert.True(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db.Object, default));
        catalog.Status = "Suspended";
        Assert.True(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db.Object, default));
        catalog.ManagementScope = "Legacy";
        Assert.False(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db.Object, default));
        catalog.ManagementScope = "CoordinatorShared";
        catalog.Bank.Type = BankType.Practice;
        Assert.False(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db.Object, default));
    }

    [Fact]
    public async Task MissingAuthoringSchema_DoesNotQueryCatalogOrRetireLegacyEntry()
    {
        var db = new Mock<IApplicationDbContext>(MockBehavior.Strict);
        db.Setup(x => x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(false);
        Assert.False(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db.Object, default));
        db.Verify(x => x.CatalogBanks, Times.Never);
    }

    [Theory]
    [InlineData(UserRole.Coordinator,true)]
    [InlineData(UserRole.Admin,false)]
    [InlineData(UserRole.Mentor,false)]
    [InlineData(UserRole.Student,false)]
    [InlineData(UserRole.HopeSchoolRepresentative,false)]
    public void SharedCatalog_OnlyActiveCoordinatorsMayManage(UserRole role,bool allowed)
    {
        var actor=new AuthenticatedActor(42,role,UserStatus.Active);
        if(allowed) CatalogWorkflowPolicy.RequireCoordinator(actor);
        else Assert.Throws<ForbiddenAccessException>(()=>CatalogWorkflowPolicy.RequireCoordinator(actor));
        Assert.Throws<ForbiddenAccessException>(()=>CatalogWorkflowPolicy.RequireCoordinator(actor with{Status=UserStatus.Inactive}));
    }

    [Fact]
    public void Approval_ImmediatelyDerivesUsableEligibilityWithoutPilotStep()
    {
        Assert.Equal("Eligible",CatalogWorkflowPolicy.ApprovalEligibility("Approved"));
        Assert.Equal("Unvalidated",CatalogWorkflowPolicy.ApprovalEligibility("Draft"));
        var version=new QuestionContentVersion { ReviewStatus="Approved",EligibilityStatus="Eligible",IsCurrentForSelection=true };
        Assert.True(CatalogWorkflowPolicy.IsSelectable(version));
        version.DeletedAt=DateTimeOffset.UtcNow;
        Assert.False(CatalogWorkflowPolicy.IsSelectable(version));
    }

    [Theory]
    [InlineData(BankType.Placement)]
    [InlineData(BankType.Practice)]
    public void NewCatalogCarrier_IsNeverAvailableToLegacySelectors(BankType bank)
    {
        var question=CatalogWorkflowPolicy.CreateCarrier(99,bank,6,QuestionType.SingleChoice,42);
        Assert.False(question.IsActive);
        Assert.False(question.AllowPracticeReuse);
        Assert.Empty(question.Options);
        Assert.Equal(bank==BankType.Placement ? QuestionVisibility.PlacementOnly : QuestionVisibility.Private,question.Visibility);
    }

    [Fact]
    public void DuplicateFingerprint_PreservesMeaningAndIgnoresAnswerOrder()
    {
        var first=CatalogWorkflowPolicy.Fingerprint("  She  ____ today. ",["is working","works"],"A short passage.");
        var second=CatalogWorkflowPolicy.Fingerprint("she ____ TODAY.",["works","is working"],"A short passage.");
        Assert.Equal(first,second);
        Assert.NotEqual(first,CatalogWorkflowPolicy.Fingerprint("She does not ____ today.",["is working","works"],"A short passage."));
        Assert.NotEqual(first,CatalogWorkflowPolicy.Fingerprint("She ____ today.",["is working","works"],"A different passage."));
    }

    [Fact]
    public void DraftValidation_RejectsDuplicateOptionKeysButAllowsIncompleteDraftText()
    {
        var validator=new CatalogQuestionInputValidator();
        var input=new CatalogQuestionInput { BankType=BankType.Placement,SkillAreaId=6,SkillCode="Grammar",Options=[new("A","",0,true),new("A","",1,false)] };
        Assert.Contains(validator.Validate(input).Errors,e=>e.PropertyName=="Options");
        var draft=input with{Options=[new("A","",0,false),new("B","",1,false)]};
        Assert.True(validator.Validate(draft).IsValid);
    }

    [Fact]
    public void DraftValidation_NullCollectionsAndNestedObjects_ReturnValidationErrorsInsteadOfThrowing()
    {
        var validator=new CatalogQuestionInputValidator();
        var draft=new CatalogQuestionInput { BankType=BankType.Placement,SkillCode="Grammar",SkillAreaId=6,
            Options=null!,SecondaryObjectiveIds=null!,TopicIds=null!,Explanation=null! };
        var result=validator.Validate(draft);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors,e=>e.PropertyName=="Options");
        Assert.Contains(result.Errors,e=>e.PropertyName=="Explanation");
        Assert.False(validator.Validate(draft with{Options=[null!]}).IsValid);
        Assert.False(new SaveCatalogQuestionValidator().Validate(new SaveCatalogQuestionCommand(null!)).IsValid);
        Assert.False(new SaveCatalogSetValidator().Validate(new SaveCatalogSetCommand(null!)).IsValid);
        Assert.False(new SaveCatalogSetValidator().Validate(new SaveCatalogSetCommand(new(){BankType=BankType.Placement,Stimulus=null!,Questions=[null!]})).IsValid);
    }

    [Fact]
    public void DocumentJobValidation_NullSettingsOrLists_ReturnValidationErrorsInsteadOfThrowing()
    {
        var validator=new StartCatalogDocumentJobValidator();
        Assert.False(validator.Validate(new StartCatalogDocumentJobCommand(BankType.Placement,null!)).IsValid);
        var settings=new CatalogDocumentSettings("GenerateQuestions",null!,null!,null!,1,"",false,"request1");
        var result=validator.Validate(new StartCatalogDocumentJobCommand(BankType.Placement,settings));
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors,e=>e.PropertyName=="Settings.DocumentIds");
        Assert.Contains(result.Errors,e=>e.PropertyName=="Settings.Skills");
        Assert.Contains(result.Errors,e=>e.PropertyName=="Settings.Levels");
    }

    [Fact]
    public void AuthoringMigration_KeepsHistoricalRowsAndMakesDeletionMetadataIndependentOfContent()
    {
        var migration=new AddSharedCatalogAuthoring();
        Assert.DoesNotContain(migration.UpOperations,o=>o is DropTableOperation or DropColumnOperation);
        Assert.Contains(migration.UpOperations.OfType<DropForeignKeyOperation>(),o=>o.Table=="question_version_options" && o.Name.Contains("legacy_option_id"));
        var sql=string.Join('\n',migration.UpOperations.OfType<SqlOperation>().Select(o=>o.Sql));
        Assert.Contains("deleted_at",sql);
        Assert.Contains("pinned OR s.deleted_at IS NULL",sql);
        Assert.DoesNotContain("DELETE FROM",sql,StringComparison.OrdinalIgnoreCase);
        Assert.Throws<NotSupportedException>(()=>migration.DownOperations);
        using var db=new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var option=db.Model.FindEntityType(typeof(QuestionVersionOption))!;
        Assert.DoesNotContain(option.GetForeignKeys(),f=>f.PrincipalEntityType.ClrType==typeof(QuestionOption));
        Assert.NotNull(db.Model.FindEntityType(typeof(ContentQualityCheck)));
    }

    [Fact]
    public async Task Delete_AnotherCoordinatorCanRemoveApprovedContentWithoutDeletingHistory()
    {
        var now=DateTimeOffset.UtcNow;
        var question=new QuestionContentVersion { Id=101,QuestionId=21,BankId=9,CreatedBy=1,
            ReviewStatus="Approved",EligibilityStatus="Eligible",IsCurrentForSelection=true,UpdatedAt=now };
        var set=new QuestionSetVersion { Id=201,BankId=9,SetKey="single:21",ReviewStatus="Approved",CreatedBy=1,UpdatedAt=now,IsCurrentForSelection=true };
        var member=new QuestionSetItem { Id=301,BankId=9,SetVersionId=201,SetVersion=set,QuestionVersionId=101,QuestionVersion=question };
        set.Items.Add(member);
        var db=SetupDb(question,set,member);
        var user=new Mock<ICurrentUserService>();
        user.SetupGet(x=>x.IsAuthenticated).Returns(true); user.SetupGet(x=>x.UserId).Returns("2");
        await new DeleteCatalogEntryHandler(db.Object,user.Object).Handle(new(BankType.Placement,"q-101",now),default);
        Assert.NotNull(question.DeletedAt);Assert.Equal(2,question.DeletedBy);
        Assert.False(question.IsCurrentForSelection);Assert.Equal("Approved",question.ReviewStatus);
        Assert.NotNull(set.DeletedAt);Assert.Single(set.Items);
        db.Verify(x=>x.AssessmentAttempts,Times.Never);
        db.Verify(x=>x.AssessmentResults,Times.Never);
        db.Verify(x=>x.AttemptAnswers,Times.Never);
    }

    [Fact]
    public async Task Delete_StaleRevisionFailsWithoutRemovingContent()
    {
        var now=DateTimeOffset.UtcNow;
        var q=new QuestionContentVersion { Id=101,QuestionId=21,BankId=9,UpdatedAt=now };
        var s=new QuestionSetVersion { Id=201,BankId=9,SetKey="single:21",UpdatedAt=now };
        var i=new QuestionSetItem { SetVersion=s,SetVersionId=s.Id,QuestionVersion=q,QuestionVersionId=q.Id,BankId=9 };s.Items.Add(i);
        var db=SetupDb(q,s,i);var user=new Mock<ICurrentUserService>();
        user.SetupGet(x=>x.IsAuthenticated).Returns(true);user.SetupGet(x=>x.UserId).Returns("2");
        var error=await Assert.ThrowsAsync<ConflictException>(()=>new DeleteCatalogEntryHandler(db.Object,user.Object)
            .Handle(new(BankType.Placement,"q-101",now.AddSeconds(-1)),default));
        Assert.Equal("CATALOG_VERSION_CONFLICT",error.Code);Assert.Null(q.DeletedAt);
        db.Verify(x=>x.SaveChangesAsync(It.IsAny<CancellationToken>()),Times.Never);
    }

    private static Mock<IApplicationDbContext> SetupDb(QuestionContentVersion question,QuestionSetVersion set,QuestionSetItem member)
    {
        var db=new Mock<IApplicationDbContext>();
        db.Setup(x=>x.Users).Returns(new List<User>{new(){Id=2,Role=UserRole.Coordinator,Status=UserStatus.Active}}.AsQueryable().BuildMockDbSet().Object);
        var bank=new QuestionBank {Id=9,Type=BankType.Placement,OwnerId=1};
        db.Setup(x=>x.CatalogBanks).Returns(new List<CatalogBank>{new(){BankId=9,Bank=bank,Status="Active",ManagedBy=1,ManagementScope="CoordinatorShared"}}.AsQueryable().BuildMockDbSet().Object);
        db.Setup(x=>x.QuestionContentVersions).Returns(new List<QuestionContentVersion>{question}.AsQueryable().BuildMockDbSet().Object);
        db.Setup(x=>x.QuestionSetVersions).Returns(new List<QuestionSetVersion>{set}.AsQueryable().BuildMockDbSet().Object);
        db.Setup(x=>x.QuestionSetItems).Returns(new List<QuestionSetItem>{member}.AsQueryable().BuildMockDbSet().Object);
        db.Setup(x=>x.QuestionObjectiveLinks).Returns(new List<QuestionObjectiveLink>().AsQueryable().BuildMockDbSet().Object);
        db.Setup(x=>x.QuestionTopicLinks).Returns(new List<QuestionTopicLink>().AsQueryable().BuildMockDbSet().Object);
        db.Setup(x=>x.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        db.Setup(x=>x.ExecuteCatalogAuthoringAsync(It.IsAny<Func<CancellationToken,Task>>(),It.IsAny<CancellationToken>()))
            .Returns((Func<CancellationToken,Task> action,CancellationToken ct)=>action(ct));
        db.Setup(x=>x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return db;
    }
}
