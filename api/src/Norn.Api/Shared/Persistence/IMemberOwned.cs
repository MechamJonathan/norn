namespace Norn.Api.Shared.Persistence;

/// <summary>
/// Marks an entity that belongs to exactly one member. NornDbContext adds a global query
/// filter to every such entity so queries only ever see the current member's rows (design §5.5).
/// </summary>
public interface IMemberOwned
{
    Guid MemberId { get; }
}
