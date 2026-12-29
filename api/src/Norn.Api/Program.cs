using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Accounts;
using Norn.Api.Modules.Board;
using Norn.Api.Modules.Hero;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Modules.Today;
using Norn.Api.Shared;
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
{
    // Enums travel as lowercase strings: "verdandi", "high" (design §6.1).
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
    // Numbers are only ever numbers, never "5" in quotes, so the contract can say so.
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
});
builder.Services.AddNornContract();                   // the API's description (design §6.6)

// ── Security (design §8) ────────────────────────────────────────────────────
// Keys that encrypt login cookies and CSRF tokens live in the database, not inside the
// container, so a redeploy doesn't log everyone out.
builder.Services.AddDataProtection()
    .SetApplicationName("Norn")
    .PersistKeysToDbContext<NornDbContext>();
builder.Services.AddNornRateLimits(builder.Configuration);
builder.Services.AddNornForwardedHeaders(builder.Configuration);

// ── Feature modules (design §3.1) ───────────────────────────────────────────
builder.Services.AddNornAccounts(builder.Environment);
builder.Services.Configure<RegistrationOptions>(builder.Configuration.GetSection(RegistrationOptions.Section));

// ── Health checks (design §6.5) ─────────────────────────────────────────────
//  /live  : is the process up? Runs no checks, so it never touches the database.
//  /ready : can we actually serve requests? Includes the database check.
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

var app = builder.Build();

// ── Admin commands (design §13.2) ───────────────────────────────────────────
// `migrate`: bring the database schema up to date, then exit. The deploy runs it before
// starting the new version: docker compose run --rm api migrate
if (args is ["migrate", ..])
{
    using var scope = app.Services.CreateScope();
    scope.ServiceProvider.GetRequiredService<NornDbContext>().Database.Migrate();
    app.Logger.LogInformation("Database is up to date.");
    return;
}

// `reset-password --email <email>`: Operator password reset (FR-AUTH-09, design §8.5).
if (args is ["reset-password", "--email", var resetEmail])
{
    Environment.ExitCode = await ResetPasswordCommand.RunAsync(
        app.Services, resetEmail, Console.Out, app.Logger, app.Services.GetRequiredService<TimeProvider>());
    return;
}
if (args is ["reset-password", ..])
{
    Console.WriteLine("Usage: reset-password --email member@example.com");
    Environment.ExitCode = 2;
    return;
}

app.UseForwardedHeaders();   // first, so everything after sees the real client IP (trusted proxies only)
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

// Local development only: bring the database schema up to date on startup.
// Production runs migrations as a separate deploy step instead (design §4, §13.4).
if (app.Environment.IsDevelopment())
{
    using var scope = app.Services.CreateScope();
    scope.ServiceProvider.GetRequiredService<NornDbContext>().Database.Migrate();
}

app.MapHealthChecks("/api/v1/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/api/v1/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });
// Which build is running: the git commit SHA baked into the image. The pipeline's smoke test waits for it.
var version = app.Configuration["NORN_VERSION"] ?? "dev";
app.MapGet("/api/v1/health/version", () => Results.Ok(new { version })).ExcludeFromDescription();   // for the pipeline, not the app

var api = app.MapGroup("/api/v1")
    .AddEndpointFilter<AntiforgeryFilter>()
    .AddEndpointFilter<MustChangePasswordFilter>();   // after an Operator reset, only /auth/* until a new password is chosen
api.MapAccounts();
api.MapSagas();
api.MapQuests();
api.MapTasks();
api.MapQuestLog();
api.MapBoard();
api.MapToday();
api.MapHero();

app.Run();

// Lets the integration tests start the app in memory with WebApplicationFactory<Program>.
public partial class Program;
