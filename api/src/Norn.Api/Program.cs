using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Norn.Api.Shared.Health;

var builder = WebApplication.CreateBuilder(args);

// PostgreSQL connection pool. The connection string comes from configuration
// (appsettings.Development.json locally; environment variables in production, design §8.7).
var connectionString = builder.Configuration.GetConnectionString("Norn")
    ?? throw new InvalidOperationException("Connection string 'Norn' is not configured.");
builder.Services.AddNpgsqlDataSource(connectionString);

// Health checks (design §6.5):
//  - /live  : is the process up? Runs no checks, so it never touches the database.
//  - /ready : can we actually serve requests? Includes the database check.
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

var app = builder.Build();

app.MapHealthChecks("/api/v1/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/api/v1/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });

app.Run();

// Lets the integration tests start the app in memory with WebApplicationFactory<Program>.
public partial class Program;
