using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

public sealed record InitializeCatalogsCommand : IRequest;

public sealed class InitializeCatalogsHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<InitializeCatalogsCommand>
{
    public async Task Handle(InitializeCatalogsCommand request, CancellationToken token)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, token);
        await db.ExecuteCatalogAuthoringAsync(async ct =>
        {
            foreach (var type in new[] { BankType.Placement, BankType.Practice })
            {
                if (await db.CatalogBanks.AnyAsync(x => x.ManagementScope == CatalogWorkflowPolicy.SharedScope && x.Bank.Type == type, ct)) continue;
                var bank = new QuestionBank
                {
                    Name = type == BankType.Placement ? "HELIX Placement Question Bank" : "HELIX Self-study Question Bank",
                    Type = type, OwnerId = actor.Id
                };
                db.QuestionBanks.Add(bank);
                await db.SaveChangesAsync(ct);
                db.CatalogBanks.Add(new CatalogBank
                {
                    BankId = bank.Id, Bank = bank, ManagedBy = actor.Id,
                    ManagementScope = CatalogWorkflowPolicy.SharedScope, Status = "Active"
                });
            }
            await db.SaveChangesAsync(ct);
            var skills = await db.SkillAreas.AsNoTracking().ToDictionaryAsync(x => x.Name, x => x.Id, ct);
            var existing = await db.LearningObjectives.ToDictionaryAsync(x => x.Code, ct);
            foreach (var item in CatalogTaxonomyDefaults.Objectives)
            {
                if (existing.ContainsKey(item.Code)) continue;
                if (!skills.TryGetValue(item.Skill, out var skillId))
                    throw new Common.Exceptions.ValidationException("Skill", $"The {item.Skill} skill lookup is missing.");
                var objective = new LearningObjective
                {
                    Code = item.Code, SkillAreaId = skillId, LabelEn = item.En, LabelVi = item.Vi,
                    ParentId = item.Parent is not null && existing.TryGetValue(item.Parent, out var parent) ? parent.Id : null
                };
                db.LearningObjectives.Add(objective);
                await db.SaveChangesAsync(ct);
                existing.Add(item.Code, objective);
            }
            foreach (var item in CatalogTaxonomyDefaults.Topics)
            {
                if (await db.ContentTopics.AnyAsync(x => x.Code == item.Code, ct)) continue;
                db.ContentTopics.Add(new ContentTopic { Code = item.Code, LabelEn = item.En, LabelVi = item.Vi });
            }
            await db.SaveChangesAsync(ct);
        }, token);
    }
}

internal static class CatalogTaxonomyDefaults
{
    internal sealed record Objective(string Code, string Skill, string En, string Vi, string? Parent = null);
    internal sealed record Topic(string Code, string En, string Vi);
    internal static readonly Objective[] Objectives =
    [
        new("GRM-TENSE", "Grammar", "Tenses and aspect", "Thì và thể của động từ"),
        new("GRM-TENSE-PRES", "Grammar", "Present simple and present continuous", "Hiện tại đơn và hiện tại tiếp diễn", "GRM-TENSE"),
        new("GRM-TENSE-PERF", "Grammar", "Present perfect and past simple", "Hiện tại hoàn thành và quá khứ đơn", "GRM-TENSE"),
        new("GRM-COND", "Grammar", "Conditionals and wishes", "Câu điều kiện và câu ước"),
        new("GRM-COND-FIRST", "Grammar", "First conditional", "Câu điều kiện loại một", "GRM-COND"),
        new("GRM-COND-SECOND", "Grammar", "Second and third conditionals", "Câu điều kiện loại hai và loại ba", "GRM-COND"),
        new("GRM-MODAL", "Grammar", "Modal verbs", "Động từ khuyết thiếu"),
        new("GRM-CLAUSE", "Grammar", "Relative and subordinate clauses", "Mệnh đề quan hệ và mệnh đề phụ"),
        new("VOC-MEANING", "Vocabulary", "Word meaning in context", "Nghĩa của từ trong ngữ cảnh"),
        new("VOC-COLLOC", "Vocabulary", "Collocations and phrasal verbs", "Cụm từ kết hợp và cụm động từ"),
        new("VOC-REGISTER", "Vocabulary", "Formal and informal language", "Cách dùng từ theo hoàn cảnh"),
        new("RDG-MAIN", "Reading", "Main idea and purpose", "Ý chính và mục đích bài đọc"),
        new("RDG-DETAIL", "Reading", "Finding specific information", "Đọc tìm thông tin chi tiết"),
        new("RDG-INFER", "Reading", "Inference and writer attitude", "Suy luận và thái độ tác giả"),
        new("LIS-MAIN", "Listening", "Main idea and gist", "Nghe nắm ý chính"),
        new("LIS-DETAIL", "Listening", "Specific information and appointments", "Nghe thông tin cụ thể và lịch hẹn"),
        new("LIS-INTENT", "Listening", "Speaker intent and next action", "Ý định người nói và hành động tiếp theo")
    ];
    internal static readonly Topic[] Topics =
    [
        new("TOP-SCHOOL", "School and campus life", "Trường học và đời sống học đường"),
        new("TOP-DAILY", "Daily routines and family", "Sinh hoạt hằng ngày và gia đình"),
        new("TOP-TRAVEL", "Travel and cultural exchange", "Du lịch và giao lưu văn hóa"),
        new("TOP-TECH", "Digital life and technology", "Đời sống số và công nghệ"),
        new("TOP-WORK", "Work and careers", "Công việc và định hướng nghề nghiệp")
    ];
}
