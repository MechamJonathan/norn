using System.Net;

namespace Norn.Api.IntegrationTests;

public sealed class HealthTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    [Fact]
    [Trait("Req", "NFR-REL-05")]
    public async Task Live_returns_200_Healthy()
    {
        var response = await _client.GetAsync("/api/v1/health/live", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldBe("Healthy");
    }

    [Fact]
    [Trait("Req", "NFR-REL-05")]
    public async Task Ready_returns_200_when_the_database_is_reachable()
    {
        var response = await _client.GetAsync("/api/v1/health/ready", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    [Trait("Req", "QR-CI-02")]
    public async Task Version_reports_which_build_is_running()
    {
        var response = await _client.GetAsync("/api/v1/health/version", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldBe("""{"version":"dev"}""");
    }

    [Fact]
    public async Task Unknown_route_returns_404()
    {
        var response = await _client.GetAsync("/", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
