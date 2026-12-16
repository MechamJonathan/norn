using Norn.Api.Modules.Accounts;

namespace Norn.Api.UnitTests;

public sealed class TemporaryPasswordTests
{
    [Fact]
    [Trait("Req", "FR-AUTH-09")]
    public void Temporary_passwords_are_four_groups_of_five_easy_to_read_characters()
    {
        var passwords = Enumerable.Range(0, 200).Select(_ => ResetPasswordCommand.NewTemporaryPassword()).ToList();

        passwords.ShouldAllBe(p => System.Text.RegularExpressions.Regex.IsMatch(p, "^[a-hj-km-np-z2-9]{5}(-[a-hj-km-np-z2-9]{5}){3}$"));
        passwords.Distinct().Count().ShouldBe(200);
    }
}
