using System.Net.Http.Json;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// Wraps HttpClient the way the SPA behaves: it reads the XSRF-TOKEN cookie
/// and sends it back as the X-XSRF-TOKEN header on every state-changing request.
/// </summary>
public sealed class NornClient(HttpClient http)
{
    private string? _csrfToken;

    public HttpClient Http => http;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async Task<HttpResponseMessage> GetAsync(string url)
    {
        var response = await http.GetAsync(url, Ct);
        CaptureCsrf(response);
        return response;
    }

    public async Task<HttpResponseMessage> PostAsync(string url, object? body = null, bool withCsrf = true)
    {
        if (withCsrf && _csrfToken is null) await GetAsync("/api/v1/auth/csrf");

        using var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        if (withCsrf) request.Headers.Add("X-XSRF-TOKEN", _csrfToken);

        var response = await http.SendAsync(request, Ct);
        CaptureCsrf(response);
        return response;
    }

    /// <summary>Registers a brand-new member and leaves this client logged in as them.</summary>
    public async Task<(string Email, string Password)> RegisterNewMemberAsync(string displayName = "Test Member")
    {
        var email = $"member-{Guid.NewGuid():N}@example.com";
        const string password = "correct horse battery staple";
        var response = await PostAsync("/api/v1/auth/register",
            new { email, password, displayName, timeZone = "America/Denver" });
        response.EnsureSuccessStatusCode();
        return (email, password);
    }

    private void CaptureCsrf(HttpResponseMessage response)
    {
        if (!response.Headers.TryGetValues("Set-Cookie", out var cookies)) return;
        foreach (var cookie in cookies)
        {
            if (!cookie.StartsWith("XSRF-TOKEN=", StringComparison.Ordinal)) continue;
            _csrfToken = Uri.UnescapeDataString(cookie["XSRF-TOKEN=".Length..].Split(';')[0]);
        }
    }
}
