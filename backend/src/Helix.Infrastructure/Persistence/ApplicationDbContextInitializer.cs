using Helix.Application.Contracts.Identity;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Persistence;

public class ApplicationDbContextInitializer
{
    private readonly ILogger<ApplicationDbContextInitializer> _logger;
    private readonly ApplicationDbContext _context;
    private readonly IIdentityService _identityService;

    public ApplicationDbContextInitializer(
        ILogger<ApplicationDbContextInitializer> logger,
        ApplicationDbContext context,
        IIdentityService identityService)
    {
        _logger = logger;
        _context = context;
        _identityService = identityService;
    }

    public async Task InitializeAsync()
    {
        var maxRetries = 3;
        for (int i = 1; i <= maxRetries; i++)
        {
            try
            {
                await _context.Database.MigrateAsync();
                return;
            }
            catch (Exception ex) when (i < maxRetries)
            {
                _logger.LogWarning(ex, "Lần thử {Attempt}/{MaxRetries}: Chưa thể kết nối Database, đang thử lại sau 2 giây...", i, maxRetries);
                await Task.Delay(2000);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "An error occurred while initializing the database.");
                throw;
            }
        }
    }

    public async Task SeedAsync()
    {
        try
        {
            await TrySeedAsync();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "An error occurred while seeding the database.");
            throw;
        }
    }

    private async Task TrySeedAsync()
    {
        // Seed default admin user if not exists
        if (!await _context.Users.AnyAsync(u => u.Email == "admin@helix.com"))
        {
            var adminUser = new User
            {
                FullName = "System Admin",
                Email = "admin@helix.com",
                PasswordHash = _identityService.HashPassword("Admin@123"),
                Role = UserRole.Admin,
                Status = UserStatus.Active
            };

            _context.Users.Add(adminUser);
            await _context.SaveChangesAsync();

            _logger.LogInformation("Default admin user seeded successfully.");
        }

        // Seed dev admin account for Google SSO
        var devEmail = "nguyenhuuninh.20101973@gmail.com";
        if (!await _context.Users.AnyAsync(u => u.Email.ToLower() == devEmail.ToLower()))
        {
            var devUser = new User
            {
                FullName = "Nguyễn Hữu Sơn",
                Email = devEmail,
                Role = UserRole.Admin,
                Status = UserStatus.Active
            };

            _context.Users.Add(devUser);
            await _context.SaveChangesAsync();

            _logger.LogInformation("Dev admin user ({Email}) seeded successfully.", devEmail);
        }

        // Seed canonical skill areas backing Learning Profile target-skills lookup.
        string[] skillAreaNames = ["Listening", "Speaking", "Reading", "Writing", "Pronunciation", "Grammar", "Vocabulary"];
        var existingNames = await _context.SkillAreas.Select(x => x.Name).ToListAsync();
        var missing = skillAreaNames.Except(existingNames, StringComparer.OrdinalIgnoreCase).ToList();
        if (missing.Count > 0)
        {
            foreach (var name in missing)
            {
                _context.SkillAreas.Add(new SkillArea { Name = name });
            }

            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded {Count} skill areas.", missing.Count);
        }
    }
}


