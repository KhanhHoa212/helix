using Helix.Application.Common.Responses;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.QuestionCatalog.Commands;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Enums;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Helix.API.Controllers;

[Authorize(Roles=Roles.Coordinator)]
public sealed class QuestionCatalogController(IMediator mediator) : BaseApiController
{
    [HttpGet("Placement/delivery")]
    public Task<PlacementConfiguration> PlacementConfiguration(CancellationToken ct)=>mediator.Send(new GetPlacementConfigurationQuery(),ct);
    [HttpPost("Placement/delivery/preview")]
    public Task<IReadOnlyList<PlacementCapacity>> PreviewPlacementPolicy(PlacementPolicyInput body,CancellationToken ct)=>
        mediator.Send(new PreviewPlacementPolicyQuery(body),ct);
    [HttpPost("Placement/delivery/publish")]
    public Task<PlacementConfiguration> PublishPlacementPolicy(PublishPlacementPolicyCommand body,CancellationToken ct)=>mediator.Send(body,ct);
    [HttpPost("Placement/delivery/activate")]
    public Task<PlacementConfiguration> ActivatePlacement(ActivatePlacementCommand body,CancellationToken ct)=>mediator.Send(body,ct);
    [HttpPost("initialize")]
    public async Task<IActionResult> Initialize(CancellationToken ct)
    { await mediator.Send(new InitializeCatalogsCommand(),ct); return NoContent(); }

    [HttpGet("lookups")]
    public Task<CatalogLookupDto> Lookups(CancellationToken ct)=>mediator.Send(new GetCatalogLookupsQuery(),ct);

    [HttpGet("{bankType}/summary")]
    public Task<CatalogSummaryDto> Summary(BankType bankType,CancellationToken ct)=>mediator.Send(new GetCatalogSummaryQuery(bankType),ct);

    [HttpGet("{bankType}/entries")]
    public Task<PagedResponse<CatalogEntryDto>> Entries(BankType bankType,[FromQuery] GetCatalogDirectoryQuery query,CancellationToken ct)
        =>mediator.Send(query with{BankType=bankType},ct);

    [HttpGet("{bankType}/entries/{entryId}")]
    public Task<CatalogEntryDto> Entry(BankType bankType,string entryId,CancellationToken ct)
        =>mediator.Send(new GetCatalogEntryQuery(bankType,entryId),ct);

    [HttpGet("{bankType}/entries/{entryId}/draft")]
    public Task<CatalogEntryDto?> DraftSuccessor(BankType bankType,string entryId,CancellationToken ct)
        =>mediator.Send(new GetCatalogDraftSuccessorQuery(bankType,entryId),ct);

    [HttpPost("{bankType}/questions")]
    public Task<CatalogMutationResult> SaveQuestion(BankType bankType,CatalogQuestionInput body,CancellationToken ct)
        =>mediator.Send(new SaveCatalogQuestionCommand(body with{BankType=bankType}),ct);

    public sealed record UpdateDetailLabelBody(string? DetailLabel);
    [HttpPut("{bankType}/questions/{questionId:long}/detail-label")]
    public Task<CatalogQuestionDetailLabelResult> UpdateDetailLabel(BankType bankType,long questionId,UpdateDetailLabelBody body,CancellationToken ct)
        =>mediator.Send(new UpdateQuestionDetailLabelCommand(bankType,questionId,body.DetailLabel),ct);

    public sealed record ResolvedReports(int Resolved);
    /// <summary>Closes the open self-study reports of one question version.</summary>
    [HttpPost("{bankType}/questions/{questionVersionId:long}/student-reports/resolve")]
    public async Task<ResolvedReports> ResolveStudentReports(BankType bankType,long questionVersionId,CancellationToken ct)
        =>new(await mediator.Send(new ResolveStudentReportsCommand(bankType,questionVersionId),ct));

