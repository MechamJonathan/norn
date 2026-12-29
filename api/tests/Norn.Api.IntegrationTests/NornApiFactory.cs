using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Norn.Api.Shared.Persistence;
using Testcontainers.PostgreSql;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// Starts the real API in memory, pointed at a throwaway PostgreSQL 17 container
/// (design §12.2: real database, same major version as production, no mocks).
/// One container is shared by every test class that uses this fixture; tests stay
/// independent by registering their own fresh members.
/// </summary>
public class NornApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    /// <summary>The invite code tests use to sign up (sign-up is invite-only).</summary>
    public const string InviteCode = "test-invite-code";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17").Build();

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync();

        using var scope = Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<NornDbContext>().Database.MigrateAsync();
    }

    /// <summary>
    /// Settings for this test run. Every test request comes from the same in-memory "IP",
    /// so rate limits are raised here; dedicated factories lower them to test them.
    /// </summary>
    protected virtual IReadOnlyDictionary<string, string> Settings => new Dictionary<string, string>
    {
        ["Registration:InviteCode"] = InviteCode,
        ["RateLimits:RegisterPerHour"] = "100000",
        ["RateLimits:LoginPerMinute"] = "100000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Norn", _postgres.GetConnectionString());
        foreach (var (key, value) in Settings) builder.UseSetting(key, value);
    }

    /// <summary>A client with its own cookie jar, i.e. a separate browser. It checks every response against the contract.</summary>
    public NornClient CreateNornClient() =>
        new(CreateDefaultClient(ClientOptions.BaseAddress, new ContractHandler(), new CookieContainerHandler()));

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await _postgres.DisposeAsync();
    }
}

/// <summary>Production started without an invite code: sign-up must be closed.</summary>
public sealed class ClosedRegistrationFactory : NornApiFactory
{
    protected override IReadOnlyDictionary<string, string> Settings =>
        new Dictionary<string, string>(base.Settings) { ["Registration:InviteCode"] = "" };
}

/// <summary>Real, low rate limits, to prove they work.</summary>
public sealed class StrictRateLimitFactory : NornApiFactory
{
    protected override IReadOnlyDictionary<string, string> Settings =>
        new Dictionary<string, string>(base.Settings) { ["RateLimits:RegisterPerHour"] = "3", ["RateLimits:LoginPerMinute"] = "3" };
}
