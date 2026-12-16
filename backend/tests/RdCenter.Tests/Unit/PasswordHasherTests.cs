using RdCenter.Core.Services;

namespace RdCenter.Tests.Unit;

public class PasswordHasherTests
{
    private readonly PasswordHasher _hasher = new();

    [Fact]
    public void Hash_ThenVerify_AcceptsOriginalPassword()
    {
        var hash = _hasher.Hash("Demo@123");
        Assert.True(_hasher.Verify("Demo@123", hash));
    }

    [Fact]
    public void Verify_RejectsWrongPassword()
    {
        var hash = _hasher.Hash("Demo@123");
        Assert.False(_hasher.Verify("demo@123", hash));
        Assert.False(_hasher.Verify("", hash));
    }

    [Fact]
    public void Hash_UsesRandomSalt_SoSamePasswordProducesDifferentHashes()
    {
        var a = _hasher.Hash("Demo@123");
        var b = _hasher.Hash("Demo@123");
        Assert.NotEqual(a, b);
        Assert.StartsWith("v1.120000.", a);
        Assert.True(_hasher.Verify("Demo@123", a));
        Assert.True(_hasher.Verify("Demo@123", b));
    }

    [Theory]
    [InlineData("")]
    [InlineData("plain-text")]
    [InlineData("v1.abc.salt.hash")]
    [InlineData("v1.120000.not-base64.not-base64")]
    [InlineData("v2.120000.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    [InlineData("v1.1.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    public void Verify_ReturnsFalse_ForMalformedHash(string malformed)
    {
        Assert.False(_hasher.Verify("Demo@123", malformed));
    }
}
