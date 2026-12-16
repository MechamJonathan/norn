using Microsoft.EntityFrameworkCore;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Shared.Security;

/// <summary>
/// After an Operator reset (FR-AUTH-09), a member signed in with a temporary password can only use the
/// account endpoints (/auth/*: who am I, change password, log out) until they choose a new password.
/// The SPA sends them to the change-password page; this makes the API enforce it too.
/// </summary>
public sealed class MustChangePasswordFilter(NornDbContext db, ICurrentMember member) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated == true
            && !http.Request.Path.StartsWithSegments("/api/v1/auth")
            && await db.Users.AnyAsync(m => m.Id == member.Id && m.MustChangePassword))
        {
            return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Choose a new password first.");
        }

        return await next(context);
    }
}
