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
        // Preserve the existing administrator accounts used by the team.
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

        // These are stable reference values required by material and assignment forms.
        string[] requiredSkillAreas = ["Listening", "Speaking", "Reading", "Writing", "Pronunciation", "Grammar", "Vocabulary"];
        var existingNames = await _context.SkillAreas
            .AsNoTracking()
            .Select(skill => skill.Name)
            .ToListAsync();

        var missingSkills = requiredSkillAreas
            .Where(name => !existingNames.Contains(name, StringComparer.OrdinalIgnoreCase))
            .Select(name => new SkillArea { Name = name })
            .ToList();

        if (missingSkills.Count > 0)
        {
            _context.SkillAreas.AddRange(missingSkills);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded {Count} missing skill-area reference values.", missingSkills.Count);
        }

        // Seed test accounts for manual login across roles
        var testUsers = new List<(string Email, string FullName, UserRole Role)>
        {
            // Coordinators (2)
            ("coordinator@helix.com", "Nguyễn Thị Mai", UserRole.Coordinator),
            ("coordinator2@helix.com", "Trần Văn Hưng", UserRole.Coordinator),

            // Mentors (4)
            ("mentor1@helix.com", "Lê Hoàng Nam", UserRole.Mentor),
            ("mentor2@helix.com", "Phạm Thùy Linh", UserRole.Mentor),
            ("mentor3@helix.com", "Đỗ Minh Đức", UserRole.Mentor),
            ("mentor4@helix.com", "Vũ Hải Yến", UserRole.Mentor),

            // Hope School Representatives (2)
            ("hoperep@helix.com", "Cô Hoàng Lan", UserRole.HopeSchoolRepresentative),
            ("hoperep2@helix.com", "Thầy Nguyễn Văn Bình", UserRole.HopeSchoolRepresentative),

            // Students (10)
            ("student1@helix.com", "Nguyễn Văn An", UserRole.Student),
            ("student2@helix.com", "Trần Thị Bình", UserRole.Student),
            ("student3@helix.com", "Lê Quốc Cường", UserRole.Student),
            ("student4@helix.com", "Phạm Thùy Dung", UserRole.Student),
            ("student5@helix.com", "Hoàng Minh Em", UserRole.Student),
            ("student6@helix.com", "Đặng Thu Giang", UserRole.Student),
            ("student7@helix.com", "Bùi Thế Hùng", UserRole.Student),
            ("student8@helix.com", "Đỗ Hải Yến", UserRole.Student),
            ("student9@helix.com", "Ngô Gia Kiên", UserRole.Student),
            ("student10@helix.com", "Lương Thảo Linh", UserRole.Student),
        };

        var emails = testUsers.Select(x => x.Email.ToLower()).ToList();
        var existingEmails = await _context.Users
            .Where(u => emails.Contains(u.Email.ToLower()))
            .Select(u => u.Email.ToLower())
            .ToListAsync();

        var usersToAdd = new List<User>();
        string? defaultPasswordHash = null;

        foreach (var (email, fullName, role) in testUsers)
        {
            if (!existingEmails.Contains(email.ToLower()))
            {
                defaultPasswordHash ??= _identityService.HashPassword("Helix@123");
                usersToAdd.Add(new User
                {
                    FullName = fullName,
                    Email = email,
                    PasswordHash = defaultPasswordHash,
                    Role = role,
                    Status = UserStatus.Active
                });
            }
        }

        if (usersToAdd.Count > 0)
        {
            _context.Users.AddRange(usersToAdd);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded {Count} test accounts successfully (Password: Helix@123).", usersToAdd.Count);
        }
    }
}


