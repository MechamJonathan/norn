using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Accounts;
using Norn.Api.Modules.Board;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Shared.Health;
using Norn.Api.Shared.Persistence;
using Norn.Api.Shared.Security;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// ── Database ────────────────────────────────────────────────────────────────
// The connection string comes from configuration
// (appsettings.Development.json locally; environment variables in production, design §8.7).
var connectionString = builder.Configuration.GetConnectionString("Norn")
    ?? throw new InvalidOperationException("Connection string 'Norn' is not configured.");
builder.Services.AddNpgsqlDataSource(connectionString);
builder.Services.AddDbContext<NornDbContext>((services, options) => options
    .UseNpgsql(services.GetRequiredService<NpgsqlDataSource>())
    .UseSnakeCaseNamingConvention());

// ── Platform services ───────────────────────────────────────────────────────
builder.Services.AddSingleton(TimeProvider.System);   // never DateTime.Now in logic (design §10.3)
builder.Services.AddProblemDetails();                 // RFC 9457 error bodies (design §6.3)
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentMember, HttpCurrentMember>();
builder.Services.ConfigureHttpJsonOptions(options =>
    // Enums travel as lowercase strings: "verdandi", "high" (design §6.1).
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

// ── Feature modules (design §3.1) ───────────────────────────────────────────
builder.Services.AddNornAccounts(builder.Environment);

// ── Health checks (design §6.5) ─────────────────────────────────────────────
//  /live  : is the process up? Runs no checks, so it never touches the database.
//  /ready : can we actually serve requests? Includes the database check.
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseAuthentication();
app.UseAuthorization();

// Local development only: bring the database schema up to date on startup.
// Production runs migrations as a separate deploy step instead (design §4, §13.4).
if (app.Environment.IsDevelopment())
{
    using var scope = app.Services.CreateScope();
    scope.ServiceProvider.GetRequiredService<NornDbContext>().Database.Migrate();
}

app.MapHealthChecks("/api/v1/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/api/v1/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });

var api = app.MapGroup("/api/v1").AddEndpointFilter<AntiforgeryFilter>();
api.MapAccounts();
api.MapSagas();
api.MapQuests();
api.MapBoard();

app.Run();

// Lets the integration tests start the app in memory with WebApplicationFactory<Program>.
public partial class Program;
