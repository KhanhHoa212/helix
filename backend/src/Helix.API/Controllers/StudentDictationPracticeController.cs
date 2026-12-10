using Helix.Application.Features.DictationPractice.Commands.CreateCustomPracticeDeck;
using Helix.Application.Features.DictationPractice.Commands.GenerateAiPracticeQuest;
using Helix.Application.Features.DictationPractice.Commands.SubmitDictationAttempt;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Queries.GetDictationHistory;
using Helix.Application.Features.DictationPractice.Queries.GetPracticeStageDetail;
using Helix.Application.Features.DictationPractice.Queries.GetPracticeStages;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[ApiController]
[Route("api/student/dictation-practice")]
[Authorize(Roles = Roles.Student)]
public sealed class StudentDictationPracticeController : ControllerBase
{
    private readonly ISender _sender;

    public StudentDictationPracticeController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet("stages")]
    public async Task<IActionResult> GetStages(
        [FromQuery] string? cefrLevel = null,
        [FromQuery] string? category = null,
        [FromQuery] string? source = null,
        [FromQuery] string? search = null,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 12,
        [FromQuery] string? gradeBand = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(
            new GetPracticeStagesQuery(cefrLevel, category, source, search, pageNumber, pageSize, gradeBand),
            cancellationToken);
        return Ok(result);
    }

    [HttpGet("stages/{deckId:long}")]
    public async Task<IActionResult> GetStageDetail(
        long deckId,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(new GetPracticeStageDetailQuery(deckId), cancellationToken);
        return Ok(result);
    }

    [HttpGet("history")]
    public async Task<IActionResult> GetHistory(
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? gameMode = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _sender.Send(
            new GetDictationHistoryQuery(pageNumber, pageSize, gameMode),
            cancellationToken);
        return Ok(result);
    }

    [HttpPost("generate-quest")]
    public async Task<IActionResult> GenerateQuest(
        [FromBody] GenerateAiPracticeQuestRequest request,
        CancellationToken cancellationToken = default)
    {
        var command = new GenerateAiPracticeQuestCommand(
            Topic: request.Topic ?? string.Empty,
            CefrLevel: request.CefrLevel ?? "A2",
            Category: request.Category ?? "DailyLife",
            SentenceCount: request.SentenceCount ?? 6);
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("custom-decks")]
    public async Task<IActionResult> CreateCustomDeck(
        [FromBody] CreateCustomPracticeDeckRequest request,
        CancellationToken cancellationToken = default)
    {
        var command = new CreateCustomPracticeDeckCommand(
            Title: request.Title ?? string.Empty,
            CefrLevel: request.CefrLevel ?? "B1",
            Items: request.Items ?? []);
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }

    [HttpPost("attempts")]
    public async Task<IActionResult> SubmitAttempt(
        [FromBody] SubmitDictationAttemptRequest request,
        CancellationToken cancellationToken = default)
    {
        var command = new SubmitDictationAttemptCommand(
            DeckId: request.DeckId,
            GameMode: request.GameMode ?? "ListenAndType",
            PlayStyle: request.PlayStyle ?? "Challenge",
            BlankStrategy: request.BlankStrategy ?? "QuickFill",
            DurationSeconds: request.DurationSeconds,
            HintsUsedCount: request.HintsUsedCount,
            HeartsRemaining: request.HeartsRemaining,
            IsCompleted: request.IsCompleted,
            Items: request.Items ?? []);
        var result = await _sender.Send(command, cancellationToken);
        return Ok(result);
    }
}

public sealed record GenerateAiPracticeQuestRequest(
    string? Topic,
    string? CefrLevel,
    string? Category,
    int? SentenceCount);

public sealed record CreateCustomPracticeDeckRequest(
    string? Title,
    string? CefrLevel,
    IReadOnlyList<CustomDeckItemInput>? Items);

public sealed record SubmitDictationAttemptRequest(
    long DeckId,
    string? GameMode,
    string? PlayStyle,
    string? BlankStrategy,
    int DurationSeconds,
    int HintsUsedCount,
    int HeartsRemaining,
    bool IsCompleted,
    IReadOnlyList<SubmitDictationItemInput>? Items);
