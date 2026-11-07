using Helix.Application.Contracts.Identity;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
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
        // Read history before migrations or seeding; do not retry an unknown baseline.
        var applied=await _context.Database.GetAppliedMigrationsAsync();
        MigrationBaseline.RequireKnownHistory(_context.Database.GetMigrations(),applied);
        await MigrationBaseline.RequireCompatibleSchemaAsync(_context);
        if(MigrationBaseline.IsRetainedSharedHistory(applied))
        {
            if((await _context.Database.GetPendingMigrationsAsync()).Any())
                throw new InvalidOperationException("DATABASE_SHARED_UPGRADE_REQUIRED: shared schema changes require an explicit reviewed deployment; startup migrations and seeding were stopped.");
            return;
        }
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
        if(MigrationBaseline.IsRetainedSharedHistory(await _context.Database.GetAppliedMigrationsAsync()))
        {
            _logger.LogInformation("Skipped development seeding for the retained shared database.");
            return;
        }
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

        var course2 = await _context.Courses.FirstOrDefaultAsync(c => c.Name == "Academic Writing & Reading");
        if (course2 is null)
        {
            course2 = new Course { ProgramId = program.Id, Name = "Academic Writing & Reading", Level = CourseLevel.Intermediate, Status = CourseStatus.Active };
            _context.Courses.Add(course2);
            await _context.SaveChangesAsync();
        }

        var classEntity2 = await _context.Classes.FirstOrDefaultAsync(c => c.Name == "AWR-01");
        if (classEntity2 is null)
        {
            classEntity2 = new Class { CourseId = course2.Id, Name = "AWR-01", MentorId = mentor, Capacity = 25, Status = ClassStatus.InProgress };
            _context.Classes.Add(classEntity2);
            await _context.SaveChangesAsync();
        }

        if (!await _context.Enrollments.AnyAsync(e => e.ClassId == classEntity2.Id && e.StudentId == student))
        {
            _context.Enrollments.Add(new Enrollment { ClassId = classEntity2.Id, StudentId = student, Status = EnrollmentStatus.Active });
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
        await SeedAssignmentsAsync(classEntity.Id, classEntity2.Id, mentor, student, skills);
        await SeedClassSessionsAsync(classEntity.Id, mentor);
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

    /// <summary>
    /// Seeds sample coursework assignments (interactive exercise test and essay task) for class ELE-01.
    /// </summary>
    private async Task SeedAssignmentsAsync(long classId, long classId2, long mentorId, long studentId, Dictionary<string, int> skills)
    {
        if (!await _context.Assignments.AnyAsync(a => a.Title == "Midterm Practice Test - Grammar & Vocabulary"))
        {
            var exerciseDraft = new ExerciseDraftDto(
                Questions:
                [
                    new ExerciseQuestionDto(
                        Id: "q1",
                        Kind: "SingleChoice",
                        Prompt: "Choose the best word to complete the sentence:\nSarah usually _____ to work by bicycle, but today she is taking the bus.",
                        Context: "",
                        Options:
                        [
                            new ExerciseOptionDto("A", "goes"),
                            new ExerciseOptionDto("B", "is going"),
                            new ExerciseOptionDto("C", "went"),
                            new ExerciseOptionDto("D", "has gone")
                        ],
                        AcceptedAnswers: ["A"],
                        Points: 2.00m,
                        SourcePage: 1,
                        Reviewed: true
                    ),
                    new ExerciseQuestionDto(
                        Id: "q2",
                        Kind: "SingleChoice",
                        Prompt: "Which sentence demonstrates correct subject-verb agreement?",
                        Context: "",
                        Options:
                        [
                            new ExerciseOptionDto("A", "Neither the teacher nor the students was present in the room."),
                            new ExerciseOptionDto("B", "Neither the teacher nor the students were present in the room."),
                            new ExerciseOptionDto("C", "Neither the teacher nor the students is present in the room."),
                            new ExerciseOptionDto("D", "Neither the teacher nor the students be present in the room.")
                        ],
                        AcceptedAnswers: ["B"],
                        Points: 2.00m,
                        SourcePage: 1,
                        Reviewed: true
                    ),
                    new ExerciseQuestionDto(
                        Id: "q3",
                        Kind: "TrueFalse",
                        Prompt: "Determine if this statement is True or False:\n\"The adjective 'enormous' means extremely small or tiny.\"",
                        Context: "",
                        Options:
                        [
                            new ExerciseOptionDto("A", "True"),
                            new ExerciseOptionDto("B", "False")
                        ],
                        AcceptedAnswers: ["B"],
                        Points: 2.00m,
                        SourcePage: 1,
                        Reviewed: true
                    ),
                    new ExerciseQuestionDto(
                        Id: "q4",
                        Kind: "ShortAnswer",
                        Prompt: "Fill in the missing irregular past participle form of the verb:\nWrite -> Wrote -> ______",
                        Context: "",
                        Options: [],
                        AcceptedAnswers: ["written", "Written"],
                        Points: 2.00m,
                        SourcePage: 1,
                        Reviewed: true
                    ),
                    new ExerciseQuestionDto(
                        Id: "q5",
                        Kind: "FillBlank",
                        Prompt: "Complete the English proverb:\nAn apple a day keeps the ____ away.",
                        Context: "",
                        Options: [],
                        AcceptedAnswers: [],
                        Points: 2.00m,
                        SourcePage: 1,
                        Reviewed: true
                    )
                ],
                ReviewedPages: [1],
                CoverageNotes: "Midterm practice assessment questions."
            );

            var testAssignment = new Assignment
            {
                ClassId = classId,
                Title = "Midterm Practice Test - Grammar & Vocabulary",
                Instructions = "Please complete all 5 questions. You have up to 2 submission attempts. Your grade will be calculated automatically upon submission.",
                SkillAreaId = skills.GetValueOrDefault("Grammar", 1),
                Deadline = DateTimeOffset.UtcNow.AddDays(7),
                MaxScore = 10.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = true,
                MaxResubmissionCount = 2,
                MaxSubmissionFiles = 1,
                CreatedBy = mentorId,
                Exercise = new AssignmentExercise
                {
                    SourceKey = "seed/sample_test.docx",
                    SourceName = "Midterm_Practice_Test.docx",
                    SourceSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                    Status = "approved",
                    ApprovedAt = DateTimeOffset.UtcNow,
                    ApprovedBy = mentorId,
                    PagesJson = "[{\"number\":1,\"text\":\"Midterm Practice Test\",\"method\":\"docx-native\",\"warnings\":[],\"imageKey\":\"\"}]",
                    DraftJson = ExerciseJson.Write(exerciseDraft)
                }
            };

            _context.Assignments.Add(testAssignment);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded interactive assignment 'Midterm Practice Test - Grammar & Vocabulary'.");
        }

        if (!await _context.Assignments.AnyAsync(a => a.Title == "Unit 1 Essay: Personal Introduction"))
        {
            var essayAssignment = new Assignment
            {
                ClassId = classId,
                Title = "Unit 1 Essay: Personal Introduction",
                Instructions = "Write a short composition (100–150 words) introducing yourself, your hometown, and your English learning goals for this semester. You may upload a Word/PDF document or enter your text response directly.",
                SkillAreaId = skills.GetValueOrDefault("Writing", skills.GetValueOrDefault("Grammar", 1)),
                Deadline = DateTimeOffset.UtcNow.AddDays(10),
                MaxScore = 100.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = true,
                MaxResubmissionCount = 2,
                MaxSubmissionFiles = 2,
                CreatedBy = mentorId
            };

            _context.Assignments.Add(essayAssignment);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded essay assignment 'Unit 1 Essay: Personal Introduction'.");
        }

        if (!await _context.Assignments.AnyAsync(a => a.Title == "Daily Quiz 1: Subject-Verb Agreement"))
        {
            var quizDraft = new ExerciseDraftDto(
                Questions:
                [
                    new ExerciseQuestionDto(
                        Id: "dq1",
                        Kind: "SingleChoice",
                        Prompt: "Choose the correct verb: Every student in the classroom _____ listening attentively.",
                        Context: "",
                        Options: [new ExerciseOptionDto("A", "is"), new ExerciseOptionDto("B", "are"), new ExerciseOptionDto("C", "were"), new ExerciseOptionDto("D", "be")],
                        AcceptedAnswers: ["A"],
                        Points: 5.00m,
                        SourcePage: 1,
                        Reviewed: true
                    ),
                    new ExerciseQuestionDto(
                        Id: "dq2",
                        Kind: "SingleChoice",
                        Prompt: "Choose the correct verb: The bouquet of roses _____ a lovely fragrance.",
                        Context: "",
                        Options: [new ExerciseOptionDto("A", "have"), new ExerciseOptionDto("B", "has"), new ExerciseOptionDto("C", "having"), new ExerciseOptionDto("D", "are having")],
                        AcceptedAnswers: ["B"],
                        Points: 5.00m,
                        SourcePage: 1,
                        Reviewed: true
                    )
                ],
                ReviewedPages: [1],
                CoverageNotes: "Daily practice quiz."
            );

            var dailyQuiz = new Assignment
            {
                ClassId = classId,
                Title = "Daily Quiz 1: Subject-Verb Agreement",
                Instructions = "Short 2-question daily grammar check on subject-verb agreement.",
                SkillAreaId = skills.GetValueOrDefault("Grammar", 1),
                Deadline = DateTimeOffset.UtcNow.AddDays(3),
                MaxScore = 10.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = false,
                MaxResubmissionCount = 0,
                MaxSubmissionFiles = 1,
                CreatedBy = mentorId,
                Exercise = new AssignmentExercise
                {
                    SourceKey = "seed/daily_quiz_1.docx",
                    SourceName = "Daily_Quiz_1.docx",
                    SourceSha256 = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9",
                    Status = "approved",
                    ApprovedAt = DateTimeOffset.UtcNow,
                    ApprovedBy = mentorId,
                    PagesJson = "[]",
                    DraftJson = ExerciseJson.Write(quizDraft)
                }
            };
            _context.Assignments.Add(dailyQuiz);
            await _context.SaveChangesAsync();

            var submission = new Submission
            {
                AssignmentId = dailyQuiz.Id,
                StudentId = studentId,
                AttemptNumber = 1,
                Status = SubmissionStatus.Returned,
                SubmittedAt = DateTimeOffset.UtcNow.AddDays(-1),
                ExerciseSuggestedScore = 9.00m
            };
            _context.Submissions.Add(submission);
            await _context.SaveChangesAsync();

            _context.Grades.Add(new Grade
            {
                SubmissionId = submission.Id,
                Score = 9.00m,
                Feedback = "Excellent work on subject-verb agreement! Pay attention to singular forms with 'each' and 'every'.",
                IsCurrent = true,
                GradedBy = mentorId,
                GradedAt = DateTimeOffset.UtcNow.AddHours(-10)
            });
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded graded daily quiz 'Daily Quiz 1: Subject-Verb Agreement'.");
        }

        if (!await _context.Assignments.AnyAsync(a => a.Title == "Unit 2 Reading Task: Everyday Technology"))
        {
            var readingTask = new Assignment
            {
                ClassId = classId2,
                Title = "Unit 2 Reading Task: Everyday Technology",
                Instructions = "Read the excerpt on smart devices and summarize 3 advantages and 2 security risks in 80–120 words.",
                SkillAreaId = skills.GetValueOrDefault("Reading", skills.GetValueOrDefault("Grammar", 1)),
                Deadline = DateTimeOffset.UtcNow.AddDays(5),
                MaxScore = 20.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = true,
                MaxResubmissionCount = 1,
                MaxSubmissionFiles = 2,
                CreatedBy = mentorId
            };
            _context.Assignments.Add(readingTask);
            await _context.SaveChangesAsync();

            var submission = new Submission
            {
                AssignmentId = readingTask.Id,
                StudentId = studentId,
                AttemptNumber = 1,
                Status = SubmissionStatus.Submitted,
                SubmittedAt = DateTimeOffset.UtcNow.AddHours(-3),
                TextResponse = "Attached response summary analyzing smart home IoT benefits and privacy safeguards."
            };
            _context.Submissions.Add(submission);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded submitted assignment 'Unit 2 Reading Task: Everyday Technology'.");
        }

        if (!await _context.Assignments.AnyAsync(a => a.Title == "Vocabulary Quick Check 1: Hobbies & Free Time"))
        {
            var vocabDraft = new ExerciseDraftDto(
                Questions:
                [
                    new ExerciseQuestionDto(
                        Id: "vq1",
                        Kind: "SingleChoice",
                        Prompt: "Which word means 'spending time relaxing with friends outdoors'?",
                        Context: "",
                        Options: [new ExerciseOptionDto("A", "Picnicking"), new ExerciseOptionDto("B", "Overtime"), new ExerciseOptionDto("C", "Commuting"), new ExerciseOptionDto("D", "Filing")],
                        AcceptedAnswers: ["A"],
                        Points: 10.00m,
                        SourcePage: 1,
                        Reviewed: true
                    )
                ],
                ReviewedPages: [1],
                CoverageNotes: "Vocabulary check."
            );

            var overdueAssignment = new Assignment
            {
                ClassId = classId,
                Title = "Vocabulary Quick Check 1: Hobbies & Free Time",
                Instructions = "Quick vocabulary assessment on leisure activities. Note: this assignment has passed its due date.",
                SkillAreaId = skills.GetValueOrDefault("Vocabulary", skills.GetValueOrDefault("Grammar", 1)),
                Deadline = DateTimeOffset.UtcNow.AddDays(-2),
                MaxScore = 10.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = false,
                MaxResubmissionCount = 0,
                MaxSubmissionFiles = 1,
                CreatedBy = mentorId,
                Exercise = new AssignmentExercise
                {
                    SourceKey = "seed/vocab_check_1.docx",
                    SourceName = "Vocab_Check_1.docx",
                    SourceSha256 = "c3ab8ff13720e8ad9047dd39466b3c8974e592c2fa383d4a3960714caef0c4f2",
                    Status = "approved",
                    ApprovedAt = DateTimeOffset.UtcNow,
                    ApprovedBy = mentorId,
                    PagesJson = "[]",
                    DraftJson = ExerciseJson.Write(vocabDraft)
                }
            };
            _context.Assignments.Add(overdueAssignment);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded overdue assignment 'Vocabulary Quick Check 1: Hobbies & Free Time'.");
        }

        if (!await _context.Assignments.AnyAsync(a => a.Title == "Short Essay: Climate Change Solutions"))
        {
            var climateEssay = new Assignment
            {
                ClassId = classId2,
                Title = "Short Essay: Climate Change Solutions",
                Instructions = "Write an argumentative essay (150–200 words) discussing renewable energy adoption in developing nations.",
                SkillAreaId = skills.GetValueOrDefault("Writing", skills.GetValueOrDefault("Grammar", 1)),
                Deadline = DateTimeOffset.UtcNow.AddDays(12),
                MaxScore = 100.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = true,
                MaxResubmissionCount = 2,
                MaxSubmissionFiles = 2,
                CreatedBy = mentorId
            };
            _context.Assignments.Add(climateEssay);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded essay assignment 'Short Essay: Climate Change Solutions'.");
        }

        if (!await _context.Assignments.AnyAsync(a => a.Title == "Bài thi thử 30 câu: Comprehensive English Assessment Test"))
        {
            var test30Draft = Create30QuestionDraft();

            var test30Assignment = new Assignment
            {
                ClassId = classId,
                Title = "Bài thi thử 30 câu: Comprehensive English Assessment Test",
                Instructions = "Bài kiểm tra thử nghiệm 30 câu hỏi gồm đầy đủ các dạng: Trắc nghiệm (A/B/C/D), Đúng/Sai (True/False), Điền từ vào chỗ trống và Trả lời ngắn. Bạn có thể tự do chuyển câu hỏi ở danh sách bên trái, gắn sao ⭐ để xem lại câu phân vân và kiểm tra tiến độ làm bài.",
                SkillAreaId = skills.GetValueOrDefault("Grammar", 1),
                Deadline = DateTimeOffset.UtcNow.AddDays(30),
                MaxScore = 30.00m,
                Status = AssignmentStatus.Published,
                AllowLateSubmission = false,
                LatePenaltyPercent = 0.00m,
                AllowResubmission = true,
                MaxResubmissionCount = 2,
                MaxSubmissionFiles = 1,
                CreatedBy = mentorId,
                Exercise = new AssignmentExercise
                {
                    SourceKey = "seed/comprehensive_test_30q.docx",
                    SourceName = "Comprehensive_Test_30Q.docx",
                    SourceSha256 = "f3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b899",
                    Status = "approved",
                    ApprovedAt = DateTimeOffset.UtcNow,
                    ApprovedBy = mentorId,
                    PagesJson = "[]",
                    DraftJson = ExerciseJson.Write(test30Draft)
                }
            };

            _context.Assignments.Add(test30Assignment);

            if (classId2 != 0 && classId2 != classId && !await _context.Assignments.AnyAsync(a => a.ClassId == classId2 && a.Title == "Bài thi thử 30 câu: Comprehensive English Assessment Test"))
            {
                var test30Assignment2 = new Assignment
                {
                    ClassId = classId2,
                    Title = "Bài thi thử 30 câu: Comprehensive English Assessment Test",
                    Instructions = "Bài kiểm tra thử nghiệm 30 câu hỏi gồm đầy đủ các dạng: Trắc nghiệm (A/B/C/D), Đúng/Sai (True/False), Điền từ vào chỗ trống và Trả lời ngắn. Bạn có thể tự do chuyển câu hỏi ở danh sách bên trái, gắn sao ⭐ để xem lại câu phân vân và kiểm tra tiến độ làm bài.",
                    SkillAreaId = skills.GetValueOrDefault("Grammar", 1),
                    Deadline = DateTimeOffset.UtcNow.AddDays(30),
                    MaxScore = 30.00m,
                    Status = AssignmentStatus.Published,
                    AllowLateSubmission = false,
                    LatePenaltyPercent = 0.00m,
                    AllowResubmission = true,
                    MaxResubmissionCount = 2,
                    MaxSubmissionFiles = 1,
                    CreatedBy = mentorId,
                    Exercise = new AssignmentExercise
                    {
                        SourceKey = "seed/comprehensive_test_30q.docx",
                        SourceName = "Comprehensive_Test_30Q.docx",
                        SourceSha256 = "f3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b899",
                        Status = "approved",
                        ApprovedAt = DateTimeOffset.UtcNow,
                        ApprovedBy = mentorId,
                        PagesJson = "[]",
                        DraftJson = ExerciseJson.Write(test30Draft)
                    }
                };
                _context.Assignments.Add(test30Assignment2);
            }

            await _context.SaveChangesAsync();
            _logger.LogInformation("Seeded interactive assignment 'Bài thi thử 30 câu: Comprehensive English Assessment Test'.");
        }
    }

    private static ExerciseDraftDto Create30QuestionDraft()
    {
        return new ExerciseDraftDto(
            Questions:
            [
                new ExerciseQuestionDto(
                    Id: "q1",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct word to complete the sentence:\nIf you want to improve your fluency, you should _____ English every single day.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "practice"),
                        new ExerciseOptionDto("B", "practicing"),
                        new ExerciseOptionDto("C", "practiced"),
                        new ExerciseOptionDto("D", "practices")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q2",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct tense:\nBy the time we arrived at the cinema, the movie _____.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "already started"),
                        new ExerciseOptionDto("B", "has already started"),
                        new ExerciseOptionDto("C", "had already started"),
                        new ExerciseOptionDto("D", "will already start")
                    ],
                    AcceptedAnswers: ["C"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q3",
                    Kind: "SingleChoice",
                    Prompt: "Identify the correct preposition:\nShe is very passionate _____ environmental conservation and sustainable energy.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "about"),
                        new ExerciseOptionDto("B", "in"),
                        new ExerciseOptionDto("C", "with"),
                        new ExerciseOptionDto("D", "on")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q4",
                    Kind: "SingleChoice",
                    Prompt: "Choose the word with the CLOSEST meaning to 'meticulous':",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "careless"),
                        new ExerciseOptionDto("B", "extremely careful and precise"),
                        new ExerciseOptionDto("C", "rapid and hasty"),
                        new ExerciseOptionDto("D", "cheerful")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q5",
                    Kind: "TrueFalse",
                    Prompt: "Determine whether the following statement is True or False:\n\"The word 'information' is an uncountable noun in standard English and does not have a plural form 'informations'.\"",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "True"),
                        new ExerciseOptionDto("B", "False")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q6",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct modal verb:\nYou _____ touch that bare electrical wire; it carries high voltage and is extremely dangerous!",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "mustn't"),
                        new ExerciseOptionDto("B", "needn't"),
                        new ExerciseOptionDto("C", "won't"),
                        new ExerciseOptionDto("D", "don't have to")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q7",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct passive voice sentence:\n'Engineers built the suspension bridge in 1995.'",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "The suspension bridge was built in 1995."),
                        new ExerciseOptionDto("B", "The suspension bridge has been built in 1995."),
                        new ExerciseOptionDto("C", "The suspension bridge is built in 1995."),
                        new ExerciseOptionDto("D", "The suspension bridge was being built in 1995.")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q8",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct relative pronoun:\nThe professor _____ guest lecture we attended yesterday is a world-renowned geneticist.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "who"),
                        new ExerciseOptionDto("B", "whose"),
                        new ExerciseOptionDto("C", "whom"),
                        new ExerciseOptionDto("D", "which")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q9",
                    Kind: "ShortAnswer",
                    Prompt: "Fill in the past participle (V3) form of the irregular verb 'begin':\nBegin -> Began -> ______",
                    Context: "",
                    Options: [],
                    AcceptedAnswers: ["begun", "Begun"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q10",
                    Kind: "SingleChoice",
                    Prompt: "Select the sentence with the correct order of adjectives:",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "He bought a beautiful Italian leather jacket."),
                        new ExerciseOptionDto("B", "He bought an Italian beautiful leather jacket."),
                        new ExerciseOptionDto("C", "He bought a leather Italian beautiful jacket."),
                        new ExerciseOptionDto("D", "He bought a jacket leather beautiful Italian.")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q11",
                    Kind: "TrueFalse",
                    Prompt: "Determine whether the following statement is True or False:\n\"In a first conditional sentence (Type 1), the 'if' clause uses the future simple tense with 'will'.\"",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "True"),
                        new ExerciseOptionDto("B", "False")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q12",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct conjunction:\nWe decided to go on our camping trip _____ the weather forecast warned of heavy rain.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "although"),
                        new ExerciseOptionDto("B", "despite"),
                        new ExerciseOptionDto("C", "because"),
                        new ExerciseOptionDto("D", "in order to")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q13",
                    Kind: "SingleChoice",
                    Prompt: "Choose the appropriate phrasal verb:\nCould you please _____ the volume of the television? The baby has just fallen asleep.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "turn down"),
                        new ExerciseOptionDto("B", "turn up"),
                        new ExerciseOptionDto("C", "turn into"),
                        new ExerciseOptionDto("D", "turn out")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q14",
                    Kind: "FillBlank",
                    Prompt: "Complete the famous proverb:\nActions speak louder than ____.",
                    Context: "",
                    Options: [],
                    AcceptedAnswers: ["words", "Words"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q15",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct question tag:\nShe hardly ever arrives late to morning lectures, _____?",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "does she"),
                        new ExerciseOptionDto("B", "doesn't she"),
                        new ExerciseOptionDto("C", "is she"),
                        new ExerciseOptionDto("D", "isn't she")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q16",
                    Kind: "SingleChoice",
                    Prompt: "What does the common idiom 'once in a blue moon' signify?",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "Very frequently"),
                        new ExerciseOptionDto("B", "Very rarely"),
                        new ExerciseOptionDto("C", "During full moon nights"),
                        new ExerciseOptionDto("D", "Unpredictably")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q17",
                    Kind: "SingleChoice",
                    Prompt: "According to the passage, what key concerns do ethicists emphasize regarding artificial intelligence?",
                    Context: "Artificial Intelligence (AI) has rapidly transformed modern industries, from medical imaging diagnostics to real-time speech translation. While advocates praise unprecedented efficiency and technological breakthroughs, ethicists emphasize the critical importance of algorithmic transparency, fairness, and personal data privacy.",
                    Options:
                    [
                        new ExerciseOptionDto("A", "Low computational processing speeds"),
                        new ExerciseOptionDto("B", "Algorithmic transparency and personal data privacy"),
                        new ExerciseOptionDto("C", "Lack of practical commercial adoption"),
                        new ExerciseOptionDto("D", "Excessive electricity generation costs")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q18",
                    Kind: "TrueFalse",
                    Prompt: "Determine whether the statement is True or False based on the passage:\n\"Renewable energy sources accounted for less than a quarter of worldwide electricity generation in 2024.\"",
                    Context: "According to the Global Energy Transition Report, renewable power sources including solar photovoltaics and wind turbines supplied more than 30% of global electricity in 2024, setting a record milestone in clean power generation.",
                    Options:
                    [
                        new ExerciseOptionDto("A", "True"),
                        new ExerciseOptionDto("B", "False")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q19",
                    Kind: "ShortAnswer",
                    Prompt: "Provide the opposite (antonym) of the adjective 'generous':",
                    Context: "",
                    Options: [],
                    AcceptedAnswers: ["selfish", "stingy", "mean", "Selfish", "Stingy", "Mean"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q20",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct reported speech transformation:\nDirect speech: \"I am leaving for London tomorrow,\" David said.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "David said that he was leaving for London the next day."),
                        new ExerciseOptionDto("B", "David said that he is leaving for London tomorrow."),
                        new ExerciseOptionDto("C", "David said that I was leaving for London tomorrow."),
                        new ExerciseOptionDto("D", "David said that he had left for London the next day.")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q21",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct grammatical form to complete the email closing:\nI am really looking forward to _____ from you soon.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "hear"),
                        new ExerciseOptionDto("B", "hearing"),
                        new ExerciseOptionDto("C", "heard"),
                        new ExerciseOptionDto("D", "having heard")
                    ],
                    AcceptedAnswers: ["B"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q22",
                    Kind: "SingleChoice",
                    Prompt: "Choose the appropriate word:\nThe board of directors reached a unanimous _____ after three hours of rigorous discussion.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "decision"),
                        new ExerciseOptionDto("B", "decide"),
                        new ExerciseOptionDto("C", "decisive"),
                        new ExerciseOptionDto("D", "decisively")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q23",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct subject-verb agreement:\nNeither the project manager nor his assistants _____ informed about the schedule revision.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "were"),
                        new ExerciseOptionDto("B", "was"),
                        new ExerciseOptionDto("C", "has been"),
                        new ExerciseOptionDto("D", "is")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q24",
                    Kind: "TrueFalse",
                    Prompt: "Determine whether the following statement is True or False:\n\"The word 'fast' functions as both an adjective and an adverb, so 'fastly' is not standard English.\"",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "True"),
                        new ExerciseOptionDto("B", "False")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q25",
                    Kind: "ShortAnswer",
                    Prompt: "Fill in the comparative form of the irregular adjective 'bad':\nBad -> ______ -> Worst",
                    Context: "",
                    Options: [],
                    AcceptedAnswers: ["worse", "Worse"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q26",
                    Kind: "SingleChoice",
                    Prompt: "Choose the correct adjective:\nAdequate hydration and quality sleep are _____ to maintaining strong cognitive health.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "essential"),
                        new ExerciseOptionDto("B", "essentially"),
                        new ExerciseOptionDto("C", "essence"),
                        new ExerciseOptionDto("D", "essentialize")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q27",
                    Kind: "FillBlank",
                    Prompt: "Complete the proverb:\nBetter late than ____.",
                    Context: "",
                    Options: [],
                    AcceptedAnswers: ["never", "Never"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q28",
                    Kind: "SingleChoice",
                    Prompt: "Select the sentence with correct grammatical structure:",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "Despite having a mild fever, she successfully completed the race."),
                        new ExerciseOptionDto("B", "Despite she had a mild fever, she successfully completed the race."),
                        new ExerciseOptionDto("C", "In spite of she had a mild fever, she successfully completed the race."),
                        new ExerciseOptionDto("D", "Although having a fever, but she completed the race.")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q29",
                    Kind: "SingleChoice",
                    Prompt: "Choose the appropriate connector:\nHe spent months preparing for the certification; _____, he passed the examination with flying colors.",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "consequently"),
                        new ExerciseOptionDto("B", "however"),
                        new ExerciseOptionDto("C", "whereas"),
                        new ExerciseOptionDto("D", "in contrast")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                ),
                new ExerciseQuestionDto(
                    Id: "q30",
                    Kind: "SingleChoice",
                    Prompt: "What is the meaning of the phrase 'break the ice' in a group setting?",
                    Context: "",
                    Options:
                    [
                        new ExerciseOptionDto("A", "To help strangers feel more relaxed and start speaking with each other"),
                        new ExerciseOptionDto("B", "To physically crush ice in cold beverages"),
                        new ExerciseOptionDto("C", "To abruptly terminate a formal negotiation"),
                        new ExerciseOptionDto("D", "To express sharp criticism of an idea")
                    ],
                    AcceptedAnswers: ["A"],
                    Points: 1.00m,
                    SourcePage: 1,
                    Reviewed: true
                )
            ],
            ReviewedPages: [1],
            CoverageNotes: "30-question comprehensive practice test covering grammar, vocabulary, reading, idioms, and irregular forms."
        );
    }

    private async Task SeedClassSessionsAsync(long classId, long mentorId)
    {
        var candidateSessions = new List<Session>
        {
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 9, 28),
                StartTime = new TimeOnly(8, 30),
                EndTime = new TimeOnly(10, 0),
                Status = SessionStatus.Done,
                Notes = "Unit 1: Introductions & Present Simple Tense",
                MeetingLink = "https://meet.google.com/helix-ele01"
            },
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 9, 30),
                StartTime = new TimeOnly(8, 30),
                EndTime = new TimeOnly(10, 0),
                Status = SessionStatus.Done,
                Notes = "Unit 2: Daily Routines & Vocabulary Practice",
                MeetingLink = "https://meet.google.com/helix-ele01"
            },
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 10, 2),
                StartTime = new TimeOnly(8, 30),
                EndTime = new TimeOnly(10, 0),
                Status = SessionStatus.Done,
                Notes = "Unit 3: Describing Places & Giving Directions",
                MeetingLink = "https://meet.google.com/helix-ele01"
            },
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 10, 3),
                StartTime = new TimeOnly(19, 0),
                EndTime = new TimeOnly(20, 30),
                Status = SessionStatus.Upcoming,
                Notes = "Unit 4: Interactive Speaking & Group Discussions",
                MeetingLink = "https://meet.google.com/helix-ele01"
            },
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 10, 5),
                StartTime = new TimeOnly(8, 30),
                EndTime = new TimeOnly(10, 0),
                Status = SessionStatus.Upcoming,
                Notes = "Unit 5: Midterm Revision & Practice Test Walkthrough",
                MeetingLink = "https://meet.google.com/helix-ele01"
            },
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 10, 7),
                StartTime = new TimeOnly(8, 30),
                EndTime = new TimeOnly(10, 0),
                Status = SessionStatus.Upcoming,
                Notes = "Unit 6: Midterm Exam - Listening & Reading Comprehension",
                MeetingLink = "https://meet.google.com/helix-ele01"
            },
            new Session
            {
                ClassId = classId,
                MentorId = mentorId,
                SessionDate = new DateOnly(2026, 10, 9),
                StartTime = new TimeOnly(8, 30),
                EndTime = new TimeOnly(10, 0),
                Status = SessionStatus.Upcoming,
                Notes = "Unit 7: Test Result Feedback & Speaking Coaching",
                MeetingLink = "https://meet.google.com/helix-ele01"
            }
        };

        var addedCount = 0;
        foreach (var session in candidateSessions)
        {
            var alreadyExistsForClass = await _context.Sessions.AnyAsync(s =>
                s.ClassId == session.ClassId && s.SessionDate == session.SessionDate && s.StartTime == session.StartTime);
            if (alreadyExistsForClass) continue;

            var overlaps = await _context.Sessions.AnyAsync(s =>
                s.SessionDate == session.SessionDate &&
                s.Status != SessionStatus.Cancelled &&
                session.StartTime < s.EndTime && session.EndTime > s.StartTime &&
                (s.ClassId == session.ClassId || s.MentorId == session.MentorId));

            if (!overlaps)
            {
                try
                {
                    _context.Sessions.Add(session);
                    await _context.SaveChangesAsync();
                    addedCount++;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not seed session for {Date}: {Message}", session.SessionDate, ex.Message);
                }
            }
        }

        if (addedCount > 0)
        {
            _logger.LogInformation("Seeded {Count} class sessions for class {ClassId}.", addedCount, classId);
        }
    }
}


