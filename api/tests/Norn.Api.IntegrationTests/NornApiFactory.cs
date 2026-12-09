using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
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
public sealed class NornApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17").Build();

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync();

        using var scope = Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<NornDbContext>().Database.MigrateAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Norn", _postgres.GetConnectionString());
    }

    /// <summary>A client with its own cookie jar, i.e. a separate browser.</summary>
    public NornClient CreateNornClient() => new(CreateClient());

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await _postgres.DisposeAsync();
    }
}
