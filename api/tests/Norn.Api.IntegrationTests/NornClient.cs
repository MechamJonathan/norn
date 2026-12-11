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

    public Task<HttpResponseMessage> PostAsync(string url, object? body = null, bool withCsrf = true) =>
        SendAsync(HttpMethod.Post, url, body, withCsrf);

    public Task<HttpResponseMessage> PatchAsync(string url, object body) => SendAsync(HttpMethod.Patch, url, body);

    public Task<HttpResponseMessage> DeleteAsync(string url) => SendAsync(HttpMethod.Delete, url);

    public async Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, object? body = null, bool withCsrf = true)
    {
        if (withCsrf && _csrfToken is null) await GetAsync("/api/v1/auth/csrf");

        using var request = new HttpRequestMessage(method, url)
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        if (withCsrf) request.Headers.Add("X-XSRF-TOKEN", _csrfToken);

        var response = await http.SendAsync(request, Ct);
        CaptureCsrf(response);
        return response;
    }

    /// <summary>Sends a request that must succeed and returns its JSON body.</summary>
    public async Task<System.Text.Json.JsonElement> JsonAsync(HttpMethod method, string url, object? body = null)
    {
        var response = method == HttpMethod.Get ? await GetAsync(url) : await SendAsync(method, url, body);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException(
                $"{method} {url} → {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync(Ct)}");
        return await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(Ct);
    }

    public async Task<string> CreateSagaAsync(string name, string key) =>
        (await JsonAsync(HttpMethod.Post, "/api/v1/sagas", new { name, key })).GetProperty("id").GetString()!;

    public async Task<string> CreateQuestAsync(string sagaId, string title, string status = "skuld") =>
        (await JsonAsync(HttpMethod.Post, $"/api/v1/sagas/{sagaId}/quests", new { title, status })).GetProperty("id").GetString()!;

    /// <summary>The titles in one board column, top to bottom.</summary>
    public async Task<List<string>> ColumnAsync(string sagaId, string status)
    {
        var board = await JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{sagaId}/board");
        return board.GetProperty("columns").EnumerateArray()
            .Single(c => c.GetProperty("status").GetString() == status)
            .GetProperty("quests").EnumerateArray()
            .Select(q => q.GetProperty("title").GetString()!)
            .ToList();
    }

    /// <summary>Registers a brand-new member and leaves this client logged in as them.</summary>
    public async Task<(string Email, string Password)> RegisterNewMemberAsync(string displayName = "Test Member")
    {
        var email = $"member-{Guid.NewGuid():N}@example.com";
        const string password = "quiet lantern by the fjord";
        var response = await PostAsync("/api/v1/auth/register",
            new { email, password, displayName, timeZone = "America/Denver", inviteCode = NornApiFactory.InviteCode });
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
