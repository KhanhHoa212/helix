using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Helix.Infrastructure.Persistence.Migrations;

// These original Up/Down files were committed without Designer metadata.
// Restore EF discovery using their existing IDs; do not change their historical SQL.
[DbContext(typeof(ApplicationDbContext))]
[Migration("20260912100953_AddLearningProfile")]
partial class AddLearningProfile { }

[DbContext(typeof(ApplicationDbContext))]
[Migration("20260912143353_UpdateLearningProfileFields")]
partial class UpdateLearningProfileFields { }
