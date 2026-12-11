using Microsoft.AspNetCore.Identity;
using Norn.Api.Shared.Persistence;

namespace Norn.Api.Modules.Accounts;

public static class AccountsSetup
{
    /// <summary>Identity, session cookies, and antiforgery (design §8.1–8.3).</summary>
    public static IServiceCollection AddNornAccounts(this IServiceCollection services, IWebHostEnvironment env)
    {
        // Production uses the strict "__Host-" cookie names, which require HTTPS (design §8.2).
        // Local development and tests run over plain HTTP, so they use plain names.
        var secure = env.IsProduction();

        services
            .AddIdentityCore<Member>(options =>
            {
                options.User.RequireUniqueEmail = true;

                // NFR-SEC-02: length matters, character-type rules don't (NIST SP 800-63B).
                options.Password.RequiredLength = AccountRules.MinPasswordLength;
                options.Password.RequireDigit = false;
                options.Password.RequireLowercase = false;
                options.Password.RequireUppercase = false;
                options.Password.RequireNonAlphanumeric = false;
                options.Password.RequiredUniqueChars = 4;   // refuses "aaaaaaaaaaaa", "121212121212"

                // FR-AUTH-05: 5 failures in a row locks the account for 15 minutes.
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
                options.Lockout.AllowedForNewUsers = true;
            })
            .AddEntityFrameworkStores<NornDbContext>()
            .AddSignInManager()
            .AddPasswordValidator<CommonPasswordValidator>();   // NFR-SEC-02

        services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies();

        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = secure ? "__Host-norn" : "norn";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = secure ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
            options.Cookie.Path = "/";
            options.ExpireTimeSpan = TimeSpan.FromDays(14);   // FR-AUTH-02
            options.SlidingExpiration = true;

            // This is an API: answer 401/403 instead of redirecting to a login page.
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });

        // A password change or Operator reset logs the member out everywhere within a minute (FR-AUTH-09).
        services.Configure<SecurityStampValidatorOptions>(options => options.ValidationInterval = TimeSpan.FromMinutes(1));

        services.AddAuthorization();

        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-XSRF-TOKEN";
            options.Cookie.Name = secure ? "__Host-norn-af" : "norn-af";
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = secure ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
        });

        return services;
    }
}

public static class AccountRules
{
    public const int MinPasswordLength = 12;
    public const int MaxPasswordLength = 128;
    public const int MaxDisplayNameLength = 80;
}
