using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantModelTests
{
    private static ApplicationDbContext CreateDb() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);

    [Fact]
    public void Model_MapsAssistantTablesColumnsAndKeys()
    {
        using var db = CreateDb();
        var conversation = db.Model.FindEntityType(typeof(AssistantConversation))!;
        Assert.Equal("assistant_conversations", conversation.GetTableName());
        Assert.Equal("conversation_id", conversation.FindProperty("Id")!.GetColumnName());
        Assert.Equal("jsonb", conversation.FindProperty("CurrentDraftJson")!.GetColumnType());
        Assert.True(conversation.FindProperty("UpdatedAt")!.IsConcurrencyToken);
        Assert.Equal(DeleteBehavior.SetNull, conversation.GetForeignKeys()
            .Single(fk => fk.PrincipalEntityType.ClrType == typeof(Class)).DeleteBehavior);
        Assert.Equal(DeleteBehavior.Restrict, conversation.GetForeignKeys()
            .Single(fk => fk.PrincipalEntityType.ClrType == typeof(User)).DeleteBehavior);

        var message = db.Model.FindEntityType(typeof(AssistantMessage))!;
        Assert.Equal("assistant_messages", message.GetTableName());
        Assert.Equal("message_id", message.FindProperty("Id")!.GetColumnName());
        Assert.Equal("jsonb", message.FindProperty("PayloadJson")!.GetColumnType());
        Assert.Contains(message.GetIndexes(), i => i.IsUnique && i.Properties.Single().Name == "ClientMessageId");
        Assert.Equal(DeleteBehavior.Cascade, message.GetForeignKeys().Single().DeleteBehavior);
    }

    [Fact]
    public void Model_MapsCreatedProgramAndCourseWithSetNull()
    {
        using var db = CreateDb();
        var conversation = db.Model.FindEntityType(typeof(AssistantConversation))!;
        var program = conversation.GetForeignKeys().Single(fk => fk.PrincipalEntityType.ClrType == typeof(Helix.Domain.Entities.Program));
        var course = conversation.GetForeignKeys().Single(fk => fk.PrincipalEntityType.ClrType == typeof(Course));
        Assert.Equal(DeleteBehavior.SetNull, program.DeleteBehavior);
        Assert.Equal(DeleteBehavior.SetNull, course.DeleteBehavior);
        Assert.Equal("created_program_id", conversation.FindProperty("CreatedProgramId")!.GetColumnName());
        Assert.Equal("created_course_id", conversation.FindProperty("CreatedCourseId")!.GetColumnName());
        Assert.Contains(conversation.GetIndexes(), i => i.GetDatabaseName() == "idx_assistant_conversations_created_program");
        Assert.Contains(conversation.GetIndexes(), i => i.GetDatabaseName() == "idx_assistant_conversations_created_course");
    }

    [Fact]
    public void Model_KindConstraintAllowsProgramAndCourseCreated()
    {
        using var db = CreateDb();
        var design = Microsoft.EntityFrameworkCore.Infrastructure.AccessorExtensions.GetService<Microsoft.EntityFrameworkCore.Metadata.IDesignTimeModel>(db).Model;
        var sql = design.FindEntityType(typeof(AssistantMessage))!.GetCheckConstraints()
            .Single(c => c.Name == "ck_assistant_messages_kind").Sql;
        Assert.Contains("'program_created'", sql);
        Assert.Contains("'course_created'", sql);
        var kind = db.Model.FindEntityType(typeof(AssistantMessage))!.FindProperty("Kind")!.GetValueConverter()!;
        Assert.Equal("program_created", kind.ConvertToProvider(Helix.Domain.Enums.AssistantMessageKind.ProgramCreated));
        Assert.Equal("course_created", kind.ConvertToProvider(Helix.Domain.Enums.AssistantMessageKind.CourseCreated));
    }

    [Fact]
    public void Model_MapsCreatedAtColumns()
    {
        using var db = CreateDb();
        var conversation = db.Model.FindEntityType(typeof(AssistantConversation))!;
        Assert.Equal("program_created_at", conversation.FindProperty("ProgramCreatedAt")!.GetColumnName());
        Assert.Equal("course_created_at", conversation.FindProperty("CourseCreatedAt")!.GetColumnName());
        Assert.Equal("class_created_at", conversation.FindProperty("ClassCreatedAt")!.GetColumnName());
        Assert.True(conversation.FindProperty("ProgramCreatedAt")!.IsNullable);
        Assert.True(conversation.FindProperty("CourseCreatedAt")!.IsNullable);
        Assert.True(conversation.FindProperty("ClassCreatedAt")!.IsNullable);
    }

    [Fact]
    public void Model_StoresAssistantEnumsAsSnakeCaseStrings()
    {
        using var db = CreateDb();
        var message = db.Model.FindEntityType(typeof(AssistantMessage))!;
        var kind = message.FindProperty("Kind")!.GetValueConverter()!;
        Assert.Equal("draft_edit", kind.ConvertToProvider(Helix.Domain.Enums.AssistantMessageKind.DraftEdit));
        Assert.Equal("class_created", kind.ConvertToProvider(Helix.Domain.Enums.AssistantMessageKind.ClassCreated));
        Assert.Equal(Helix.Domain.Enums.AssistantMessageKind.DraftEdit, kind.ConvertFromProvider("draft_edit"));
        var status = db.Model.FindEntityType(typeof(AssistantConversation))!.FindProperty("Status")!.GetValueConverter()!;
        Assert.Equal("drafting", status.ConvertToProvider(Helix.Domain.Enums.AssistantConversationStatus.Drafting));
    }
}
