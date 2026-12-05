var builder = WebApplication.CreateBuilder(args);

// Register ASP.NET Core's built-in health-check system.
builder.Services.AddHealthChecks();

var app = builder.Build();

// "Is the process alive?" Answers 200 OK with "Healthy".
// In step 6 we'll add /health/ready, which also checks the database.
app.MapHealthChecks("/api/v1/health/live");

app.Run();