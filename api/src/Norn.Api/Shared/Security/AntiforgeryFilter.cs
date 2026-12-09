using Microsoft.AspNetCore.Antiforgery;

namespace Norn.Api.Shared.Security;

/// <summary>
/// CSRF protection as defense in depth (design §8.3). Every state-changing request
/// (POST/PUT/PATCH/DELETE) must carry the X-XSRF-TOKEN header matching the antiforgery cookie.
/// The SPA gets a token from GET /api/v1/auth/csrf (and a fresh one after login/logout).
/// </summary>
public sealed class AntiforgeryFilter(IAntiforgery antiforgery) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var method = context.HttpContext.Request.Method;
        var isSafe = HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method);

        if (!isSafe && !await antiforgery.IsRequestValidAsync(context.HttpContext))
        {
            return Results.Problem(
                statusCode: StatusCodes.Status403Forbidden,
                title: "Missing or invalid CSRF token.");
        }

        return await next(context);
    }
}
