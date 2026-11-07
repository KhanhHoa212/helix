using Helix.Application.Features.Assessments.Commands.AddQuestion;
using Helix.Application.Features.Assessments.Commands.ArchiveAssessment;
using Helix.Application.Features.Assessments.Commands.CreateAssessment;
using Helix.Application.Features.Assessments.Commands.CreateBank;
using Helix.Application.Features.Assessments.Commands.DeactivateQuestion;
using Helix.Application.Features.Assessments.Commands.DeleteAssessment;
using Helix.Application.Features.Assessments.Commands.GeneratePractice;
using Helix.Application.Features.Assessments.Commands.PublishAssessment;
using Helix.Application.Features.Assessments.Commands.ReorderAssessmentQuestions;
using Helix.Application.Features.Assessments.Commands.SaveAnswers;
using Helix.Application.Features.Assessments.Commands.StartAttempt;
using Helix.Application.Features.Assessments.Commands.SubmitAttempt;
using Helix.Application.Features.Assessments.Commands.SubmitStage;
using Helix.Application.Features.Assessments.Commands.UpdateAssessment;
using Helix.Application.Features.Assessments.Commands.UpdateQuestion;
using Helix.Application.Features.Assessments.Queries.GetActiveAssessments;
using Helix.Application.Features.Assessments.Queries.GetAssessmentDetail;
using Helix.Application.Features.Assessments.Queries.GetAssessments;
using Helix.Application.Features.Assessments.Queries.GetBanks;
using Helix.Application.Features.Assessments.Queries.GetAttemptQuestions;
using Helix.Application.Features.Assessments.Queries.GetAttemptResult;
using Helix.Application.Features.Assessments.Queries.GetAttemptStage;
using Helix.Application.Features.Assessments.Queries.GetQuestionAudioUrl;
using Helix.Application.Features.Assessments.Queries.GetMyResults;
using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;
using Helix.Application.Features.Assessments.Queries.GetStudentLatestResult;
using Helix.Application.Features.Assessments.Queries.GetStudentPlacementHistory;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize]
public class AssessmentsController : BaseApiController
{
    private readonly IMediator _mediator;

    public AssessmentsController(IMediator mediator)
    {
        _mediator = mediator;
    }

    [HttpPost]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
    public async Task<IActionResult> Create([FromBody] CreateAssessmentCommand command, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(command, cancellationToken));

