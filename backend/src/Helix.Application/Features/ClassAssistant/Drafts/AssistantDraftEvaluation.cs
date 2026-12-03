using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;

namespace Helix.Application.Features.ClassAssistant.Drafts;

/// <summary>
/// Picks the evaluator of the step the draft is on. Class drafts keep using <see cref="ClassAssistantDraftEvaluator"/>.
/// A <paramref name="catalog"/> shares one turn's database reads; without it every evaluator loads what it needs.
/// </summary>
public static class AssistantDraftEvaluation
{
    public static Task<DraftEvaluation> EvaluateAsync(IApplicationDbContext context, IDateTimeService clock,
        ClassAssistantDraft draft, string language, CancellationToken ct, AssistantCatalog? catalog = null) =>
        draft.BundleToClass
            ? new BundleDraftEvaluator(context, clock).EvaluateAsync(draft, language, ct, catalog)
            : draft.Target switch
            {
                DraftTarget.Program => new ProgramDraftEvaluator(context).EvaluateAsync(draft, language, ct, catalog),
                DraftTarget.Course => new CourseDraftEvaluator(context).EvaluateAsync(draft, language, ct, catalog),
                _ => new ClassAssistantDraftEvaluator(context, clock).EvaluateAsync(draft, language, ct, catalog)
            };
}
