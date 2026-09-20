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

        await SeedAssessmentsAsync();
    }

    private async Task SeedAssessmentsAsync()
    {
        var coordinator = await _context.Users.AsNoTracking()
            .Where(u => u.Email == "coordinator@helix.com").Select(u => u.Id).SingleOrDefaultAsync();
        var mentor = await _context.Users.AsNoTracking()
            .Where(u => u.Email == "mentor1@helix.com").Select(u => u.Id).SingleOrDefaultAsync();
        var student = await _context.Users.AsNoTracking()
            .Where(u => u.Email == "student1@helix.com").Select(u => u.Id).SingleOrDefaultAsync();

        if (coordinator == 0 || mentor == 0 || student == 0)
        {
            return;
        }

        var skills = await _context.SkillAreas.AsNoTracking().ToDictionaryAsync(s => s.Name, s => s.Id);

        // Academic chain for the sample class test.
        var program = await _context.Programs.FirstOrDefaultAsync(p => p.Name == "Hope English 2026");
        if (program is null)
        {
            program = new Program { Name = "Hope English 2026", Status = ProgramStatus.Active, CoordinatorId = coordinator };
            _context.Programs.Add(program);
            await _context.SaveChangesAsync();
        }

        var course = await _context.Courses.FirstOrDefaultAsync(c => c.Name == "Elementary English");
        if (course is null)
        {
            course = new Course { ProgramId = program.Id, Name = "Elementary English", Level = CourseLevel.Elementary, Status = CourseStatus.Active };
            _context.Courses.Add(course);
            await _context.SaveChangesAsync();
        }

        var classEntity = await _context.Classes.FirstOrDefaultAsync(c => c.Name == "ELE-01");
        if (classEntity is null)
        {
            classEntity = new Class { CourseId = course.Id, Name = "ELE-01", MentorId = mentor, Capacity = 30, Status = ClassStatus.InProgress };
            _context.Classes.Add(classEntity);
            await _context.SaveChangesAsync();
        }

        if (!await _context.Enrollments.AnyAsync(e => e.ClassId == classEntity.Id && e.StudentId == student))
        {
            _context.Enrollments.Add(new Enrollment { ClassId = classEntity.Id, StudentId = student, Status = EnrollmentStatus.Active });
            await _context.SaveChangesAsync();
        }

        QuestionBank bank = (await _context.QuestionBanks.FirstOrDefaultAsync(b => b.Name == "Placement Bank 2026"))!;
        if (bank is null)
        {
            bank = new QuestionBank { Name = "Placement Bank 2026", Type = BankType.Placement, OwnerId = coordinator, ProgramId = program.Id };
            _context.QuestionBanks.Add(bank);
            await _context.SaveChangesAsync();
        }

        QuestionBank classBank = (await _context.QuestionBanks.FirstOrDefaultAsync(b => b.Name == "ELE-01 Class Bank"))!;
        if (classBank is null)
        {
            classBank = new QuestionBank { Name = "ELE-01 Class Bank", Type = BankType.Class, OwnerId = mentor, ClassId = classEntity.Id };
            _context.QuestionBanks.Add(classBank);
            await _context.SaveChangesAsync();
        }

        if (!await _context.Questions.AnyAsync(q => q.BankId == bank.Id))
        {
            var placementSeed = new List<(string Skill, CourseLevel Level, QuestionType Type, string Content, decimal Points, string[] Options, int[] Correct)>
            {
                ("Grammar", CourseLevel.Beginner, QuestionType.SingleChoice, "She ___ a student.", 1, ["is", "are", "am", "be"], [0]),
                ("Vocabulary", CourseLevel.Beginner, QuestionType.SingleChoice, "A ___ barks.", 1, ["cat", "dog", "fish", "bird"], [1]),
                ("Reading", CourseLevel.Beginner, QuestionType.SingleChoice, "Tom has ___ apple.", 1, ["a", "an", "the", "no article"], [1]),
                ("Grammar", CourseLevel.Elementary, QuestionType.SingleChoice, "They ___ playing football now.", 2, ["is", "are", "was", "be"], [1]),
                ("Vocabulary", CourseLevel.Elementary, QuestionType.SingleChoice, "\"Happy\" is the opposite of ___.", 2, ["glad", "sad", "tired", "hungry"], [1]),
                ("Grammar", CourseLevel.Elementary, QuestionType.MultipleChoice, "Which sentences are correct?", 2, ["She goes to school.", "They goes to school.", "He plays tennis.", "We plays tennis."], [0, 2]),
                ("Reading", CourseLevel.Intermediate, QuestionType.SingleChoice, "Despite ___ tired, he finished the race.", 3, ["is", "was", "being", "are"], [2]),
                ("Vocabulary", CourseLevel.Intermediate, QuestionType.SingleChoice, "\"Enormous\" is closest in meaning to ___.", 3, ["tiny", "huge", "fast", "bright"], [1]),
                ("Grammar", CourseLevel.Intermediate, QuestionType.SingleChoice, "If it rains tomorrow, we ___ at home.", 3, ["stay", "will stay", "stayed", "would stay"], [1]),
            };

            foreach (var (skill, level, type, content, points, options, correct) in placementSeed)
            {
                var correctSet = correct.ToHashSet();
                _context.Questions.Add(new Question
                {
                    BankId = bank.Id,
                    SkillAreaId = skills[skill],
                    Level = level,
                    Type = type,
                    Content = content,
                    Points = points,
                    Visibility = QuestionVisibility.PlacementOnly,
                    CreatedBy = coordinator,
                    Options = options.Select((text, i) => new QuestionOption
                    {
                        Content = text, IsCorrect = correctSet.Contains(i), Order = i
                    }).ToList()
                });
            }

            await _context.SaveChangesAsync();
        }

        if (!await _context.Questions.AnyAsync(q => q.BankId == classBank.Id))
        {
            _context.Questions.Add(new Question
            {
                BankId = classBank.Id,
                SkillAreaId = skills["Grammar"],
                Level = CourseLevel.Elementary,
                Type = QuestionType.SingleChoice,
                Content = "We ___ TV every evening.",
                Points = 2,
                Visibility = QuestionVisibility.ClassOnly,
                CreatedBy = mentor,
                Options = new List<QuestionOption>
                {
                    new() { Content = "watch", IsCorrect = true, Order = 0 },
                    new() { Content = "watches", IsCorrect = false, Order = 1 },
                    new() { Content = "watching", IsCorrect = false, Order = 2 },
                }
            });

            _context.Questions.Add(new Question
            {
                BankId = classBank.Id,
                SkillAreaId = skills["Vocabulary"],
                Level = CourseLevel.Elementary,
                Type = QuestionType.SingleChoice,
                Content = "Public pool demo: \"Quick\" means ___.",
                Points = 2,
                Visibility = QuestionVisibility.Public,
                CreatedBy = mentor,
                Options = new List<QuestionOption>
                {
                    new() { Content = "fast", IsCorrect = true, Order = 0 },
                    new() { Content = "slow", IsCorrect = false, Order = 1 },
                    new() { Content = "late", IsCorrect = false, Order = 2 },
                }
            });

            await _context.SaveChangesAsync();
        }

        if (!await _context.Questions.AnyAsync(q => q.Visibility == QuestionVisibility.Public && q.Content.StartsWith("Practice pool")))
        {
            var practiceSeed = new List<(string Skill, CourseLevel Level, string Content, string[] Options, int Correct)>
            {
                ("Grammar", CourseLevel.Beginner, "Practice pool: I ___ from Da Nang.", ["am", "is", "are", "be"], 0),
                ("Vocabulary", CourseLevel.Beginner, "Practice pool: A ___ swims.", ["dog", "fish", "cat", "cow"], 1),
                ("Grammar", CourseLevel.Elementary, "Practice pool: She ___ to school by bus.", ["go", "goes", "going", "gone"], 1),
                ("Vocabulary", CourseLevel.Elementary, "Practice pool: \"Big\" is similar to ___.", ["small", "large", "tiny", "short"], 1),
                ("Grammar", CourseLevel.Intermediate, "Practice pool: He has lived here ___ 2020.", ["for", "since", "from", "at"], 1),
                ("Reading", CourseLevel.Intermediate, "Practice pool: \"Although\" expresses ___.", ["contrast", "cause", "time", "place"], 0),
            };

            foreach (var (skill, level, content, options, correct) in practiceSeed)
            {
                _context.Questions.Add(new Question
                {
                    BankId = classBank.Id,
                    SkillAreaId = skills[skill],
                    Level = level,
                    Type = QuestionType.SingleChoice,
                    Content = content,
                    Points = 1,
                    Visibility = QuestionVisibility.Public,
                    CreatedBy = coordinator,
                    Options = options.Select((text, i) => new QuestionOption
                    {
                        Content = text, IsCorrect = i == correct, Order = i
                    }).ToList()
                });
            }

            await _context.SaveChangesAsync();
        }

        if (!await _context.Assessments.AnyAsync(a => a.Title == "Placement Test - Sep 2026"))
        {
            var placement = new Assessment
            {
                Title = "Placement Test - Sep 2026",
                Description = "Sample placement test for e2e testing.",
                Purpose = AssessmentPurpose.Placement,
                Status = AssessmentStatus.Published,
                BankId = bank.Id,
                ProgramId = program.Id,
                TimeLimitMinutes = 30,
                MaxAttempts = 1,
                CreatedBy = coordinator
            };
            _context.Assessments.Add(placement);
            await _context.SaveChangesAsync();

            var questionIds = await _context.Questions.AsNoTracking()
                .Where(q => q.BankId == bank.Id && q.IsActive)
                .OrderBy(q => q.Id)
                .Select(q => q.Id)
                .ToListAsync();

            var order = 0;
            foreach (var qid in questionIds)
            {
                _context.AssessmentQuestions.Add(new AssessmentQuestion
                {
                    AssessmentId = placement.Id, QuestionId = qid, Order = order++
                });
            }

            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded placement assessment with {Count} questions.", questionIds.Count);
        }

        if (!await _context.Assessments.AnyAsync(a => a.Title == "Placement Multistage Demo"))
        {
            var staged = new Assessment
            {
                Title = "Placement Multistage Demo",
                Description = "Multistage demo: stage 1 routes, stage 2/3 branch by score.",
                Purpose = AssessmentPurpose.Placement,
                Status = AssessmentStatus.Published,
                BankId = bank.Id,
                ProgramId = program.Id,
                TimeLimitMinutes = 30,
                MaxAttempts = 1,
                IsStaged = true,
                BranchThreshold = 50,
                CreatedBy = coordinator
            };
            _context.Assessments.Add(staged);
            await _context.SaveChangesAsync();

            var stagedQuestions = await _context.Questions.AsNoTracking()
                .Where(q => q.BankId == bank.Id && q.IsActive)
                .Select(q => new { q.Id, q.Level })
                .ToListAsync();

            var orderByStage = new Dictionary<int, int>();
            foreach (var q in stagedQuestions.OrderBy(q => q.Id))
            {
                var stage = q.Level switch
                {
                    CourseLevel.Beginner => 1,
                    CourseLevel.Elementary => 2,
                    _ => 3
                };
                orderByStage.TryGetValue(stage, out var order);
                _context.AssessmentQuestions.Add(new AssessmentQuestion
                {
                    AssessmentId = staged.Id, QuestionId = q.Id, Order = order, Stage = (short)stage
                });
                orderByStage[stage] = order + 1;
            }

            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded staged placement demo.");
        }

        if (!await _context.Assessments.AnyAsync(a => a.Title == "ELE-01 Quiz 1"))
        {
            _context.Assessments.Add(new Assessment
            {
                Title = "ELE-01 Quiz 1",
                Purpose = AssessmentPurpose.ClassTest,
                Status = AssessmentStatus.Published,
                BankId = classBank.Id,
                ClassId = classEntity.Id,
                TimeLimitMinutes = 20,
                MaxAttempts = 2,
                Deadline = DateTimeOffset.UtcNow.AddDays(7),
                RevealAnswersAfter = DateTimeOffset.UtcNow.AddDays(7),
                CreatedBy = mentor
            });
            await _context.SaveChangesAsync();

            var quiz = await _context.Assessments.SingleAsync(a => a.Title == "ELE-01 Quiz 1");
            var classQuestionIds = await _context.Questions.AsNoTracking()
                .Where(q => q.BankId == classBank.Id && q.Visibility != QuestionVisibility.Public)
                .OrderBy(q => q.Id)
                .Select(q => q.Id)
                .ToListAsync();

            var order = 0;
            foreach (var qid in classQuestionIds)
            {
                _context.AssessmentQuestions.Add(new AssessmentQuestion
                {
                    AssessmentId = quiz.Id, QuestionId = qid, Order = order++
                });
            }

            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded class test ELE-01 Quiz 1.");
        }

        await SeedListeningSamplesAsync(bank.Id, coordinator, skills);
    }

    /// <summary>
    /// Seeds sample listening questions with R2 audio (idempotent by content prefix).
    /// Audio files must already be uploaded to R2; keys below are the dev samples.
    /// </summary>
    private async Task SeedListeningSamplesAsync(long placementBankId, long coordinatorId, Dictionary<string, int> skills)
    {
        var samples = new List<(string Content, CourseLevel Level, decimal Points, string AudioKey, string Transcript, string[] Options, int Correct)>
        {
            (
                "Listening: What time does the train leave?",
                CourseLevel.Elementary,
                2,
                "uploads/2026/09/17/346d0d69502d4233a369c5b181d13037_listening1.wav",
                "The train leaves at half past eight.",
                ["Half past seven", "Half past eight", "Eight o'clock", "Half past nine"],
                1
            ),
            (
                "Listening: Where has she lived since 2020?",
                CourseLevel.Beginner,
                2,
                "uploads/2026/09/17/049e60c38a8d43529bed3d6c49cdb670_listening2.wav",
                "She has lived in Da Nang since twenty twenty.",
                ["Da Nang", "Hue", "Hanoi", "Saigon"],
                0
            ),
        };

        var staged = await _context.Assessments.FirstOrDefaultAsync(a => a.Title == "Placement Multistage Demo");
        if (staged is null)
        {
            return;
        }

        foreach (var (content, level, points, audioKey, transcript, options, correct) in samples)
        {
            var existing = await _context.Questions.FirstOrDefaultAsync(q => q.Content == content);
            if (existing is null)
            {
                existing = new Question
                {
                    BankId = placementBankId,
                    SkillAreaId = skills["Listening"],
                    Level = level,
                    Type = QuestionType.SingleChoice,
                    Content = content,
                    Points = points,
                    Visibility = QuestionVisibility.PlacementOnly,
                    AudioStorageKey = audioKey,
                    AudioTranscript = transcript,
                    AllowedPlays = 2,
                    CreatedBy = coordinatorId,
                    IsActive = true,
                    Options = options.Select((text, i) => new QuestionOption
                    {
                        Content = text, IsCorrect = i == correct, Order = i
                    }).ToList()
                };
                _context.Questions.Add(existing);
                await _context.SaveChangesAsync();
            }

            var linked = await _context.AssessmentQuestions.AnyAsync(aq =>
                aq.AssessmentId == staged.Id && aq.QuestionId == existing.Id);
            if (!linked)
            {
                var maxOrder = await _context.AssessmentQuestions
                    .Where(aq => aq.AssessmentId == staged.Id && aq.Stage == 1)
                    .Select(aq => (int?)aq.Order)
                    .MaxAsync() ?? -1;
                _context.AssessmentQuestions.Add(new AssessmentQuestion
                {
                    AssessmentId = staged.Id, QuestionId = existing.Id, Order = maxOrder + 1, Stage = 1
                });
                await _context.SaveChangesAsync();
            }
        }

        _logger.LogInformation("Seeded listening sample questions.");
    }
}


