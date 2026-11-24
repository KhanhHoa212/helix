using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Queries.GetMaterials;
using Helix.API.Controllers;
using Microsoft.AspNetCore.Authorization;
using System.Reflection;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class MaterialOwnershipTests
{
    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task GetMaterials_CoordinatorOrAdmin_GeneralResourceScopeIsAppliedBeforePaging(UserRole role)
    {
        var actor = new User { Id = 50, Role = role, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = 2 };
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var materials = Enumerable.Range(1, 25).Select(id => CreateMaterial(id, 2, 10, skill)).ToList();
        var sessionOnly = CreateMaterial(80, 2, 10, skill);
        sessionOnly.ClassId = null;
        AttachToClass(sessionOnly, classEntity);
        materials.Add(sessionOnly);
        var privateUnlinked = CreateMaterial(81, 2, 10, skill);
        privateUnlinked.ClassId = null;
        materials.Add(privateUnlinked);
        materials.Add(CreateMaterial(82, 2, 11, skill));
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([classEntity]).Object);
        context.SetupGet(x => x.Materials).Returns(MockDbSetFactory.Create(materials).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(x => x.IsAuthenticated).Returns(true);
        current.SetupGet(x => x.UserId).Returns("50");
        var handler = new GetMaterialsQueryHandler(context.Object, current.Object);

        var all = await handler.Handle(new(10), default);
        var general = await handler.Handle(new(10, PageNumber: 2, UnassignedOnly: true), default);

        Assert.Equal(26, all.TotalCount);
        Assert.Equal(25, general.TotalCount);
        Assert.Equal(5, general.Items.Count);
        Assert.All(general.Items, item => Assert.InRange(item.Id, 1, 25));
    }

    [Fact]
    public void GetMaterials_HttpBoundary_AllowsAdminRead()
    {
        var attributes = typeof(MaterialsController).GetMethod(nameof(MaterialsController.GetMaterials))!
            .GetCustomAttributes<AuthorizeAttribute>();
        Assert.Contains(attributes, attribute => attribute.Roles?.Split(',').Contains(Helix.Shared.Constants.Roles.Admin) == true);
    }

    [Fact]
    public void MaterialWrites_HttpBoundary_DoNotAllowAdmin()
    {
        foreach (var name in new[] { nameof(MaterialsController.Create), nameof(MaterialsController.Delete) })
        {
            var attributes = typeof(MaterialsController).GetMethod(name)!.GetCustomAttributes<AuthorizeAttribute>();
            Assert.DoesNotContain(attributes, attribute => attribute.Roles?.Split(',').Contains(Helix.Shared.Constants.Roles.Admin) == true);
        }
    }

    [Fact]
    public void GetMaterials_HttpBoundary_AllowsCoordinatorRead()
    {
        var attributes = typeof(MaterialsController).GetMethod(nameof(MaterialsController.GetMaterials))!
            .GetCustomAttributes<AuthorizeAttribute>();
        Assert.Contains(attributes, attribute => attribute.Roles?.Split(',').Contains(Helix.Shared.Constants.Roles.Coordinator) == true);
    }

    [Fact]
    public async Task GetMaterials_ForMentor_ReturnsAllMaterialsAssignedToRequestedClass()
    {
        // Arrange
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var materials = new List<Material>
        {
            CreateMaterial(7, uploadedBy: mentor.Id, classId: 10, skill),
            CreateMaterial(8, uploadedBy: 9, classId: 10, skill),
            CreateMaterial(9, uploadedBy: mentor.Id, classId: 11, skill)
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Classes)
            .Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.SetupGet(item => item.Materials)
            .Returns(MockDbSetFactory.Create(materials).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var handler = new GetMaterialsQueryHandler(context.Object, currentUser.Object);

        // Act
        var result = await handler.Handle(new GetMaterialsQuery(10), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.All(result.Items, item => Assert.Equal(classEntity.Id, item.ClassId));
        Assert.Contains(result.Items, item => item.Id == 7);
        Assert.Contains(result.Items, item => item.Id == 8);
    }

    [Fact]
    public async Task GetMaterials_ForStudent_DoesNotLeakMaterialsFromAnotherEnrolledClass()
    {
        var student = new User { Id = 3, Role = UserRole.Student, Status = UserStatus.Active };
        var requestedClass = new Class { Id = 10 };
        var otherClass = new Class { Id = 11 };
        var requestedEnrollment = new Enrollment
        {
            Id = 1, StudentId = student.Id, ClassId = requestedClass.Id,
            Status = EnrollmentStatus.Active, Class = requestedClass
        };
        var otherEnrollment = new Enrollment
        {
            Id = 2, StudentId = student.Id, ClassId = otherClass.Id,
            Status = EnrollmentStatus.Active, Class = otherClass
        };
        requestedClass.Enrollments.Add(requestedEnrollment);
        otherClass.Enrollments.Add(otherEnrollment);
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var requestedMaterial = CreateMaterial(7, 2, requestedClass.Id, skill);
        var otherMaterial = CreateMaterial(8, 2, otherClass.Id, skill);
        AttachToClass(requestedMaterial, requestedClass);
        AttachToClass(otherMaterial, otherClass);

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { student }).Object);
        context.SetupGet(item => item.Enrollments)
            .Returns(MockDbSetFactory.Create(new List<Enrollment> { requestedEnrollment, otherEnrollment }).Object);
        context.SetupGet(item => item.Materials)
            .Returns(MockDbSetFactory.Create(new List<Material> { requestedMaterial, otherMaterial }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(student.Id.ToString());

        var result = await new GetMaterialsQueryHandler(context.Object, currentUser.Object)
            .Handle(new GetMaterialsQuery(requestedClass.Id), CancellationToken.None);

        var material = Assert.Single(result.Items);
        Assert.Equal(requestedMaterial.Id, material.Id);
    }

    [Fact]
    public async Task GetMaterials_SearchAndSkill_AreAppliedBeforeCountingAndPaging()
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var materials = Enumerable.Range(1, 25).Select(id => CreateMaterial(id, 2, 10, skill)).ToList();
        // The match is outside the unfiltered first page, and is matched by description.
        materials[0].Description = "Hope School practice";
        materials.Add(CreateMaterial(99, 2, 11, skill));
        materials[^1].Description = "Hope School practice";
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(x => x.Users).Returns(MockDbSetFactory.Create<User>([mentor]).Object);
        context.SetupGet(x => x.Classes).Returns(MockDbSetFactory.Create<Class>([new() { Id = 10, MentorId = 2 }]).Object);
        context.SetupGet(x => x.Materials).Returns(MockDbSetFactory.Create(materials).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(x => x.IsAuthenticated).Returns(true);
        current.SetupGet(x => x.UserId).Returns("2");
        var handler = new GetMaterialsQueryHandler(context.Object, current.Object);

        var result = await handler.Handle(new(10, 1, 20, " HOPE SCHOOL ", 1), default);
        var wrongSkill = await handler.Handle(new(10, 1, 20, "hope", 2), default);

        Assert.Equal(1, result.TotalCount);
        Assert.Equal(1, Assert.Single(result.Items).Id);
        Assert.Equal(0, wrongSkill.TotalCount);
        Assert.Empty(wrongSkill.Items);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void GetMaterials_InvalidSkill_Rejects(int skillId)
    {
        Assert.False(new GetMaterialsQueryValidator().Validate(new GetMaterialsQuery(10, SkillAreaId: skillId)).IsValid);
    }

    private static void AttachToClass(Material material, Class classEntity)
    {
        var session = new Session { Id = classEntity.Id, ClassId = classEntity.Id, Class = classEntity };
        material.SessionMaterials.Add(new SessionMaterial
        {
            SessionId = session.Id,
            Session = session,
            MaterialId = material.Id,
            Material = material
        });
    }

    private static Material CreateMaterial(
        long id,
        long uploadedBy,
        long classId,
        SkillArea skill) =>
        new()
        {
            Id = id,
            Title = $"Material {id}",
            FileType = FileType.Pdf,
            FileUrl = $"materials/{id}.pdf",
            SkillAreaId = skill.Id,
            SkillArea = skill,
            ClassId = classId,
            UploadedBy = uploadedBy
        };
}
