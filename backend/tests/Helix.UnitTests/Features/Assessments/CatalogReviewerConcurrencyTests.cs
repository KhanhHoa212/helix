using System.Diagnostics;
using System.Net;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Features.Assessments;

// A quality check of more than eight questions is split into batches of eight, and every batch needs two model calls in a
// row. The batches are independent, so they run a few at a time; the findings and the failure rules stay as they were.
public sealed class CatalogReviewerConcurrencyTests
{
    private static CatalogReviewQuestion Question(long id) =>
        new(id, $"Question {id}", "Grammar", "A2", [new("A", "yes"), new("B", "no")], ["A"], "Because.", null);

    private static CatalogReviewQuestion[] Questions(int count) => Enumerable.Range(1, count).Select(i => Question(i)).ToArray();

    private static CatalogAiCheckResult Done(params string[] codes) =>
        new("Succeeded", "m", "p", codes.Select(c => new CatalogQualityFinding(c, "warning", "x", null, null)).ToArray());

    private sealed class Probe
    {
        private int active;
        public int MaxActive { get; private set; }
        public List<long> FirstIds { get; } = [];

        public async Task<CatalogAiCheckResult> RunAsync(IReadOnlyList<CatalogReviewQuestion> batch, CancellationToken ct,
            int delayMs, Func<int, CatalogAiCheckResult> result)
        {
            var now = Interlocked.Increment(ref active);
            lock (FirstIds) { MaxActive = Math.Max(MaxActive, now); FirstIds.Add(batch[0].Id); }
            try
            {
                await Task.Delay(delayMs, ct);
                return result((int)((batch[0].Id - 1) / 8));
            }
            finally { Interlocked.Decrement(ref active); }
        }
    }

    [Fact]
    public async Task Batches_RunAtTheSameTime_ButNoMoreThanTheConcurrency()
    {
        var probe = new Probe();

        var result = await CatalogReviewerContent.ReviewInBatchesAsync(Questions(40), 3, "m", "p",
            (batch, ct) => probe.RunAsync(batch, ct, 200, _ => Done()), default);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.Equal(3, probe.MaxActive);
    }

    [Fact]
    public async Task ConcurrencyOne_KeepsTheBatchesStrictlyInOrder()
    {
        var probe = new Probe();

        await CatalogReviewerContent.ReviewInBatchesAsync(Questions(24), 1, "m", "p",
            (batch, ct) => probe.RunAsync(batch, ct, 30, _ => Done()), default);

        Assert.Equal(1, probe.MaxActive);
        Assert.Equal([1L, 9L, 17L], probe.FirstIds);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-4)]
    [InlineData(100)]
    public async Task AnOutOfRangeConcurrency_IsClamped(int configured)
    {
        var probe = new Probe();

        var result = await CatalogReviewerContent.ReviewInBatchesAsync(Questions(80), configured, "m", "p",
            (batch, ct) => probe.RunAsync(batch, ct, 40, _ => Done()), default);

        Assert.Equal("Succeeded", result.ExecutionStatus);
        Assert.InRange(probe.MaxActive, 1, 8);
    }

    [Fact]
    public async Task Findings_AreReturnedInBatchOrder_EvenWhenALaterBatchFinishesFirst()
    {
        var probe = new Probe();
        long delay(long firstId) => firstId == 1 ? 250 : 10; // the first batch is the slowest

        var result = await CatalogReviewerContent.ReviewInBatchesAsync(Questions(24), 3, "m", "p",
            async (batch, ct) => await probe.RunAsync(batch, ct, (int)delay(batch[0].Id), index => Done($"BATCH_{index}")), default);

        Assert.Equal(["BATCH_0", "BATCH_1", "BATCH_2"], result.Findings.Select(f => f.Code));
        Assert.Equal("m", result.Model);
        Assert.Equal("p", result.PromptVersion);
    }

    [Fact]
    public async Task TheFirstFailingBatchInOrderIsReported_AndTheOthersAreNotLeftRunning()
    {
        var finished = 0;
        var clock = Stopwatch.StartNew();
        var result = await CatalogReviewerContent.ReviewInBatchesAsync(Questions(24), 3, "m", "p", async (batch, ct) =>
        {
            var index = (int)((batch[0].Id - 1) / 8);
            if (index == 1) return new CatalogAiCheckResult("Failed", "m", "p", [], "CATALOG_AI_TIMEOUT");
            await Task.Delay(2000, ct); // cancelled when batch 1 fails, so it never completes
            Interlocked.Increment(ref finished);
            return Done($"BATCH_{index}");
        }, default);

        Assert.Equal("Failed", result.ExecutionStatus);
        Assert.Equal("CATALOG_AI_TIMEOUT", result.ErrorCode);
        Assert.Equal(0, finished); // the other batches were abandoned instead of burning more model calls
        Assert.True(clock.ElapsedMilliseconds < 1900, $"the failure should end the check at once, took {clock.ElapsedMilliseconds} ms");
    }

    [Fact]
    public async Task WhenTheCallerGivesUp_TheCancellationReachesTheCaller()
    {
        using var caller = new CancellationTokenSource();
        var probe = new Probe();

        var run = CatalogReviewerContent.ReviewInBatchesAsync(Questions(24), 3, "m", "p",
            (batch, ct) => probe.RunAsync(batch, ct, 5000, _ => Done()), caller.Token);
        await Task.Delay(100);
        caller.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => run);
    }

    [Fact]
    public async Task OneBatchOrFewer_GoesStraightThrough()
    {
        var calls = 0;

        var result = await CatalogReviewerContent.ReviewInBatchesAsync(Questions(8), 3, "m", "p",
            (batch, ct) => { calls++; Assert.Equal(8, batch.Count); return Task.FromResult(Done("ONLY")); }, default);

        Assert.Equal(1, calls);
        Assert.Equal(["ONLY"], result.Findings.Select(f => f.Code));
    }

    // The paid Gemini key allows parallel requests; one review batch at a time made approving 20 questions slow.
    [Fact]
    public void TheDefault_RunsFourReviewBatchesAtOnce() =>
        Assert.Equal(4, new GeminiOptions().ReviewConcurrency);
}
