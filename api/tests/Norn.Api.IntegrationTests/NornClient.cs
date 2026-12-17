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

    // Changing a Quest needs its version in If-Match (design §6.4): PATCH/DELETE /quests/{id} and POST /quests/{id}/move.
    private static readonly System.Text.RegularExpressions.Regex VersionedQuestUrl =
        new(@"^/api/v1/quests/(?<id>[0-9a-f-]{36})(/move)?$", System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>
    /// Sends a request the way the SPA does. For requests that change a Quest, the SPA always knows the
    /// version it's looking at, so by default this fetches the current one and sends it as If-Match.
    /// Pass <paramref name="ifMatch"/> to send a specific (e.g. stale) version, or "" to send none.
    /// </summary>
    public async Task<HttpResponseMessage> SendAsync(
        HttpMethod method, string url, object? body = null, bool withCsrf = true, string? ifMatch = null)
    {
        if (withCsrf && _csrfToken is null) await GetAsync("/api/v1/auth/csrf");

        if (ifMatch is null && method != HttpMethod.Get && VersionedQuestUrl.Match(url) is { Success: true } match
            && (method != HttpMethod.Post || url.EndsWith("/move")))
        {
            var current = await http.GetAsync($"/api/v1/quests/{match.Groups["id"].Value}", Ct);
            ifMatch = current.Headers.ETag?.Tag;   // another member's Quest: no version, and the request gets 404
        }

        using var request = new HttpRequestMessage(method, url)
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        if (withCsrf) request.Headers.Add("X-XSRF-TOKEN", _csrfToken);
        if (!string.IsNullOrEmpty(ifMatch)) request.Headers.TryAddWithoutValidation("If-Match", ifMatch);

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

    /// <summary>The Quest's current version, as the ETag header gives it (e.g. "\"8812\"").</summary>
    public async Task<string> VersionAsync(string questId)
    {
        var response = await GetAsync($"/api/v1/quests/{questId}");
        response.EnsureSuccessStatusCode();
        return response.Headers.ETag?.Tag ?? throw new InvalidOperationException("The Quest has no ETag.");
    }

    /// <summary>Moves a Quest as a tab that loaded it at <paramref name="version"/> would (null: the current version).</summary>
    public Task<HttpResponseMessage> MoveAsync(string questId, string toStatus, string? aboveId = null, string? belowId = null, string? version = null) =>
        SendAsync(HttpMethod.Post, $"/api/v1/quests/{questId}/move", new { toStatus, aboveId, belowId }, ifMatch: version);

    /// <summary>The titles in a Saga's backlog, top to bottom.</summary>
    public async Task<List<string>> BacklogAsync(string sagaId)
    {
        var backlog = await JsonAsync(HttpMethod.Get, $"/api/v1/sagas/{sagaId}/backlog");
        return backlog.GetProperty("quests").EnumerateArray().Select(q => q.GetProperty("title").GetString()!).ToList();
    }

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
