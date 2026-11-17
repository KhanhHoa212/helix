using System.Net;
using System.Text;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>Settable clock for circuit timing.</summary>
internal sealed class TestClock
{
    public DateTime Now { get; set; } = new(2026, 11, 14, 12, 0, 0, DateTimeKind.Utc);

    public IDateTimeService Service
    {
        get
        {
            var mock = new Mock<IDateTimeService>();
            mock.SetupGet(c => c.UtcNow).Returns(() => Now);
            return mock.Object;
        }
    }
}

public class PronunciationServiceCircuitTests
{
    internal static PronunciationServiceCircuit Create(TestClock clock, int breakSeconds = 60, int maxSeconds = 300) =>
        new(
            clock.Service,
            Microsoft.Extensions.Options.Options.Create(new PronunciationServiceOptions
            {
                CircuitBreakSeconds = breakSeconds,
                MaxCircuitBreakSeconds = maxSeconds
            }),
            NullLogger<PronunciationServiceCircuit>.Instance);

    [Fact]
    public void Failure_OpensCircuitUntilCooldownThenAllowsSingleProbe()
    {
        var clock = new TestClock();
        var circuit = Create(clock);
        Assert.True(circuit.TryAcquire());

        circuit.RecordFailure("connection refused");
        Assert.True(circuit.IsOpen);
        Assert.False(circuit.TryAcquire());

        clock.Now = clock.Now.AddSeconds(61);
        Assert.False(circuit.IsOpen);
        Assert.True(circuit.TryAcquire());   // the half-open probe
        Assert.False(circuit.TryAcquire());  // everyone else waits for its result

        circuit.RecordSuccess();
        Assert.True(circuit.TryAcquire());
        Assert.True(circuit.TryAcquire());
    }

    [Fact]
    public void RepeatedFailures_DoubleThePauseUpToTheMaximum()
    {
        var clock = new TestClock();
        var circuit = Create(clock, breakSeconds: 60, maxSeconds: 200);

        circuit.RecordFailure("x");               // 60s
        clock.Now = clock.Now.AddSeconds(61);
        Assert.True(circuit.TryAcquire());
        circuit.RecordFailure("x");               // probe failed -> 120s

        clock.Now = clock.Now.AddSeconds(100);
        Assert.True(circuit.IsOpen);
        clock.Now = clock.Now.AddSeconds(21);
        Assert.True(circuit.TryAcquire());
        circuit.RecordFailure("x");               // would be 240s, capped at 200s

        clock.Now = clock.Now.AddSeconds(199);
        Assert.True(circuit.IsOpen);
        clock.Now = clock.Now.AddSeconds(2);
        Assert.False(circuit.IsOpen);
    }

    [Fact]
    public void NeutralResult_FreesTheProbeWithoutClosing()
    {
        var clock = new TestClock();
        var circuit = Create(clock);
        circuit.RecordFailure("x");
        clock.Now = clock.Now.AddSeconds(61);

        Assert.True(circuit.TryAcquire());
        circuit.RecordNeutral();
        Assert.True(circuit.TryAcquire()); // another probe may go
    }
}

public class PronunciationAssessmentServiceTests
{
    private sealed class StubHandler(Func<HttpResponseMessage> respond) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(respond());
        }
    }

    private static (PronunciationAssessmentService Service, StubHandler Handler, PronunciationServiceCircuit Circuit) Create(
        Func<HttpResponseMessage> respond, TestClock? clock = null)
    {
        var handler = new StubHandler(respond);
        var circuit = PronunciationServiceCircuitTests.Create(clock ?? new TestClock());
        var service = new PronunciationAssessmentService(
            new HttpClient(handler) { BaseAddress = new Uri("http://localhost:5051/") },
            Microsoft.Extensions.Options.Options.Create(new PronunciationServiceOptions()),
            circuit,
            NullLogger<PronunciationAssessmentService>.Instance);
        return (service, handler, circuit);
    }

    private static readonly byte[] Audio = Enumerable.Repeat((byte)1, 2000).ToArray();

    [Fact]
    public async Task ConnectionFailure_OpensCircuitAndNextCallsSkipTheNetwork()
    {
        var (service, handler, circuit) = Create(() => throw new HttpRequestException("refused", null, HttpStatusCode.ServiceUnavailable));

        Assert.Null(await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello"));
        Assert.True(circuit.IsOpen);

        Assert.Null(await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello"));
        Assert.Null(await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello"));
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task ServerError_OpensCircuit()
    {
        var (service, _, circuit) = Create(() => new HttpResponseMessage(HttpStatusCode.InternalServerError));

        Assert.Null(await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello"));
        Assert.True(circuit.IsOpen);
    }

    [Fact]
    public async Task RejectedAudio_DoesNotOpenCircuit()
    {
        var (service, handler, circuit) = Create(() => new HttpResponseMessage(HttpStatusCode.BadRequest)
        {
            Content = new StringContent("{\"detail\":\"too short\"}", Encoding.UTF8, "application/json")
        });

        Assert.Null(await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello"));
        Assert.Null(await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello"));
        Assert.False(circuit.IsOpen);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task SuccessfulProbe_ClosesCircuit()
    {
        var clock = new TestClock();
        var healthy = false;
        var (service, handler, circuit) = Create(() => healthy
            ? new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    "{\"target_text\":\"hello\",\"overall_score\":90,\"fluency_score\":95,\"completeness_score\":100,\"speech_rate_sps\":3.5,\"duration_seconds\":1.2,\"words\":[]}",
                    Encoding.UTF8,
                    "application/json")
            }
            : new HttpResponseMessage(HttpStatusCode.BadGateway), clock);

        await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello");
        Assert.True(circuit.IsOpen);

        healthy = true;
        clock.Now = clock.Now.AddSeconds(61);
        var result = await service.AssessAsync(Audio, "a.webm", "audio/webm", "hello");

        Assert.NotNull(result);
        Assert.Equal(90, result!.OverallScore);
        Assert.False(circuit.IsOpen);
        Assert.Equal(2, handler.Calls);
    }
}