    [HttpPost("{bankType}/sets")]
    public Task<CatalogMutationResult> SaveSet(BankType bankType,CatalogSetInput body,CancellationToken ct)
        =>mediator.Send(new SaveCatalogSetCommand(body with{BankType=bankType}),ct);

    [HttpPost("{bankType}/entries/{entryId}/checks")]
    public Task<CatalogCheckDto> Check(BankType bankType,string entryId,CancellationToken ct)
        =>mediator.Send(new CheckCatalogEntryCommand(bankType,entryId),ct);

    public sealed record CheckBatchBody(IReadOnlyList<string>? EntryIds);
    [HttpPost("{bankType}/entries/checks-batch")]
    public Task<IReadOnlyDictionary<string,CatalogCheckDto>> CheckBatch(BankType bankType,CheckBatchBody body,CancellationToken ct)
        =>mediator.Send(new CheckCatalogEntriesBatchCommand(bankType,body.EntryIds ?? []),ct);

    public sealed record ApproveBody(DateTimeOffset ExpectedUpdatedAt,long QualityCheckId,string? ReviewComment,bool SkipAiCheck=false);
    [HttpPost("{bankType}/entries/{entryId}/approve")]
    public Task<CatalogMutationResult> Approve(BankType bankType,string entryId,ApproveBody body,CancellationToken ct)
        =>mediator.Send(new ApproveCatalogEntryCommand(bankType,entryId,body.ExpectedUpdatedAt,body.QualityCheckId,body.ReviewComment,body.SkipAiCheck),ct);

    public sealed record ApproveBatchBody(IReadOnlyList<CatalogApprovalItem>? Items);
    [HttpPost("{bankType}/entries/approve-batch")]
    public Task<IReadOnlyList<CatalogApprovalOutcome>> ApproveBatch(BankType bankType,ApproveBatchBody body,CancellationToken ct)
        =>mediator.Send(new ApproveCatalogEntriesBatchCommand(bankType,body.Items ?? []),ct);

    public sealed record DeleteBody(DateTimeOffset ExpectedUpdatedAt);
    [HttpPost("{bankType}/assets/audio")]
    [RequestSizeLimit(12*1024*1024)]
    [Consumes("multipart/form-data")]
    public async Task<CatalogAssetDto> UploadAudio(BankType bankType,IFormFile file,CancellationToken ct)
    {
        await using var stream=file.OpenReadStream();
        return await mediator.Send(new UploadCatalogAudioCommand(bankType,stream,file.FileName,file.Length),ct);
    }

    [HttpGet("{bankType}/assets/access")]
    public Task<CatalogAssetAccessDto> AssetAccess(BankType bankType,[FromQuery] string storageKey,CancellationToken ct)
        =>mediator.Send(new GetCatalogAssetAccessQuery(bankType,storageKey),ct);

    [HttpDelete("{bankType}/entries/{entryId}")]
    public async Task<IActionResult> Delete(BankType bankType,string entryId,DeleteBody body,CancellationToken ct)
    { await mediator.Send(new DeleteCatalogEntryCommand(bankType,entryId,body.ExpectedUpdatedAt),ct); return NoContent(); }

    public sealed record DeleteBatchBody(IReadOnlyList<CatalogDeleteItem>? Items);
    [HttpPost("{bankType}/entries/delete-batch")]
    public Task<CatalogBatchDeleteResult> DeleteBatch(BankType bankType,DeleteBatchBody body,CancellationToken ct)
        =>mediator.Send(new DeleteCatalogEntriesBatchCommand(bankType,body.Items ?? []),ct);

