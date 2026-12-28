using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Norn.Api.Modules.Accounts;
using Norn.Api.Modules.Hero;
using Norn.Api.Modules.Quests;
using Norn.Api.Modules.Sagas;
using Norn.Api.Shared.Security;

namespace Norn.Api.Shared.Persistence;

/// <summary>
/// The single EF Core context for Norn's PostgreSQL database (design §5).
/// Tables and columns use snake_case (configured where the context is registered).
/// </summary>
public sealed class NornDbContext(DbContextOptions<NornDbContext> options, ICurrentMember currentMember)
    : IdentityDbContext<Member, IdentityRole<Guid>, Guid>(options), IDataProtectionKeyContext
{
    /// <summary>Keys that encrypt login cookies and CSRF tokens (design §8.2). Not member data, so no query filter.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    public DbSet<Saga> Sagas => Set<Saga>();
    public DbSet<Quest> Quests => Set<Quest>();
    public DbSet<QuestTask> Tasks => Set<QuestTask>();
    public DbSet<QuestLogEntry> QuestLog => Set<QuestLogEntry>();
    public DbSet<HeroProgress> HeroProgress => Set<HeroProgress>();

    /// <summary>
    /// Read by the global query filters below. EF evaluates it per query, so every query is
    /// automatically limited to the signed-in member's rows (design §5.5, NFR-SEC-01).
    /// </summary>
    private Guid CurrentMemberId => currentMember.Id;

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Member>(member =>
        {
            member.ToTable("members");
            member.Property(m => m.DisplayName).HasMaxLength(80).IsRequired();
            member.Property(m => m.TimeZone).HasMaxLength(64).IsRequired();
            // On by default in the database too, so the previous version can still add members (QR-CI-03).
            member.Property(m => m.ShowProgressBar).HasDefaultValue(true).HasSentinel(true);
            member.Property(m => m.ShowQuestComplete).HasDefaultValue(true).HasSentinel(true);
            member.Property(m => m.ShowHero).HasDefaultValue(true).HasSentinel(true);
        });

        // Identity's built-in tables default to "AspNet…" names; keep everything snake_case.
        builder.Entity<IdentityRole<Guid>>().ToTable("identity_roles");
        builder.Entity<IdentityRoleClaim<Guid>>().ToTable("identity_role_claims");
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("identity_user_claims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("identity_user_logins");
        builder.Entity<IdentityUserRole<Guid>>().ToTable("identity_user_roles");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("identity_user_tokens");

        builder.Entity<DataProtectionKey>().ToTable("data_protection_keys");

        builder.Entity<Saga>(saga =>
        {
            saga.ToTable("sagas", t =>
            {
                t.HasCheckConstraint("ck_sagas_key", "key ~ '^[A-Z]{2,5}$'");
                t.HasCheckConstraint("ck_sagas_name", "char_length(name) BETWEEN 1 AND 80");
            });
            saga.Property(s => s.Key).HasMaxLength(5);
            saga.Property(s => s.Name).HasMaxLength(SagaRules.MaxNameLength);
            saga.Property(s => s.Color).HasMaxLength(16);
            saga.HasIndex(s => new { s.MemberId, s.Key }).IsUnique();          // FR-SAGA-01
            saga.HasAlternateKey(s => new { s.Id, s.MemberId });               // target of composite FKs (design §5.5)
            saga.HasOne<Member>().WithMany().HasForeignKey(s => s.MemberId).OnDelete(DeleteBehavior.Cascade);
            saga.HasQueryFilter(s => s.MemberId == CurrentMemberId);
        });

        builder.Entity<Quest>(quest =>
        {
            quest.ToTable("quests", t =>
            {
                t.HasCheckConstraint("ck_quests_title", "char_length(title) BETWEEN 1 AND 200");
                t.HasCheckConstraint("ck_quests_description", "description IS NULL OR char_length(description) <= 10000");
                // A completion date exists exactly when the Quest is done (FR-BOARD-02).
                t.HasCheckConstraint("ck_quests_completed", "(status = 'Urd') = (completed_at IS NOT NULL)");
            });
            quest.Property(q => q.Title).HasMaxLength(QuestRules.MaxTitleLength);
            quest.Property(q => q.Status).HasConversion<string>().HasMaxLength(16);
            quest.Property(q => q.Priority).HasConversion<string>().HasMaxLength(16);
            quest.Property(q => q.Rank).HasMaxLength(64).UseCollation("C");      // byte order (design §5.2)
            quest.Property(q => q.Version).IsRowVersion();                       // xmin: optimistic concurrency (§6.4)

            quest.HasIndex(q => new { q.SagaId, q.Number }).IsUnique();       // Quest IDs never collide
            quest.HasIndex(q => new { q.SagaId, q.Status, q.Rank })           // board order; no shared positions
                .IsUnique()
                .HasFilter("archived_at IS NULL");
            quest.HasIndex(q => new { q.MemberId, q.DueDate })                // the Today view (M4)
                .HasFilter("archived_at IS NULL AND status <> 'Urd'");

            // The Quest's member must be its Saga's member: enforced by the database (design §5.5).
            quest.HasOne<Saga>().WithMany()
                .HasForeignKey(q => new { q.SagaId, q.MemberId })
                .HasPrincipalKey(s => new { s.Id, s.MemberId })
                .OnDelete(DeleteBehavior.Cascade);

            quest.HasAlternateKey(q => new { q.Id, q.MemberId });              // target of the tasks FK (design §5.5)
            quest.HasQueryFilter(q => q.MemberId == CurrentMemberId);
        });

        builder.Entity<QuestTask>(task =>
        {
            task.ToTable("tasks", t =>
            {
                t.HasCheckConstraint("ck_tasks_title", "char_length(title) BETWEEN 1 AND 200");
            });
            task.Property(t => t.Title).HasMaxLength(TaskRules.MaxTitleLength);
            task.Property(t => t.Rank).HasMaxLength(64).UseCollation("C");      // byte order, like card ranks
            task.HasIndex(t => new { t.QuestId, t.Rank }).IsUnique();           // no shared positions (design §5.2)

            // The Task's member must be its Quest's member: enforced by the database (design §5.5).
            task.HasOne<Quest>().WithMany()
                .HasForeignKey(t => new { t.QuestId, t.MemberId })
                .HasPrincipalKey(q => new { q.Id, q.MemberId })
                .OnDelete(DeleteBehavior.Cascade);

            task.HasQueryFilter(t => t.MemberId == CurrentMemberId);
        });

        builder.Entity<QuestLogEntry>(entry =>
        {
            entry.ToTable("quest_log", t =>
            {
                t.HasCheckConstraint("ck_quest_log_kind",
                    "kind IN ('Created', 'Moved', 'Edited', 'Task', 'Archived', 'Restored', 'Note')");
                t.HasCheckConstraint("ck_quest_log_body", "body IS NULL OR char_length(body) BETWEEN 1 AND 2000");
                // Only notes have a body, and only automatic entries have data (design §5.2).
                t.HasCheckConstraint("ck_quest_log_note", "(kind = 'Note') = (body IS NOT NULL) AND (kind = 'Note') = (data IS NULL)");
            });
            entry.Property(e => e.Kind).HasConversion<string>().HasMaxLength(16);
            entry.Property(e => e.Data).HasColumnType("jsonb");
            entry.HasIndex(e => new { e.QuestId, e.Id }).IsDescending(false, true);   // newest first, a page at a time

            // The entry's member must be its Quest's member; deleting the Quest deletes its log (FR-QUEST-09).
            entry.HasOne<Quest>().WithMany()
                .HasForeignKey(e => new { e.QuestId, e.MemberId })
                .HasPrincipalKey(q => new { q.Id, q.MemberId })
                .OnDelete(DeleteBehavior.Cascade);

            entry.HasQueryFilter(e => e.MemberId == CurrentMemberId);
        });

        builder.Entity<HeroProgress>(hero =>
        {
            hero.ToTable("hero_progress", t =>
            {
                t.HasCheckConstraint("ck_hero_progress_retired", "retired_quests >= 0 AND retired_sagas >= 0");
            });
            hero.HasKey(h => h.MemberId);
            hero.Property(h => h.Character).HasConversion<string>().HasMaxLength(16);
            hero.HasOne<Member>().WithOne().HasForeignKey<HeroProgress>(h => h.MemberId).OnDelete(DeleteBehavior.Cascade);
            hero.HasQueryFilter(h => h.MemberId == CurrentMemberId);
        });
    }
}
