using RdCenter.Core.Services;

namespace RdCenter.Tests.Unit;

public class LoadLevelsTests
{
    [Theory]
    [InlineData("0", "under")]
    [InlineData("8.99", "under")]
    [InlineData("9", "normal")]
    [InlineData("10", "normal")]
    [InlineData("10.01", "warning")]
    [InlineData("13", "warning")]
    [InlineData("13.01", "danger")]
    [InlineData("60", "danger")]
    public void DailyHourThresholds_MatchSpec(string hours, string expectedLevel)
    {
        var value = decimal.Parse(hours, System.Globalization.CultureInfo.InvariantCulture);
        Assert.Equal(expectedLevel, LoadLevels.For(value));
    }

    [Fact]
    public void Rank_OrdersDangerWarningNormalUnder()
    {
        Assert.True(LoadLevels.Rank(LoadLevels.Danger) > LoadLevels.Rank(LoadLevels.Warning));
        Assert.True(LoadLevels.Rank(LoadLevels.Warning) > LoadLevels.Rank(LoadLevels.Normal));
        Assert.True(LoadLevels.Rank(LoadLevels.Normal) > LoadLevels.Rank(LoadLevels.Under));
    }
}