    [HttpGet("banks")]
    public async Task<IActionResult> GetBanks([FromQuery] BankType? type, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetBanksQuery(type), cancellationToken));

    [HttpPost("banks")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> CreateBank([FromBody] CreateBankCommand command, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(command, cancellationToken));

    [HttpGet]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> GetAssessments([FromQuery] GetAssessmentsQuery query, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(query, cancellationToken));

    [HttpGet("active")]
    public async Task<IActionResult> GetActive(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetActiveAssessmentsQuery(), cancellationToken));

    [HttpGet("{assessmentId:long}")]
    public async Task<IActionResult> GetDetail(long assessmentId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAssessmentDetailQuery(assessmentId), cancellationToken));

    [HttpPut("{assessmentId:long}")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> Update(long assessmentId, [FromBody] UpdateAssessmentRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateAssessmentCommand(
            assessmentId, request.Title, request.Description, request.TimeLimitMinutes,
            request.ElementaryThreshold, request.IntermediateThreshold,
            request.IsStaged, request.BranchThreshold,
            request.Deadline, request.ExpectedUpdatedAt), cancellationToken));

    [HttpPost("{assessmentId:long}/publish")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> Publish(long assessmentId, [FromBody] AssessmentStatusRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new PublishAssessmentCommand(assessmentId, request.ExpectedUpdatedAt), cancellationToken));

    [HttpPost("{assessmentId:long}/archive")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> Archive(long assessmentId, [FromBody] AssessmentStatusRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new ArchiveAssessmentCommand(assessmentId, request.ExpectedUpdatedAt), cancellationToken));

    [HttpDelete("{assessmentId:long}")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Admin)]
    public async Task<IActionResult> Delete(long assessmentId, CancellationToken cancellationToken)
    {
        await _mediator.Send(new DeleteAssessmentCommand(assessmentId), cancellationToken);
        return NoContent();
    }

    [HttpPost("{assessmentId:long}/questions")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> AddQuestion(long assessmentId, [FromBody] AddQuestionRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new AddQuestionCommand(
            assessmentId, request.SkillAreaId, request.Level, request.Type, request.Content,
            request.Points, request.Visibility, request.AllowPracticeReuse,
            request.Stage, request.AudioStorageKey, request.AudioTranscript, request.AllowedPlays,
            request.Options.Select(o => new QuestionOptionInput(o.Content, o.IsCorrect)).ToList()), cancellationToken));

    [HttpPut("questions/{questionId:long}")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> UpdateQuestion(long questionId, [FromBody] UpdateQuestionRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateQuestionCommand(
            questionId, request.Content, request.Points, request.Type, request.AllowPracticeReuse,
            request.AudioStorageKey, request.AudioTranscript, request.AllowedPlays,
            request.Options.Select(o => new UpdateQuestionOptionInput(o.OptionId, o.Content, o.IsCorrect)).ToList(),
            request.ExpectedUpdatedAt), cancellationToken));

    [HttpPost("questions/{questionId:long}/deactivate")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> DeactivateQuestion(long questionId, [FromBody] QuestionStatusRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new DeactivateQuestionCommand(questionId, request.ExpectedUpdatedAt), cancellationToken));

    [HttpPost("{assessmentId:long}/questions/reorder")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> ReorderQuestions(long assessmentId, [FromBody] ReorderQuestionsRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new ReorderAssessmentQuestionsCommand(
            assessmentId, request.QuestionIds, request.ExpectedUpdatedAt), cancellationToken));

    [HttpPost("practice/generate")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> GeneratePractice([FromBody] GeneratePracticeCommand command, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(command, cancellationToken));

    [HttpPost("{assessmentId:long}/start")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> StartAttempt(long assessmentId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new StartAttemptCommand(assessmentId), cancellationToken));

    [HttpGet("attempts/{attemptId:long}/questions")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> GetAttemptQuestions(long attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAttemptQuestionsQuery(attemptId), cancellationToken));

    [HttpPost("attempts/{attemptId:long}/answers")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> SaveAnswers(long attemptId, [FromBody] SaveAnswersRequest request, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new SaveAnswersCommand(
            attemptId, request.Answers.Select(a => new AnswerInput(a.QuestionId, a.SelectedOptionIds)).ToList()), cancellationToken));

    [HttpPost("attempts/{attemptId:long}/submit")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> SubmitAttempt(long attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new SubmitAttemptCommand(attemptId), cancellationToken));

    [HttpGet("attempts/{attemptId:long}/stage")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> GetAttemptStage(long attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAttemptStageQuery(attemptId), cancellationToken));

    [HttpPost("attempts/{attemptId:long}/stage/submit")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> SubmitStage(long attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new SubmitStageCommand(attemptId), cancellationToken));

    [HttpGet("questions/{questionId:long}/audio-url")]
    public async Task<IActionResult> GetQuestionAudioUrl(
        long questionId, [FromQuery] long? attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetQuestionAudioUrlQuery(questionId, attemptId), cancellationToken));

    [HttpGet("attempts/{attemptId:long}/result")]
    public async Task<IActionResult> GetAttemptResult(long attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetAttemptResultQuery(attemptId), cancellationToken));

    [HttpGet("results/me")]
    [Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> GetMyResults(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetMyResultsQuery(), cancellationToken));

    [HttpGet("students/{studentId:long}/latest-result")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> GetStudentLatestResult(long studentId, [FromQuery] long? attemptId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetStudentLatestResultQuery(studentId, attemptId), cancellationToken));

    [HttpGet("placement-overview")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> GetPlacementOverview(
        [FromQuery] CourseLevel? level,
        [FromQuery] string? search,
        [FromQuery] PlacementProgressStatus? status,
        [FromQuery] long? programId,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] bool? hasResult = null,
        CancellationToken cancellationToken = default) =>
        Ok(await _mediator.Send(new GetPlacementOverviewQuery(level, search, status, pageNumber, pageSize, programId, hasResult), cancellationToken));

    [HttpGet("students/{studentId:long}/placement-history")]
    [Authorize(Roles = Roles.Coordinator + "," + Roles.Mentor)]
    public async Task<IActionResult> GetStudentPlacementHistory(long studentId, [FromQuery] long? programId, CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetStudentPlacementHistoryQuery(studentId, programId), cancellationToken));
}

public record AssessmentStatusRequest(DateTimeOffset ExpectedUpdatedAt);

public record UpdateAssessmentRequest(
    string Title,
    string? Description,
    int TimeLimitMinutes,
    decimal ElementaryThreshold,
    decimal IntermediateThreshold,
    bool IsStaged,
    decimal BranchThreshold,
    DateTimeOffset? Deadline,
    DateTimeOffset ExpectedUpdatedAt);

public record AddQuestionRequest(
    int SkillAreaId,
    Helix.Domain.Enums.CourseLevel Level,
    Helix.Domain.Enums.QuestionType Type,
    string Content,
    decimal Points,
    Helix.Domain.Enums.QuestionVisibility Visibility,
    bool AllowPracticeReuse,
    short Stage,
    string? AudioStorageKey,
    string? AudioTranscript,
    int AllowedPlays,
    IReadOnlyList<AddQuestionOptionRequest> Options);

public record AddQuestionOptionRequest(string Content, bool IsCorrect);

public record UpdateQuestionRequest(
    string Content,
    decimal Points,
    Helix.Domain.Enums.QuestionType Type,
    bool AllowPracticeReuse,
    string? AudioStorageKey,
    string? AudioTranscript,
    int AllowedPlays,
    IReadOnlyList<UpdateQuestionOptionRequest> Options,
    DateTimeOffset ExpectedUpdatedAt);

public record UpdateQuestionOptionRequest(long? OptionId, string Content, bool IsCorrect);

public record QuestionStatusRequest(DateTimeOffset ExpectedUpdatedAt);

public record ReorderQuestionsRequest(IReadOnlyList<long> QuestionIds, DateTimeOffset ExpectedUpdatedAt);

public record SaveAnswersRequest(IReadOnlyList<SaveAnswerItem> Answers);

public record SaveAnswerItem(long QuestionId, IReadOnlyList<long> SelectedOptionIds);
