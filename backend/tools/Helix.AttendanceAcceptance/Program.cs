using Helix.AttendanceAcceptance;

try
{
    await new AcceptanceRunner().RunAsync(args);
}
catch (Exception exception)
{
    // Never print a connection string, token, or provider connection exception.
    Console.Error.WriteLine(exception is AcceptanceFailure
        ? exception.Message : $"Acceptance failed: {exception.GetType().Name}; SQLSTATE={(exception.GetBaseException() as Npgsql.PostgresException)?.SqlState ?? "n/a"}");
    Environment.ExitCode = 1;
}
