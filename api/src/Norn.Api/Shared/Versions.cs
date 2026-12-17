namespace Norn.Api.Shared;

/// <summary>
/// Versions as HTTP ETags (design §6.4). A version is PostgreSQL's <c>xmin</c> for the row, sent as a strong
/// ETag (<c>"8812"</c>). Requests that change the row send it back in <c>If-Match</c>.
/// </summary>
public static class Versions
{
    public static string ETag(uint version) => $"\"{version}\"";

    /// <summary>Adds the ETag header to the response.</summary>
    public static void Tag(HttpContext http, uint version) => http.Response.Headers.ETag = ETag(version);

    /// <summary>The If-Match value, or null if the request didn't send one.</summary>
    public static string? IfMatch(HttpContext http)
    {
        var value = http.Request.Headers.IfMatch.ToString().Trim();
        return value.Length == 0 ? null : value;
    }

    /// <summary>Whether an If-Match value names this version. Weak ETags (W/"…") never match: §6.4 uses strong ones.</summary>
    public static bool Matches(string ifMatch, uint version) =>
        ifMatch.Split(',').Select(v => v.Trim()).Any(v => v == "*" || v == ETag(version));
}