    public sealed record DeleteAllDraftsBody(string? SkillCode=null);
    [HttpPost("{bankType}/drafts/delete-all")]
    public Task<CatalogBatchDeleteResult> DeleteAllDrafts(BankType bankType,DeleteAllDraftsBody? body,CancellationToken ct)
        =>mediator.Send(new DeleteAllCatalogDraftsCommand(bankType,body?.SkillCode),ct);
    [HttpPost("{bankType}/documents")]
    [RequestSizeLimit(22*1024*1024)]
    [Consumes("multipart/form-data")]
    public async Task<CatalogDocumentDto> UploadDocument(BankType bankType,IFormFile file,CancellationToken ct)
    {
        await using var stream=file.OpenReadStream();
        return await mediator.Send(new UploadCatalogDocumentCommand(bankType,stream,file.FileName,file.Length),ct);
    }

    [HttpGet("{bankType}/document-jobs")]
    public Task<PagedResponse<CatalogDocumentJobSummary>> DocumentJobs(BankType bankType,[FromQuery] int pageNumber=1,[FromQuery] int pageSize=10,CancellationToken ct=default)
        =>mediator.Send(new GetCatalogDocumentJobsQuery(bankType,pageNumber,pageSize),ct);

    [HttpPost("{bankType}/document-jobs")]
    public Task<CatalogDocumentJobDto> StartDocumentJob(BankType bankType,CatalogDocumentSettings body,CancellationToken ct)
        =>mediator.Send(new StartCatalogDocumentJobCommand(bankType,body),ct);

    [HttpGet("{bankType}/document-jobs/{id:long}")]
    public Task<CatalogDocumentJobDto> DocumentJob(BankType bankType,long id,CancellationToken ct)
        =>mediator.Send(new GetCatalogDocumentJobQuery(bankType,id),ct);

    [HttpPost("{bankType}/document-jobs/{id:long}/run")]
    public Task<CatalogDocumentJobDto> RunDocumentJob(BankType bankType,long id,CancellationToken ct,[FromQuery] int? expectedCompletedBatches=null)
        =>mediator.Send(new RunCatalogDocumentJobCommand(bankType,id,expectedCompletedBatches),ct);

    [HttpPost("{bankType}/document-jobs/{id:long}/complete")]
    public Task<CatalogDocumentJobDto> CompleteDocumentJob(BankType bankType,long id,CancellationToken ct)
        =>mediator.Send(new CompleteCatalogDocumentJobCommand(bankType,id),ct);

    [HttpPost("{bankType}/document-jobs/{id:long}/cancel")]
    public async Task<IActionResult> CancelDocumentJob(BankType bankType,long id,CancellationToken ct)
    { await mediator.Send(new CancelCatalogDocumentJobCommand(bankType,id),ct); return NoContent(); }

    public sealed record SaveProposalBody(CatalogQuestionInput? Question,CatalogSetInput? Set);
    public sealed record SaveProposalDraftsBody(IReadOnlyList<CatalogProposalSaveItem>? Items);
    [HttpDelete("{bankType}/document-jobs/{id:long}/proposals/{proposalId}")]
    public async Task<IActionResult> DiscardDocumentProposal(BankType bankType,long id,string proposalId,CancellationToken ct)
    { await mediator.Send(new DiscardCatalogDocumentProposalCommand(bankType,id,proposalId),ct); return NoContent(); }
    [HttpPost("{bankType}/document-jobs/{id:long}/proposals/{proposalId}/draft")]
    public Task<CatalogEntryDto> SaveDocumentProposal(BankType bankType,long id,string proposalId,SaveProposalBody body,CancellationToken ct)
        =>mediator.Send(new SaveCatalogDocumentProposalCommand(bankType,id,proposalId,body.Question,body.Set),ct);
    // Saves several proposals of one job in one request (all or nothing); the single endpoint above stays for retries.
    [HttpPost("{bankType}/document-jobs/{id:long}/proposals/drafts")]
    public Task<IReadOnlyList<CatalogProposalSaveResult>> SaveDocumentProposalDrafts(BankType bankType,long id,SaveProposalDraftsBody body,CancellationToken ct)
        =>mediator.Send(new SaveCatalogDocumentProposalsBatchCommand(bankType,id,body.Items ?? []),ct);

}
