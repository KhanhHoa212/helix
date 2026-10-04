using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public class LocalOcrOptions
{
    public bool Enabled { get; set; }
    public string PythonPath { get; set; } = "";
    public string ScriptPath { get; set; } = "";
    public string ModelDirectory { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 600;
}

public class LocalExercisePdfService(IFileStorageService storage, IOptions<LocalOcrOptions> options) : IExercisePdfService
{
    private static readonly SemaphoreSlim ProcessGate = new(1, 1);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly LocalOcrOptions _options = options.Value;
    public bool IsConfigured => _options.Enabled && File.Exists(_options.PythonPath) &&
        File.Exists(_options.ScriptPath) && Directory.Exists(_options.ModelDirectory);

    public Task<IReadOnlyList<ExtractedExercisePage>> ExtractAsync(string sourceKey, CancellationToken cancellationToken) =>
        ExtractAsync(sourceKey, null, null, cancellationToken);

    public async Task<IReadOnlyList<ExtractedExercisePage>> ExtractAsync(
        string sourceKey,
        Func<CancellationToken, Task>? onHeartbeat,
        Func<CancellationToken, Task>? onGateAcquired,
        CancellationToken cancellationToken)
    {
        var directory = Directory.CreateTempSubdirectory("helix-ocr-").FullName;
        var uploaded = new List<string>();
        try
        {
            var input = Path.Combine(directory, "source.pdf");
            await DownloadAsync(sourceKey, input, ExerciseRules.MaxPdfBytes, cancellationToken);
            var output = Path.Combine(directory, "output");
            await RunAsync([input, output, "--model-dir", _options.ModelDirectory], onHeartbeat, onGateAcquired, cancellationToken);
            var manifestPath = Path.Combine(output, "manifest.json");
            if (!File.Exists(manifestPath) || new FileInfo(manifestPath).Length > 10 * 1024 * 1024)
                throw new InvalidOperationException("OCR returned an invalid manifest.");
            var manifest = JsonSerializer.Deserialize<Manifest>(await File.ReadAllTextAsync(manifestPath, cancellationToken), JsonOptions)
                ?? throw new InvalidOperationException("OCR returned no document.");
            if (manifest.SchemaVersion != 1 || manifest.PageCount is < 1 or > ExerciseRules.MaxPages ||
                manifest.Pages.Count != manifest.PageCount || !manifest.Pages.Select(p => p.Number).SequenceEqual(Enumerable.Range(1, manifest.PageCount)))
                throw new InvalidOperationException("OCR returned an incomplete page sequence.");
            var pages = new List<ExtractedExercisePage>();
            foreach (var page in manifest.Pages)
            {
                // Never trust a path returned by a process to identify an arbitrary local file.
                var imagePath = Path.Combine(output, $"page-{page.Number}.png");
                await using var image = File.OpenRead(imagePath);
                var key = await storage.UploadFileAsync(image, $"exercise-page-{page.Number}.png", "image/png", cancellationToken);
                uploaded.Add(key);
                pages.Add(new(page.Number, page.Text, page.Method, page.Warnings, key, page.Blocks));
            }
            return pages;
        }
        catch
        {
            foreach (var key in uploaded)
            {
                try { await storage.DeleteFileAsync(key, CancellationToken.None); } catch { /* preserve original failure */ }
            }
            throw;
        }
        finally { DeleteWorkspace(directory); }
    }

    public async Task<string> CropAsync(string pageImageKey, SourceRegionDto region, CancellationToken cancellationToken)
    {
        var directory = Directory.CreateTempSubdirectory("helix-ocr-").FullName;
        try
        {
            var input = Path.Combine(directory, "page.png");
            var output = Path.Combine(directory, "crop.png");
            await DownloadAsync(pageImageKey, input, 10 * 1024 * 1024, cancellationToken);
            await RunAsync([input, output, "--crop",
                region.X.ToString(CultureInfo.InvariantCulture), region.Y.ToString(CultureInfo.InvariantCulture),
                region.Width.ToString(CultureInfo.InvariantCulture), region.Height.ToString(CultureInfo.InvariantCulture)], null, null, cancellationToken);
            await using var crop = File.OpenRead(output);
            return await storage.UploadFileAsync(crop, "exercise-question.png", "image/png", cancellationToken);
        }
        finally { DeleteWorkspace(directory); }
    }

    private async Task DownloadAsync(string key, string path, long maximum, CancellationToken cancellationToken)
    {
        await using var input = await storage.DownloadFileAsync(key, cancellationToken)
            ?? throw new InvalidOperationException("The private source file no longer exists.");
        await using var output = File.Create(path);
        var buffer = new byte[81920];
        long total = 0;
        int read;
        while ((read = await input.ReadAsync(buffer, cancellationToken)) > 0)
        {
            total += read;
            if (total > maximum) throw new InvalidOperationException("The source exceeds its processing limit.");
            await output.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }
    }

    private async Task RunAsync(
        IReadOnlyList<string> arguments,
        Func<CancellationToken, Task>? onHeartbeat,
        Func<CancellationToken, Task>? onGateAcquired,
        CancellationToken cancellationToken)
    {
        if (!IsConfigured) throw new InvalidOperationException("Local OCR is not configured. See the deployment guide.");
        if (onHeartbeat is null)
        {
            await ProcessGate.WaitAsync(cancellationToken);
        }
        else
        {
            while (!await ProcessGate.WaitAsync(TimeSpan.FromSeconds(30), cancellationToken))
            {
                await onHeartbeat(cancellationToken);
            }
        }
        try
        {
            if (onGateAcquired is not null)
            {
                await onGateAcquired(cancellationToken);
            }
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(_options.TimeoutSeconds, 30, 600)));
            using var process = new Process { StartInfo = new ProcessStartInfo(_options.PythonPath)
            {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true
            }};
            process.StartInfo.ArgumentList.Add(_options.ScriptPath);
            foreach (var argument in arguments) process.StartInfo.ArgumentList.Add(argument);
            process.StartInfo.Environment["PYTHONUTF8"] = "1";
            process.Start();
            using var procHeartbeatCts = CancellationTokenSource.CreateLinkedTokenSource(timeout.Token);
            var heartbeatTask = onHeartbeat != null ? HeartbeatAsync() : Task.CompletedTask;

            async Task HeartbeatAsync()
            {
                using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));
                while (await timer.WaitForNextTickAsync(procHeartbeatCts.Token))
                    await onHeartbeat!(procHeartbeatCts.Token);
            }

            // Drain both pipes without keeping private document text in logs/memory.
            var stdout = process.StandardOutput.BaseStream.CopyToAsync(Stream.Null, timeout.Token);
            var stderr = process.StandardError.BaseStream.CopyToAsync(Stream.Null, timeout.Token);
            try
            {
                var exitTask = process.WaitForExitAsync(timeout.Token);
                if (await Task.WhenAny(exitTask, heartbeatTask) == heartbeatTask)
                    await heartbeatTask; // A lost claim must stop OCR, not be swallowed.
                await exitTask;
                procHeartbeatCts.Cancel();
                try { await heartbeatTask; }
                catch (OperationCanceledException) when (procHeartbeatCts.IsCancellationRequested && !timeout.IsCancellationRequested) { }
                await Task.WhenAll(stdout, stderr);
                if (process.ExitCode != 0) throw new InvalidOperationException("Local PDF conversion failed. Check the PDF and local OCR installation.");
            }
            catch
            {
                procHeartbeatCts.Cancel();
                try { await heartbeatTask; } catch { /* preserve the process or claim failure */ }
                if (!process.HasExited) process.Kill(entireProcessTree: true);
                await process.WaitForExitAsync(CancellationToken.None);
                try { await Task.WhenAll(stdout, stderr); } catch { /* preserve failure */ }
                throw;
            }
        }
        finally { ProcessGate.Release(); }
    }

    private static void DeleteWorkspace(string directory)
    {
        // Only our freshly generated direct child of the OS temporary directory is eligible.
        var path = Path.GetFullPath(directory);
        var parent = Path.TrimEndingDirectorySeparator(Path.GetDirectoryName(path)!);
        if (string.Equals(parent, Path.TrimEndingDirectorySeparator(Path.GetTempPath()), StringComparison.OrdinalIgnoreCase)
            && Path.GetFileName(path).StartsWith("helix-ocr-", StringComparison.Ordinal))
            Directory.Delete(path, recursive: true);
    }

    private record Manifest(int SchemaVersion, int PageCount, List<Page> Pages);
    private record Page(int Number, string Text, string Method, List<string> Warnings, List<OcrTextBlock>? Blocks);
}
