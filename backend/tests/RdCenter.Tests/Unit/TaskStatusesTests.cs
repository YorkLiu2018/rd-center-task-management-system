using RdCenter.Core.Domain;

namespace RdCenter.Tests.Unit;

public class TaskStatusesTests
{
    [Theory]
    [InlineData(TaskStatuses.Todo, TaskStatuses.InProgress)]
    [InlineData(TaskStatuses.InProgress, TaskStatuses.Blocked)]
    [InlineData(TaskStatuses.InProgress, TaskStatuses.Done)]
    [InlineData(TaskStatuses.InProgress, TaskStatuses.Todo)]
    [InlineData(TaskStatuses.Blocked, TaskStatuses.InProgress)]
    [InlineData(TaskStatuses.Blocked, TaskStatuses.Todo)]
    [InlineData(TaskStatuses.Done, TaskStatuses.InProgress)]
    public void CanTransition_AllowsConfiguredTransitions(string from, string to)
    {
        Assert.True(TaskStatuses.CanTransition(from, to));
    }

    [Theory]
    [InlineData(TaskStatuses.Todo, TaskStatuses.Done)]
    [InlineData(TaskStatuses.Todo, TaskStatuses.Blocked)]
    [InlineData(TaskStatuses.Todo, TaskStatuses.Todo)]
    [InlineData(TaskStatuses.InProgress, TaskStatuses.InProgress)]
    [InlineData(TaskStatuses.Blocked, TaskStatuses.Done)]
    [InlineData(TaskStatuses.Blocked, TaskStatuses.Blocked)]
    [InlineData(TaskStatuses.Done, TaskStatuses.Todo)]
    [InlineData(TaskStatuses.Done, TaskStatuses.Blocked)]
    [InlineData(TaskStatuses.Done, TaskStatuses.Done)]
    [InlineData("unknown", TaskStatuses.InProgress)]
    public void CanTransition_RejectsInvalidTransitions(string from, string to)
    {
        Assert.False(TaskStatuses.CanTransition(from, to));
    }

    [Fact]
    public void All_ContainsExactlyFourKnownStatuses()
    {
        Assert.Equal(new[] { "todo", "in_progress", "blocked", "done" }, TaskStatuses.All);
        Assert.All(TaskStatuses.All, s => Assert.True(TaskStatuses.IsValid(s)));
        Assert.False(TaskStatuses.IsValid("cancelled"));
        Assert.False(TaskStatuses.IsValid(null));
    }

    [Fact]
    public void EveryStatus_HasAtLeastOneAllowedTransition_SoNoTaskIsStuck()
    {
        Assert.All(TaskStatuses.All, s => Assert.NotEmpty(TaskStatuses.AllowedTransitions(s)));
    }

    [Fact]
    public void Labels_AreChineseForUi()
    {
        Assert.Equal("待开始", TaskStatuses.Label(TaskStatuses.Todo));
        Assert.Equal("进行中", TaskStatuses.Label(TaskStatuses.InProgress));
        Assert.Equal("已阻塞", TaskStatuses.Label(TaskStatuses.Blocked));
        Assert.Equal("已完成", TaskStatuses.Label(TaskStatuses.Done));
    }
}
