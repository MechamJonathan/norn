using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;

namespace Norn.Api.Shared.Security;

/// <summary>Limits are configurable so tests (and the demo, later) can tune them.</summary>
public sealed class RateLimitOptions
{
    public const string Section = "RateLimits";

    /// <summary>Sign-up attempts per IP address per hour (NFR-SEC-06).</summary>
    public int RegisterPerHour { get; set; } = 10;

    /// <summary>Login attempts per IP address per minute (NFR-SEC-06). Per-account lockout is separate (FR-AUTH-05).</summary>
    public int LoginPerMinute { get; set; } = 20;
}

/// <summary>
/// Per-IP rate limits on sign-up and login (design §8.4). They stop one machine from
/// hammering the auth endpoints, on top of the invite code and per-account lockout.
/// </summary>
public static class RateLimits
{
    public const string Register = "register";
    public const string Login = "login";

    public static IServiceCollection AddNornRateLimits(this IServiceCollection services, IConfiguration configuration)
    {
        var limits = configuration.GetSection(RateLimitOptions.Section).Get<RateLimitOptions>() ?? new RateLimitOptions();

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = async (context, cancellationToken) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    context.HttpContext.Response.Headers.RetryAfter = ((int)retryAfter.TotalSeconds).ToString();
                await Results.Problem(
                        statusCode: StatusCodes.Status429TooManyRequests,
                        title: "Too many attempts. Please wait a bit and try again.")
                    .ExecuteAsync(context.HttpContext);
            };

            options.AddPolicy(Register, http => RateLimitPartition.GetFixedWindowLimiter(
                ClientIp(http),
                _ => new FixedWindowRateLimiterOptions { PermitLimit = limits.RegisterPerHour, Window = TimeSpan.FromHours(1), QueueLimit = 0 }));

            options.AddPolicy(Login, http => RateLimitPartition.GetFixedWindowLimiter(
                ClientIp(http),
                _ => new FixedWindowRateLimiterOptions { PermitLimit = limits.LoginPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });

        return services;
    }

    /// <summary>
    /// The client's real IP. Behind Caddy (M2) the connection comes from the proxy, so the
    /// forwarded-headers middleware rewrites it, but only for proxies we trust (below).
    /// </summary>
    private static string ClientIp(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    /// <summary>
    /// Trust X-Forwarded-For only from the networks listed in configuration
    /// (<c>ForwardedHeaders:TrustedNetworks</c>, e.g. the Docker network Caddy runs on).
    /// Anyone else sending that header can't pretend to be a different IP and dodge the limits.
    /// </summary>
    public static IServiceCollection AddNornForwardedHeaders(this IServiceCollection services, IConfiguration configuration)
    {
        var trusted = configuration.GetSection("ForwardedHeaders:TrustedNetworks").Get<string[]>() ?? [];

        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            foreach (var network in trusted)
                options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
        });

        return services;
    }
}
