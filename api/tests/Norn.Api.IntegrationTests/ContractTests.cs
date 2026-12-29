using System.Text.Json;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.OpenApi;
using Norn.Api.Shared;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// The committed contract describes the API as it is now (QR-TEST-03, design §6.6). Every other test also checks the
/// responses it gets against that contract; see <see cref="ContractHandler"/>.
/// </summary>
public sealed class ContractTests(NornApiFactory factory) : IClassFixture<NornApiFactory>
{
    [Fact]
    [Trait("Req", "QR-TEST-03")]
    public async Task The_committed_contract_matches_the_api()
    {
        var ct = TestContext.Current.CancellationToken;
        var document = await factory.Services.GetRequiredKeyedService<IOpenApiDocumentProvider>(Contract.Document).GetOpenApiDocumentAsync(ct);
        var current = (await document.SerializeAsJsonAsync(OpenApiSpecVersion.OpenApi3_1, ct)).ReplaceLineEndings("\n") + "\n";

        if (Environment.GetEnvironmentVariable("NORN_UPDATE_CONTRACT") == "1") await File.WriteAllTextAsync(ContractHandler.FilePath, current, ct);

        var committed = File.Exists(ContractHandler.FilePath) ? await File.ReadAllTextAsync(ContractHandler.FilePath, ct) : "";
        (committed == current).ShouldBeTrue("The API changed but api/openapi.json didn't. In web/api-types, run: npm run update");
    }

    private const string Saga = """{"id":"0198c0de-0000-7000-8000-000000000001","key":"JOB","name":"Job search","color":"#8fbcbb","completedAt":null}""";

    [Theory]
    [Trait("Req", "QR-TEST-03")]
    [InlineData("as described", "GET", "/sagas", 200, "[" + Saga + "]", null)]
    [InlineData("a field is missing", "GET", "/sagas", 200, """[{"id":"0198c0de-0000-7000-8000-000000000001"}]""", "body[0].key is missing")]
    [InlineData("a field has the wrong type", "GET", "/auth/registration", 200, """{"open":"yes"}""", "body.open is string, not boolean")]
    [InlineData("a field isn't described", "GET", "/auth/registration", 200, """{"open":true,"code":"x"}""", "body.code isn't in the contract")]
    [InlineData("the status isn't described", "GET", "/sagas", 201, "[]", "the contract doesn't list this status")]
    [InlineData("the endpoint isn't described", "GET", "/ravens", 200, "[]", "the contract has no such endpoint")]
    public void The_check_notices_when(string what, string method, string path, int status, string body, string? expected)
    {
        var contract = JsonDocument.Parse(File.ReadAllText(ContractHandler.FilePath)).RootElement;

        ContractHandler.Check(contract, method, path, status, "application/json", body).ShouldBe(expected, what);
    }
}
