using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Academic.Deletion;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Npgsql;

/// <summary>
/// Deleting a program, a course or a class together with its contents on a real PostgreSQL database. Every table under the
/// root is emptied; its siblings, its parents and an unrelated tree are left exactly as they were; assessments, question
/// banks (including one with a delivery config and one with a catalog row, both guarded by triggers), materials and Hope School
/// batches survive unlinked; every storage object is queued for cleanup, including an export still being written. A wrong
/// name, a file still being converted, a foreign key tripped mid-delete and a submission file arriving mid-delete all delete
/// nothing. It makes its own database.
/// </summary>
internal static class NativeAcademicDeletionAcceptance
{
    private sealed record Actors(long Coordinator, long Mentor, long S1, long S2, int Skill);

    // Class A holds the operational state and the unlinkable records; B is a finished sibling in the same course; D sits in the
    // program's second course.
    private sealed record Tree(
        string Tag, long Program, long CourseOne, long CourseTwo, long ClassA, long ClassB, long ClassD,
        long BankProgram, long BankClass, long BankCatalog, long AssessmentProgram, long AssessmentClass, long AssessmentDelivered,
        long Material, long Batch, long Transfer, long SubmissionA);

    private static int _day;
    private static readonly DateTimeService Clock = new();

    internal static async Task RunAsync(NpgsqlConnection admin)
    {
        var name = "helix_academic_delete_" + Guid.NewGuid().ToString("N");
        await Exec(admin, "CREATE DATABASE \"" + name + "\"");
        var connection = new NpgsqlConnectionStringBuilder(admin.ConnectionString) { Database = name }.ConnectionString;
        ApplicationDbContext Open() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
        DeleteWithContentsCommandHandler Handler(ApplicationDbContext db) => new(db, Clock);
        _day = 0;
        try
        {
            Tree bystander, classTree, courseTree, programTree, raceTree;
            await using (var db = Open())
            {
                await db.Database.MigrateAsync();
                var coordinator = new User { FullName = "Delete coordinator", Email = "delete-coord@example.test", Role = UserRole.Coordinator, Status = UserStatus.Active };
                var mentor = new User { FullName = "Delete mentor", Email = "delete-mentor@example.test", Role = UserRole.Mentor, Status = UserStatus.Active };
                var s1 = new User { FullName = "Delete student one", Email = "delete-s1@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                var s2 = new User { FullName = "Delete student two", Email = "delete-s2@example.test", Role = UserRole.Student, Status = UserStatus.Active };
                db.Users.AddRange(coordinator, mentor, s1, s2);
                var skill = new SkillArea { Name = "Deletion skill" };
                db.SkillAreas.Add(skill);
                await db.SaveChangesAsync();
                var actors = new Actors(coordinator.Id, mentor.Id, s1.Id, s2.Id, skill.Id);
                bystander = await SeedAsync(db, connection, actors, "bystander");
                classTree = await SeedAsync(db, connection, actors, "class-root");
                courseTree = await SeedAsync(db, connection, actors, "course-root");
                programTree = await SeedAsync(db, connection, actors, "program-root");
                raceTree = await SeedAsync(db, connection, actors, "race");
            }

            // 1. The preview counts what each root removes, what it only unlinks, and what is still running.
            await using (var db = Open())
            {
                var viaClass = await AcademicDeletionScope.ReadAsync(db, new(AcademicDeletionKind.Class, bystander.ClassA), Clock.UtcNow, default)
                    ?? throw new InvalidOperationException("No impact for an existing class.");
                Require(viaClass == new AcademicDeletionImpact(AcademicDeletionKind.Class, bystander.ClassA, "Class A bystander",
                        Courses: 0, Classes: 1, EnrolledStudents: 2, Sessions: 2, AttendanceRecords: 2, Assignments: 1, Submissions: 1, SubmittedStudentWork: 1,
                        AssessmentsDetached: 2, QuestionBanksDetached: 2, MaterialsKept: 1, OperationalClasses: 1, UpcomingSessions: 1, ActiveEnrollments: 2),
                    "The class preview counted the wrong rows: " + viaClass);

                var viaCourse = await AcademicDeletionScope.ReadAsync(db, new(AcademicDeletionKind.Course, bystander.CourseOne), Clock.UtcNow, default)
                    ?? throw new InvalidOperationException("No impact for an existing course.");
                Require(viaCourse == new AcademicDeletionImpact(AcademicDeletionKind.Course, bystander.CourseOne, "Course one bystander",
                        Courses: 1, Classes: 2, EnrolledStudents: 2, Sessions: 3, AttendanceRecords: 3, Assignments: 2, Submissions: 2, SubmittedStudentWork: 2,
                        AssessmentsDetached: 2, QuestionBanksDetached: 2, MaterialsKept: 1, OperationalClasses: 1, UpcomingSessions: 1, ActiveEnrollments: 2),
                    "The course preview counted the wrong rows: " + viaCourse);

                // A program also frees what hangs on the program itself, so its assessment and bank count too.
                var viaProgram = await AcademicDeletionScope.ReadAsync(db, new(AcademicDeletionKind.Program, bystander.Program), Clock.UtcNow, default)
                    ?? throw new InvalidOperationException("No impact for an existing program.");
                Require(viaProgram == new AcademicDeletionImpact(AcademicDeletionKind.Program, bystander.Program, "Program bystander",
                        Courses: 2, Classes: 3, EnrolledStudents: 2, Sessions: 4, AttendanceRecords: 4, Assignments: 3, Submissions: 3, SubmittedStudentWork: 3,
                        AssessmentsDetached: 3, QuestionBanksDetached: 3, MaterialsKept: 1, OperationalClasses: 1, UpcomingSessions: 1, ActiveEnrollments: 2),
                    "The program preview counted the wrong rows: " + viaProgram);

                foreach (var kind in Enum.GetValues<AcademicDeletionKind>())
                    Require(await AcademicDeletionScope.ReadAsync(db, new(kind, 999_999), Clock.UtcNow, default) is null, "An unknown " + kind + " must have no impact.");
            }
            Console.WriteLine("PASS the preview counts the contents, the unlinked records and what is still running, for each root");

            var classBefore = await SnapshotAllAsync(Open, classTree);

            // 2. A wrong typed name deletes nothing, whatever the kind.
            await using (var db = Open())
            {
                var rejected = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Class, classTree.ClassA, "class a class-root"), default));
                Require(rejected.Code == AcademicDeletionConflictCodes.ConfirmationMismatch, "A wrong name must be refused with its own code.");
                rejected = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Course, courseTree.CourseOne, "Class A course-root"), default));
                Require(rejected.Code == AcademicDeletionConflictCodes.ConfirmationMismatch, "The name of another kind of record must be refused.");
                rejected = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Program, programTree.Program, "Program program-root."), default));
                Require(rejected.Code == AcademicDeletionConflictCodes.ConfirmationMismatch, "A name with a stray character must be refused.");
            }
            Require(await SnapshotAllAsync(Open, classTree) == classBefore, "A refused delete removed or changed rows.");
            Console.WriteLine("PASS a wrong typed name deletes nothing");

            // 3. A file still being converted inside the root blocks it; a file converting in a sibling class does not.
            await SetExerciseStatusAsync(Open, classTree.ClassA, "processing");
            await using (var db = Open())
            {
                var blocked = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Class, classTree.ClassA, "Class A class-root"), default));
                Require(blocked.Code == AcademicDeletionConflictCodes.ExerciseProcessing, "A converting file must block its class.");
                blocked = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Course, classTree.CourseOne, "Course one class-root"), default));
                Require(blocked.Code == AcademicDeletionConflictCodes.ExerciseProcessing, "A converting file must block its course.");
                blocked = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Program, classTree.Program, "Program class-root"), default));
                Require(blocked.Code == AcademicDeletionConflictCodes.ExerciseProcessing, "A converting file must block its program.");
            }
            await SetExerciseStatusAsync(Open, classTree.ClassA, "approved");
            Console.WriteLine("PASS a file still being converted blocks the class, the course and the program that contain it");

            // 3b. A row that appears under the class after the preview (a stand-in table pointing at it) trips a foreign key
            //     mid-delete: a retry message, and everything, journal and unlinking included, rolls back. A sibling class's
            //     converting file does not stop this class from being tried.
            await ExecOn(connection, "CREATE TABLE zz_blocker (class_id bigint NOT NULL REFERENCES classes(class_id))");
            await ExecOn(connection, $"INSERT INTO zz_blocker VALUES({classTree.ClassA})");
            await SetExerciseStatusAsync(Open, classTree.ClassB, "processing");
            await using (var db = Open())
            {
                var changed = await Throws<ConflictException>(() => Handler(db).Handle(new(AcademicDeletionKind.Class, classTree.ClassA, "Class A class-root"), default));
                Require(changed.Code == AcademicDeletionConflictCodes.Changed, "A foreign key tripped mid-delete must be reported as a changed record.");
            }
            await SetExerciseStatusAsync(Open, classTree.ClassB, "approved");
            await using (var db = Open())
                Require(!await db.AssignmentFileDeletions.AnyAsync(), "A failed delete must not leave storage cleanup queued.");
            Require(await SnapshotAllAsync(Open, classTree) == classBefore, "A failed delete must roll back completely, unlinking included.");
            await ExecOn(connection, "DROP TABLE zz_blocker");
            Console.WriteLine("PASS a foreign key tripped mid-delete rolls everything back and asks for a retry");

            // 4. A submission file arriving mid-delete. The insert holds a share lock on its submission, so the delete
            //    blocks there after it has read its file keys; once the insert commits, Serializable refuses the delete
            //    rather than let the new file's storage object become an orphan nobody queued.
            await using (var holder = Open())
            {
                await using var insert = await holder.Database.BeginTransactionAsync();
                holder.SubmissionFiles.Add(new SubmissionFile { SubmissionId = raceTree.SubmissionA, FileName = "late.docx", FileUrl = $"uploads/{raceTree.Tag}/A/late.docx" });
                await holder.SaveChangesAsync();
                await using var racing = Open();
                var delete = Handler(racing).Handle(new(AcademicDeletionKind.Class, raceTree.ClassA, "Class A race"), default);
                await WaitUntilBlockedAsync(connection, delete);
                await insert.CommitAsync();
                var raced = await Throws<ConflictException>(() => delete);
                Require(raced.Code == AcademicDeletionConflictCodes.Changed, "A submission file arriving mid-delete must make the delete retryable.");
            }
            await using (var db = Open())
            {
                Require(await db.Classes.AnyAsync(c => c.Id == raceTree.ClassA), "A refused concurrent delete removed the class.");
                Require(!await db.AssignmentFileDeletions.AnyAsync(), "A refused concurrent delete queued storage cleanup.");
            }
            await using (var db = Open())
                await Handler(db).Handle(new(AcademicDeletionKind.Class, raceTree.ClassA, "Class A race"), default);
            await using (var db = Open())
            {
                var late = await db.AssignmentFileDeletions.AnyAsync(j => j.StorageKey == $"uploads/{raceTree.Tag}/A/late.docx");
                Require(late, "After the retry the late file's storage object must be queued for removal.");
            }
            await ClearJournalAsync(Open);
            Console.WriteLine("PASS a submission file arriving mid-delete refuses the delete, and the retry queues that file too");

            // 5. Deleting a class: only that class and what hangs under it go.
            var bystanderBefore = await SnapshotAllAsync(Open, bystander);
            await using (var db = Open())
            {
                var done = await Handler(db).Handle(new(AcademicDeletionKind.Class, classTree.ClassA, "  Class A class-root "), default);
                Require(done is { Kind: AcademicDeletionKind.Class, Classes: 1, Courses: 0, Submissions: 1 }, "The result must report what was removed: " + done);
            }
            await VerifyAsync(Open, classTree, removed: ["A"], courseOneGone: false, courseTwoGone: false, programGone: false, programLinksKept: true);
            await VerifyJournalAsync(Open, classTree, ["A"], withExport: true);
            Console.WriteLine("PASS deleting a class removes only that class and queues its files, including the export still being written");

            // 6. Deleting a course: its classes go, the other course and the program stay.
            await ClearJournalAsync(Open);
            await using (var db = Open())
            {
                var done = await Handler(db).Handle(new(AcademicDeletionKind.Course, courseTree.CourseOne, " Course one course-root"), default);
                Require(done is { Kind: AcademicDeletionKind.Course, Courses: 1, Classes: 2 }, "The result must report what was removed: " + done);
            }
            await VerifyAsync(Open, courseTree, removed: ["A", "B"], courseOneGone: true, courseTwoGone: false, programGone: false, programLinksKept: true);
            await VerifyJournalAsync(Open, courseTree, ["A", "B"], withExport: true);
            Console.WriteLine("PASS deleting a course removes its classes and attendance policy, and keeps the other course and the program");

            // 7. Deleting a program: everything under it goes and both links of what survives are cleared.
            await ClearJournalAsync(Open);
            await using (var db = Open())
            {
                var done = await Handler(db).Handle(new(AcademicDeletionKind.Program, programTree.Program, "Program program-root"), default);
                Require(done is { Kind: AcademicDeletionKind.Program, Courses: 2, Classes: 3 }, "The result must report what was removed: " + done);
            }
            await VerifyAsync(Open, programTree, removed: ["A", "B", "D"], courseOneGone: true, courseTwoGone: true, programGone: true, programLinksKept: false);
            await VerifyJournalAsync(Open, programTree, ["A", "B", "D"], withExport: true);
            Console.WriteLine("PASS deleting a program removes everything under it and clears the program links of what survives");

            // 8. Nothing outside the three roots changed, and deleting again is a not-found.
            Require(await SnapshotAllAsync(Open, bystander) == bystanderBefore, "The untouched tree changed.");
            await using (var db = Open())
            {
                await Throws<NotFoundException>(() => Handler(db).Handle(new(AcademicDeletionKind.Class, classTree.ClassA, "Class A class-root"), default));
                await Throws<NotFoundException>(() => Handler(db).Handle(new(AcademicDeletionKind.Course, courseTree.CourseOne, "Course one course-root"), default));
                await Throws<NotFoundException>(() => Handler(db).Handle(new(AcademicDeletionKind.Program, programTree.Program, "Program program-root"), default));
            }
            Console.WriteLine("PASS an unrelated tree is untouched and deleting twice is a not-found");
        }
        finally
        {
            await Exec(admin, "DROP DATABASE IF EXISTS \"" + name + "\" WITH (FORCE)");
        }
    }

    // ---------------------------------------------------------------------------------------------------------------- seed

    private static async Task<Tree> SeedAsync(ApplicationDbContext db, string connection, Actors a, string tag)
    {
        var program = new Helix.Domain.Entities.Program { Name = "Program " + tag, Status = ProgramStatus.Active, CoordinatorId = a.Coordinator };
        var courseOne = new Course { Name = "Course one " + tag, Program = program, Level = CourseLevel.Beginner };
        var courseTwo = new Course { Name = "Course two " + tag, Program = program, Level = CourseLevel.Beginner };
        var clsA = new Class { Name = "Class A " + tag, Course = courseOne, MentorId = a.Mentor, Status = ClassStatus.InProgress };
        var clsB = new Class { Name = "Class B " + tag, Course = courseOne, MentorId = a.Mentor, Status = ClassStatus.Completed };
        var clsD = new Class { Name = "Class D " + tag, Course = courseTwo, MentorId = a.Mentor, Status = ClassStatus.Completed };
        db.Classes.AddRange(clsA, clsB, clsD);
        db.CourseAttendancePolicies.AddRange(
            new CourseAttendancePolicy { Course = courseOne, MaxAbsences = 3, UpdatedBy = a.Coordinator, UpdatedAt = DateTimeOffset.UtcNow },
            new CourseAttendancePolicy { Course = courseTwo, MaxAbsences = 3, UpdatedBy = a.Coordinator, UpdatedAt = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();

        // The enrollment of student two in B is a finished transfer into A: deleting A must only lose that pointer.
        db.Enrollments.Add(new Enrollment { StudentId = a.S2, ClassId = clsB.Id, Status = EnrollmentStatus.Transferred, TransferredToClassId = clsA.Id });
        var submissionA = await SeedClassAsync(db, a, clsA, tag, "A", operational: true);
        await SeedClassAsync(db, a, clsB, tag, "B", operational: false);
        await SeedClassAsync(db, a, clsD, tag, "D", operational: false);

        var material = new Material { Title = "Handout " + tag, FileType = FileType.Pdf, FileUrl = $"uploads/{tag}/handout.pdf", SkillAreaId = a.Skill, ClassId = clsA.Id, UploadedBy = a.Mentor };
        db.Materials.Add(material);
        await db.SaveChangesAsync();
        var session = await db.Sessions.FirstAsync(s => s.ClassId == clsA.Id);
        db.ClassMaterials.Add(new ClassMaterial { ClassId = clsA.Id, MaterialId = material.Id, AttachedBy = a.Mentor });
        db.SessionMaterials.Add(new SessionMaterial { SessionId = session.Id, MaterialId = material.Id, AttachedBy = a.Mentor });

        // A program bank, a class bank (also tied to the program) and a bank with a catalog row, which a trigger guards.
        var bankProgram = new QuestionBank { Name = "Program bank " + tag, Type = BankType.Placement, OwnerId = a.Coordinator, ProgramId = program.Id };
        var bankClass = new QuestionBank { Name = "Class bank " + tag, Type = BankType.Class, OwnerId = a.Mentor, ClassId = clsA.Id, ProgramId = program.Id };
        var bankCatalog = new QuestionBank { Name = "Catalog bank " + tag, Type = BankType.Placement, OwnerId = a.Coordinator, ClassId = clsA.Id, ProgramId = program.Id };
        db.QuestionBanks.AddRange(bankProgram, bankClass, bankCatalog);
        await db.SaveChangesAsync();
        db.CatalogBanks.Add(new CatalogBank { BankId = bankCatalog.Id, Status = "Active", ManagedBy = a.Coordinator, ManagementScope = "Legacy" });
        var byProgram = new Assessment { Title = "Program placement " + tag, Purpose = AssessmentPurpose.Placement, BankId = bankProgram.Id, ProgramId = program.Id, TimeLimitMinutes = 30, CreatedBy = a.Coordinator };
        var byClass = new Assessment { Title = "Class test " + tag, Purpose = AssessmentPurpose.ClassTest, BankId = bankClass.Id, ClassId = clsA.Id, ProgramId = program.Id, TimeLimitMinutes = 30, CreatedBy = a.Mentor };
        var delivered = new Assessment { Title = "Delivered placement " + tag, Purpose = AssessmentPurpose.Placement, BankId = bankCatalog.Id, ClassId = clsA.Id, ProgramId = program.Id, TimeLimitMinutes = 30, CreatedBy = a.Coordinator };
        db.Assessments.AddRange(byProgram, byClass, delivered);
        var batch = new ImportBatch { SubmittedById = a.Coordinator, ClassId = clsA.Id, ClientRequestId = Guid.NewGuid(), PayloadHash = "hash-" + tag, TotalRecords = 2, Status = ImportBatchStatus.Pending };
        db.ImportBatches.Add(batch);
        await db.SaveChangesAsync();
        var transfer = await db.Enrollments.SingleAsync(e => e.ClassId == clsB.Id && e.Status == EnrollmentStatus.Transferred);

        // A published blueprint and a delivery config make this assessment's identity columns immutable (bank, purpose, staging).
        await using (var cn = new NpgsqlConnection(connection))
        {
            await cn.OpenAsync();
            var blueprint = await Scalar(cn, $@"
                INSERT INTO placement_blueprint_versions(code,version_number,bank_id,scope_key,status,schema_version,algorithm_version,coverage_json,routing_json,stopping_policy_json,time_policy_json,release_policy_json,created_by,created_at,updated_at)
                VALUES('delete:{tag}',1,{bankCatalog.Id},'delete:{tag}','Draft',1,'','{{}}','{{}}','{{}}','{{}}','{{}}',{a.Coordinator},now(),now()) RETURNING id");
            await Exec(cn, $@"
                UPDATE placement_blueprint_versions SET algorithm_version='synthetic-rule-v1',coverage_json='{{""skillAreaIds"":[{a.Skill}]}}',routing_json='{{""pilotMode"":false}}',stopping_policy_json='{{""minItems"":1,""maxItems"":12}}',time_policy_json='{{""audio"":{{""allowedPlays"":2}}}}',release_policy_json='{{""mode"":""None""}}' WHERE id={blueprint};
                UPDATE placement_blueprint_versions SET status='Published' WHERE id={blueprint};
                INSERT INTO assessment_delivery_configs(assessment_id,blueprint_version_id,created_at,updated_at) VALUES({delivered.Id},{blueprint},now(),now());");
        }

        return new Tree(tag, program.Id, courseOne.Id, courseTwo.Id, clsA.Id, clsB.Id, clsD.Id, bankProgram.Id, bankClass.Id, bankCatalog.Id,
            byProgram.Id, byClass.Id, delivered.Id, material.Id, batch.Id, transfer.Id, submissionA);
    }

    // One enrollment, a finished session with attendance, an assignment with a graded submission and its files. The operational
    // class also has a second student, a session still ahead, and an export that is still being written.
    private static async Task<long> SeedClassAsync(ApplicationDbContext db, Actors a, Class cls, string tag, string label, bool operational)
    {
        db.Enrollments.Add(new Enrollment { StudentId = a.S1, ClassId = cls.Id });
        if (operational) db.Enrollments.Add(new Enrollment { StudentId = a.S2, ClassId = cls.Id });
        var finished = new Session { ClassId = cls.Id, MentorId = a.Mentor, SessionDate = new DateOnly(2026, 1, 1).AddDays(_day++), StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(10, 0) };
        db.Sessions.Add(finished);
        Session? ahead = null;
        if (operational)
        {
            ahead = new Session { ClassId = cls.Id, MentorId = a.Mentor, SessionDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(5 + _day++), StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(10, 0) };
            db.Sessions.Add(ahead);
        }
        await db.SaveChangesAsync();
        db.AttendanceRecords.Add(new AttendanceRecord { SessionId = finished.Id, StudentId = a.S1, Status = AttendanceStatus.Present });
        if (ahead is not null) db.AttendanceRecords.Add(new AttendanceRecord { SessionId = ahead.Id, StudentId = a.S1, Status = AttendanceStatus.Present });

        var assignment = new Assignment { ClassId = cls.Id, Title = $"Essay {label} {tag}", SkillAreaId = a.Skill, Deadline = DateTimeOffset.UtcNow.AddDays(7), CreatedBy = a.Mentor, Status = AssignmentStatus.Published };
        db.Assignments.Add(assignment);
        await db.SaveChangesAsync();
        var submission = new Submission { AssignmentId = assignment.Id, StudentId = a.S1, Status = SubmissionStatus.Graded, SubmittedAt = DateTimeOffset.UtcNow };
        db.Submissions.Add(submission);
        db.AssignmentAttachments.Add(new AssignmentAttachment { AssignmentId = assignment.Id, FileName = "brief.pdf", FileUrl = $"uploads/{tag}/{label}/brief.pdf" });
        db.AssignmentExercises.Add(new AssignmentExercise { AssignmentId = assignment.Id, SourceKey = $"uploads/{tag}/{label}/exercise.pdf", SourceName = "exercise.pdf", SourceSha256 = new string('a', 64), Status = "approved" });
        db.Notifications.Add(new Notification { UserId = a.S1, Type = NotificationType.NewAssignment, Title = tag + "-" + label, LinkUrl = "/student/assignments/" + assignment.Id });
        await db.SaveChangesAsync();
        db.SubmissionFiles.Add(new SubmissionFile { SubmissionId = submission.Id, FileName = "work.docx", FileUrl = $"uploads/{tag}/{label}/work.docx" });
        db.Grades.Add(new Grade { SubmissionId = submission.Id, Score = 80, Feedback = "Good", GradedBy = a.Mentor });
        if (operational)
            db.AttendanceExports.Add(new AttendanceExport
            {
                ClassId = cls.Id, RequestedBy = a.Coordinator, FromDate = new DateOnly(2026, 1, 1), ToDate = new DateOnly(2026, 12, 31),
                RequestKey = "export-" + tag, Status = "Processing", ProcessingStartedAt = DateTimeOffset.UtcNow, StorageKey = $"exports/{tag}/a.csv",
            });
        await db.SaveChangesAsync();
        return submission.Id;
    }

    // ------------------------------------------------------------------------------------------------------------- checks

    private static string[] KeysOf(string tag, string[] labels, bool withExport) => labels
        .SelectMany(l => new[] { $"uploads/{tag}/{l}/brief.pdf", $"uploads/{tag}/{l}/exercise.pdf", $"uploads/{tag}/{l}/work.docx" })
        .Concat(withExport && labels.Contains("A") ? new[] { $"exports/{tag}/a.csv" } : Array.Empty<string>())
        .Order().ToArray();

    private static async Task VerifyJournalAsync(Func<ApplicationDbContext> open, Tree t, string[] removed, bool withExport)
    {
        await using var db = open();
        var keys = (await db.AssignmentFileDeletions.Select(j => j.StorageKey).Distinct().ToListAsync()).Order().ToArray();
        var expected = KeysOf(t.Tag, removed, withExport);
        Require(keys.SequenceEqual(expected),
            $"The storage cleanup journal must list exactly the removed files.\n  expected: {string.Join(", ", expected)}\n  actual:   {string.Join(", ", keys)}");
    }

    private static async Task VerifyAsync(Func<ApplicationDbContext> open, Tree t, string[] removed, bool courseOneGone, bool courseTwoGone, bool programGone, bool programLinksKept)
    {
        var classes = new Dictionary<string, long> { ["A"] = t.ClassA, ["B"] = t.ClassB, ["D"] = t.ClassD };
        await using var db = open();
        Require(await db.Programs.AnyAsync(p => p.Id == t.Program) == !programGone, "The program should " + (programGone ? "be gone." : "still be there."));
        Require(await db.Courses.AnyAsync(c => c.Id == t.CourseOne) == !courseOneGone, "Course one should " + (courseOneGone ? "be gone." : "still be there."));
        Require(await db.Courses.AnyAsync(c => c.Id == t.CourseTwo) == !courseTwoGone, "Course two should " + (courseTwoGone ? "be gone." : "still be there."));
        Require(await db.CourseAttendancePolicies.AnyAsync(p => p.CourseId == t.CourseOne) == !courseOneGone, "Course one's attendance policy must follow the course.");
        Require(await db.CourseAttendancePolicies.AnyAsync(p => p.CourseId == t.CourseTwo) == !courseTwoGone, "Course two's attendance policy must follow the course.");
        foreach (var (label, id) in classes)
        {
            var counts = await ClassCountsAsync(db, id);
            var notifications = await db.Notifications.CountAsync(n => n.Title == t.Tag + "-" + label);
            if (removed.Contains(label))
                Require(counts.All(c => c == 0) && notifications == 0, $"Class {label} must be empty, got {string.Join('/', counts)} and {notifications} notification(s).");
            else
                Require(counts[0] == 1 && counts[1] > 0 && counts[2] > 0 && counts[3] > 0 && counts[4] == 1 && counts[5] == 1 && counts[6] == 1 && counts[7] == 1
                    && counts[8] == 1 && counts[9] == 1 && notifications == 1,
                    $"Class {label} lost rows: {string.Join('/', counts)}, {notifications} notification(s).");
        }

        // What must survive is unlinked, not deleted. Under a class or a course the program link stays.
        var classRemoved = removed.Contains("A");
        foreach (var id in new[] { t.AssessmentClass, t.AssessmentDelivered })
        {
            var assessment = await db.Assessments.AsNoTracking().SingleAsync(x => x.Id == id);
            Require((assessment.ClassId is null) == classRemoved, "An assessment's class link must be cleared exactly when its class goes.");
            Require((assessment.ProgramId is not null) == programLinksKept, "An assessment's program link: expected " + (programLinksKept ? "kept" : "cleared") + ".");
        }
        var program = await db.Assessments.AsNoTracking().SingleAsync(x => x.Id == t.AssessmentProgram);
        Require((program.ProgramId is not null) == programLinksKept, "The program-level assessment: expected its link " + (programLinksKept ? "kept." : "cleared."));
        foreach (var id in new[] { t.BankClass, t.BankCatalog })
        {
            var bank = await db.QuestionBanks.AsNoTracking().SingleAsync(x => x.Id == id);
            Require((bank.ClassId is null) == classRemoved, "A bank's class link must be cleared exactly when its class goes.");
            Require((bank.ProgramId is not null) == programLinksKept, "A bank's program link: expected " + (programLinksKept ? "kept." : "cleared."));
        }
        var programBank = await db.QuestionBanks.AsNoTracking().SingleAsync(x => x.Id == t.BankProgram);
        Require((programBank.ProgramId is not null) == programLinksKept, "The program-level bank: expected its link " + (programLinksKept ? "kept." : "cleared."));
        Require(await db.AssessmentDeliveryConfigs.AnyAsync(c => c.AssessmentId == t.AssessmentDelivered), "The delivery config must survive.");
        Require(await db.CatalogBanks.AnyAsync(c => c.BankId == t.BankCatalog), "The catalog bank row must survive.");
        Require(await db.Materials.AnyAsync(m => m.Id == t.Material && (m.ClassId == null) == classRemoved), "The material must survive and lose its class exactly when its class goes.");
        Require(await db.ImportBatches.AnyAsync(b => b.Id == t.Batch && (b.ClassId == null) == classRemoved), "The Hope School batch must survive and lose its class exactly when its class goes.");
        // The transfer row lives in class B and points at class A: it goes with B, or else only loses its pointer.
        var transfer = await db.Enrollments.SingleOrDefaultAsync(e => e.Id == t.Transfer);
        if (removed.Contains("B")) Require(transfer is null, "The transfer row inside a deleted class must go with it.");
        else Require(transfer is not null && (transfer.TransferredToClassId is null) == classRemoved,
            "A transfer into a deleted class must lose its pointer, not block the delete.");
    }

    private static async Task<int[]> ClassCountsAsync(ApplicationDbContext db, long classId)
    {
        var sessions = db.Sessions.Where(s => s.ClassId == classId);
        var assignments = db.Assignments.Where(x => x.ClassId == classId);
        var submissions = db.Submissions.Where(s => assignments.Any(x => x.Id == s.AssignmentId));
        return
        [
            await db.Classes.CountAsync(c => c.Id == classId),
            await db.Enrollments.CountAsync(e => e.ClassId == classId),
            await sessions.CountAsync(),
            await db.AttendanceRecords.CountAsync(r => sessions.Any(s => s.Id == r.SessionId)),
            await assignments.CountAsync(),
            await submissions.CountAsync(),
            await db.SubmissionFiles.CountAsync(f => submissions.Any(s => s.Id == f.SubmissionId)),
            await db.Grades.CountAsync(g => submissions.Any(s => s.Id == g.SubmissionId)),
            await db.AssignmentAttachments.CountAsync(x => assignments.Any(a => a.Id == x.AssignmentId)),
            await db.AssignmentExercises.CountAsync(x => assignments.Any(a => a.Id == x.AssignmentId)),
            await db.AttendanceExports.CountAsync(e => e.ClassId == classId),
            await db.ClassMaterials.CountAsync(m => m.ClassId == classId),
        ];
    }

    // A fingerprint of everything a tree owns, to prove a refused or unrelated delete changed nothing.
    private static async Task<string> SnapshotAllAsync(Func<ApplicationDbContext> open, Tree t)
    {
        await using var db = open();
        var parts = new List<string>();
        foreach (var id in new[] { t.ClassA, t.ClassB, t.ClassD }) parts.Add(string.Join('/', await ClassCountsAsync(db, id)));
        parts.Add(string.Join('/', await db.Programs.CountAsync(p => p.Id == t.Program), await db.Courses.CountAsync(c => c.ProgramId == t.Program),
            await db.CourseAttendancePolicies.CountAsync(p => p.Course.ProgramId == t.Program)));
        foreach (var a in await db.Assessments.AsNoTracking().Where(x => x.Id == t.AssessmentProgram || x.Id == t.AssessmentClass || x.Id == t.AssessmentDelivered).OrderBy(x => x.Id).ToListAsync())
            parts.Add($"a{a.Id}:{a.ProgramId}:{a.ClassId}");
        foreach (var b in await db.QuestionBanks.AsNoTracking().Where(x => x.Id == t.BankProgram || x.Id == t.BankClass || x.Id == t.BankCatalog).OrderBy(x => x.Id).ToListAsync())
            parts.Add($"b{b.Id}:{b.ProgramId}:{b.ClassId}");
        parts.Add("m:" + await db.Materials.Where(m => m.Id == t.Material).Select(m => m.ClassId).SingleAsync());
        parts.Add("i:" + await db.ImportBatches.Where(b => b.Id == t.Batch).Select(b => b.ClassId).SingleAsync());
        parts.Add("t:" + await db.Enrollments.Where(e => e.Id == t.Transfer).Select(e => e.TransferredToClassId).SingleAsync());
        return string.Join('|', parts);
    }

    // ------------------------------------------------------------------------------------------------------------ helpers

    private static async Task SetExerciseStatusAsync(Func<ApplicationDbContext> open, long classId, string status)
    {
        await using var db = open();
        await db.AssignmentExercises.Where(x => db.Assignments.Any(a => a.Id == x.AssignmentId && a.ClassId == classId))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, status));
    }

    private static async Task ClearJournalAsync(Func<ApplicationDbContext> open)
    {
        await using var db = open();
        await db.AssignmentFileDeletions.ExecuteDeleteAsync();
    }

    // Waits until some other backend is waiting on a lock, which is the delete blocked behind the uncommitted insert.
    private static async Task WaitUntilBlockedAsync(string connection, Task delete)
    {
        for (var attempt = 0; attempt < 100; attempt++)
        {
            Require(!delete.IsCompleted, "The delete finished instead of waiting for the in-flight insert: " + (delete.IsFaulted ? delete.Exception!.GetBaseException().Message : "no error"));
            await using var cn = new NpgsqlConnection(connection);
            await cn.OpenAsync();
            await using var cmd = new NpgsqlCommand("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'", cn);
            if (Convert.ToInt64(await cmd.ExecuteScalarAsync()) > 0) return;
            await Task.Delay(100);
        }
        throw new InvalidOperationException("The delete never started waiting on the in-flight insert.");
    }

    private static async Task<T> Throws<T>(Func<Task> action) where T : Exception
    {
        try { await action(); }
        catch (T expected) { return expected; }
        throw new InvalidOperationException("Expected " + typeof(T).Name + " but nothing was thrown.");
    }

    private static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }

    private static async Task ExecOn(string connectionString, string sql) { await using var cn = new NpgsqlConnection(connectionString); await cn.OpenAsync(); await Exec(cn, sql); }

    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); await c.ExecuteNonQueryAsync(); }

    private static async Task<object?> Scalar(NpgsqlConnection cn, string sql) { await using var c = new NpgsqlCommand(sql, cn); return await c.ExecuteScalarAsync(); }
}
