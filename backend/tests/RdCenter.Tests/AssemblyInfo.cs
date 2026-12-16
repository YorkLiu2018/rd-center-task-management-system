using Xunit;

// 集成测试共享同一个 MySQL 测试库，串行执行避免相互清表干扰。
[assembly: CollectionBehavior(DisableTestParallelization = true)]
