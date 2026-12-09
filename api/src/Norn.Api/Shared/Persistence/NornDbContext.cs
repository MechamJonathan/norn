using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Accounts;

namespace Norn.Api.Shared.Persistence;

/// <summary>
/// The single EF Core context for Norn's PostgreSQL database (design §5).
/// Tables and columns use snake_case (configured where the context is registered).
/// </summary>
public sealed class NornDbContext(DbContextOptions<NornDbContext> options)
    : IdentityDbContext<Member, IdentityRole<Guid>, Guid>(options)
{
    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Member>(member =>
        {
            member.ToTable("members");
            member.Property(m => m.DisplayName).HasMaxLength(80).IsRequired();
            member.Property(m => m.TimeZone).HasMaxLength(64).IsRequired();
        });

        // Identity's built-in tables default to "AspNet…" names; keep everything snake_case.
        builder.Entity<IdentityRole<Guid>>().ToTable("identity_roles");
        builder.Entity<IdentityRoleClaim<Guid>>().ToTable("identity_role_claims");
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("identity_user_claims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("identity_user_logins");
        builder.Entity<IdentityUserRole<Guid>>().ToTable("identity_user_roles");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("identity_user_tokens");
    }
}
