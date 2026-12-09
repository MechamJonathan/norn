namespace Norn.Api.Shared;

/// <summary>Collects field-level errors and turns them into a 400 Problem Details response (design §6.3).</summary>
public sealed class Validation
{
    private readonly Dictionary<string, string[]> _errors = new();

    public bool IsValid => _errors.Count == 0;

    public Validation Require(bool condition, string field, string message)
    {
        if (!condition && !_errors.ContainsKey(field)) _errors[field] = [message];
        return this;
    }

    public IResult Problem() => Results.ValidationProblem(_errors);

    public static IResult Single(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}

public static class Problems
{
    /// <summary>404 for anything missing <em>or owned by someone else</em>; the two must look identical (NFR-SEC-01).</summary>
    public static IResult NotFound() => Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Not found.");

    public static IResult Conflict(string title) => Results.Problem(statusCode: StatusCodes.Status409Conflict, title: title);
}
