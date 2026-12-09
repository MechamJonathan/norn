using System.Security.Claims;

namespace Norn.Api.Shared.Security;

/// <summary>
/// Who is making this request. Always taken from the authenticated session,
/// never from the request body (design §5.5).
/// </summary>
public interface ICurrentMember
{
    /// <summary>The signed-in member's id, or <see cref="Guid.Empty"/> when nobody is signed in.</summary>
    Guid Id { get; }
}

public sealed class HttpCurrentMember(IHttpContextAccessor accessor) : ICurrentMember
{
    public Guid Id =>
        Guid.TryParse(accessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : Guid.Empty;
}
