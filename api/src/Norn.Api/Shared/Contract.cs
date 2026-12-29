using System.Text.Json;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace Norn.Api.Shared;

/// <summary>
/// The API contract (QR-TEST-03, design §6.6): an OpenAPI description built from the endpoints themselves. It's
/// committed as <c>api/openapi.json</c>, and the web app's types are generated from it. The integration tests fail if
/// the file is out of date, or if any response they get doesn't match it.
/// </summary>
public static class Contract
{
    public const string Document = "v1";
    private const string BasePath = "/api/v1";

    public static IServiceCollection AddNornContract(this IServiceCollection services) => services.AddOpenApi(Document, options =>
    {
        options.AddDocumentTransformer((document, _, _) =>
        {
            document.Info = new OpenApiInfo
            {
                Title = "Norn API",
                Version = "v1",
                Description = "Sign in for a session cookie. Requests that change something also need the XSRF-TOKEN cookie's value in an X-XSRF-TOKEN header.",
            };
            document.Servers = [new OpenApiServer { Url = BasePath }];
            var paths = new OpenApiPaths();
            foreach (var (path, item) in document.Paths) paths.Add(path[BasePath.Length..], item);
            document.Paths = paths;
            document.Components?.Schemas?.Remove(nameof(JsonElement));   // the raw bodies AcceptsPatch<T> describes
            return Task.CompletedTask;
        });

        options.AddOperationTransformer(async (operation, context, ct) =>
        {
            var metadata = context.Description.ActionDescriptor.EndpointMetadata;

            async Task<IOpenApiSchema> SchemaAsync(Type type, string name)
            {
                context.Document!.AddComponent(name, await context.GetOrCreateSchemaAsync(type, cancellationToken: ct));
                return new OpenApiSchemaReference(name, context.Document);
            }

            // Every error has the same shape (design §6.3).
            operation.Responses ??= [];
            operation.Responses["default"] = new OpenApiResponse
            {
                Description = "Any error",
                Content = new Dictionary<string, OpenApiMediaType>
                {
                    ["application/problem+json"] = new() { Schema = await SchemaAsync(typeof(Problem), nameof(Problem)) },
                },
            };

            if (metadata.OfType<NeedsIfMatch>().Any())
            {
                operation.Parameters ??= [];
                operation.Parameters.Add(new OpenApiParameter
                {
                    Name = "If-Match",
                    In = ParameterLocation.Header,
                    Required = true,
                    Description = "The version this change is based on, in quotes (design §6.4).",
                    Schema = new OpenApiSchema { Type = JsonSchemaType.String },
                });
            }

            if (metadata.OfType<PatchBody>().LastOrDefault() is { } patch)
            {
                operation.RequestBody = new OpenApiRequestBody
                {
                    Required = true,
                    Content = new Dictionary<string, OpenApiMediaType>
                    {
                        ["application/json"] = new() { Schema = await SchemaAsync(patch.Type, patch.Type.Name) },
                    },
                };
            }
        });
    });

    /// <summary>
    /// Says this endpoint needs the version being changed in If-Match, and answers 412 with
    /// <typeparamref name="TStale"/> if that version is out of date.
    /// </summary>
    public static RouteHandlerBuilder RequiresIfMatch<TStale>(this RouteHandlerBuilder endpoint) =>
        endpoint.WithMetadata(new NeedsIfMatch()).Produces<TStale>(StatusCodes.Status412PreconditionFailed, "application/problem+json");

    /// <summary>
    /// Describes the body of an endpoint that reads raw JSON, which partial updates do to tell a field that was left
    /// out from one set to null.
    /// </summary>
    public static RouteHandlerBuilder AcceptsPatch<T>(this RouteHandlerBuilder endpoint) => endpoint.WithMetadata(new PatchBody(typeof(T)));

    private sealed record NeedsIfMatch;
    private sealed record PatchBody(Type Type);
}

/// <summary>What every error looks like (design §6.3). <c>Errors</c> has messages by field; some errors add more.</summary>
public sealed record Problem(string Title, int Status, IReadOnlyDictionary<string, string[]>? Errors = null);
