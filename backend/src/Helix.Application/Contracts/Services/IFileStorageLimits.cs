namespace Helix.Application.Contracts.Services;

public interface IFileStorageLimits
{
    long MaxFileSizeBytes { get; }
}
