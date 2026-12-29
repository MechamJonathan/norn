using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Norn.Api.IntegrationTests;

/// <summary>
/// Sits in every test client and checks each response against the committed contract, <c>api/openapi.json</c>
/// (QR-TEST-03, design §6.6): the status is a documented one, and the body has exactly the documented shape.
/// It's stricter than a general JSON Schema validator, which would let fields the contract doesn't mention through.
/// </summary>
public sealed class ContractHandler : DelegatingHandler
{
    private const string BasePath = "/api/v1";

    public static string FilePath { get; } = Path.GetFullPath(Path.Combine(ThisFolder(), "../../openapi.json"));
    private static string ThisFolder([CallerFilePath] string path = "") => Path.GetDirectoryName(path)!;

    private static readonly Lazy<JsonElement> Committed = new(() => JsonDocument.Parse(File.ReadAllText(FilePath)).RootElement);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var response = await base.SendAsync(request, ct);
        await response.Content.LoadIntoBufferAsync(ct);   // so the test can still read it

        var path = request.RequestUri!.AbsolutePath;
        if (!path.StartsWith(BasePath + "/", StringComparison.Ordinal) || path.StartsWith(BasePath + "/health/", StringComparison.Ordinal)) return response;

        var problem = Check(
            Committed.Value, request.Method.Method, path[BasePath.Length..], (int)response.StatusCode,
            response.Content.Headers.ContentType?.MediaType, await response.Content.ReadAsStringAsync(ct));
        if (problem is not null)
            throw new ContractException($"{request.Method} {path} → {(int)response.StatusCode} doesn't match api/openapi.json: {problem}");
        return response;
    }

    /// <summary>What's wrong with a response according to the contract, or null if it's as described.</summary>
    public static string? Check(JsonElement contract, string method, string path, int status, string? mediaType, string body)
    {
        if (FindOperation(contract, method, path) is not { } operation)
            return status is >= 200 and < 300 ? "the contract has no such endpoint" : null;

        var responses = operation.GetProperty("responses");
        if (!responses.TryGetProperty(status.ToString(CultureInfo.InvariantCulture), out var response)
            && (status < 400 || !responses.TryGetProperty("default", out response)))
            return "the contract doesn't list this status";

        if (!response.TryGetProperty("content", out var content)) return body.Length == 0 ? null : "expected no body";
        if (mediaType is null || !content.TryGetProperty(mediaType, out var media)) return $"unexpected content type {mediaType ?? "(none)"}";

        // Problem Details may carry extra members, like type and traceId.
        return Mismatch(contract, media.GetProperty("schema"), JsonDocument.Parse(body).RootElement, "body", allowExtra: status >= 400);
    }

    private static JsonElement? FindOperation(JsonElement contract, string method, string path)
    {
        // "/sagas/overview" also fits "/sagas/{id}", so the path with the fewest parameters wins.
        foreach (var candidate in contract.GetProperty("paths").EnumerateObject().OrderBy(p => p.Name.Count(c => c == '{')))
        {
            var pattern = "^" + Regex.Replace(candidate.Name, @"\{\w+\}", "[^/]+") + "$";
            if (Regex.IsMatch(path, pattern) && candidate.Value.TryGetProperty(method.ToLowerInvariant(), out var operation)) return operation;
        }
        return null;
    }

    private static string? Mismatch(JsonElement contract, JsonElement schema, JsonElement value, string at, bool allowExtra = false)
    {
        if (schema.TryGetProperty("$ref", out var reference))
        {
            var name = reference.GetString()!["#/components/schemas/".Length..];
            return Mismatch(contract, contract.GetProperty("components").GetProperty("schemas").GetProperty(name), value, at, allowExtra);
        }

        if (schema.TryGetProperty("oneOf", out var options))
        {
            var results = options.EnumerateArray().Select(o => Mismatch(contract, o, value, at)).ToList();
            return results.Contains(null) ? null : results[^1];   // these are all "null or X": report on X
        }

        if (schema.TryGetProperty("enum", out var allowed))
            return allowed.EnumerateArray().Any(a => JsonElement.DeepEquals(a, value)) ? null : $"{at} is {value.GetRawText()}, not one of {allowed.GetRawText()}";

        if (!schema.TryGetProperty("type", out var type)) return $"{at} has no type in the contract";
        var types = type.ValueKind == JsonValueKind.Array ? type.EnumerateArray().Select(t => t.GetString()!).ToArray() : [type.GetString()!];
        if (!types.Contains(TypeOf(value))) return $"{at} is {TypeOf(value)}, not {string.Join(" or ", types)}";

        return value.ValueKind switch
        {
            JsonValueKind.String => FormatMismatch(schema, value, at),
            JsonValueKind.Array => value.EnumerateArray()
                .Select((item, i) => Mismatch(contract, schema.GetProperty("items"), item, $"{at}[{i}]")).FirstOrDefault(m => m is not null),
            JsonValueKind.Object => ObjectMismatch(contract, schema, value, at, allowExtra),
            _ => null,
        };
    }

    private static string? ObjectMismatch(JsonElement contract, JsonElement schema, JsonElement value, string at, bool allowExtra)
    {
        if (schema.TryGetProperty("required", out var required))
            foreach (var name in required.EnumerateArray())
                if (!value.TryGetProperty(name.GetString()!, out _)) return $"{at}.{name} is missing";

        foreach (var member in value.EnumerateObject())
        {
            var here = $"{at}.{member.Name}";
            if ((schema.TryGetProperty("properties", out var properties) && properties.TryGetProperty(member.Name, out var memberSchema))
                || schema.TryGetProperty("additionalProperties", out memberSchema))
            {
                if (Mismatch(contract, memberSchema, member.Value, here) is { } mismatch) return mismatch;
            }
            else if (!allowExtra) return $"{here} isn't in the contract";
        }
        return null;
    }

    private static string? FormatMismatch(JsonElement schema, JsonElement value, string at)
    {
        var ok = !schema.TryGetProperty("format", out var format) || format.GetString() switch
        {
            "uuid" => value.TryGetGuid(out _),
            "date" => DateOnly.TryParseExact(value.GetString(), "yyyy-MM-dd", out _),
            "date-time" => value.TryGetDateTimeOffset(out _),
            var other => throw new NotSupportedException($"Teach {nameof(ContractHandler)} the format \"{other}\"."),
        };
        return ok ? null : $"{at} isn't a {format}";
    }

    private static string TypeOf(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.String => "string",
        JsonValueKind.Number => value.TryGetInt64(out _) ? "integer" : "number",
        JsonValueKind.True or JsonValueKind.False => "boolean",
        JsonValueKind.Null => "null",
        JsonValueKind.Array => "array",
        _ => "object",
    };
}

public sealed class ContractException(string message) : Exception(message);
