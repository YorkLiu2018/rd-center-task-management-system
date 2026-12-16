import { describe, expect, it } from 'vitest';
import { formatProjectLabel, formatProjectShort } from './project';

describe('项目展示格式化', () => {
  it('按客户名称、项目代号、项目编号整体显示', () => {
    expect(formatProjectLabel({ customerName: '北辰汽车', projectCode: 'BC-EPS', projectNumber: 'PRJ-2026-001' }))
      .toBe('北辰汽车 · BC-EPS · PRJ-2026-001');
  });

  it('缺失字段自动跳过，空对象返回空字符串', () => {
    expect(formatProjectLabel({ customerName: '北辰汽车', projectCode: null, projectNumber: 'PRJ-1' })).toBe('北辰汽车 · PRJ-1');
    expect(formatProjectLabel(null)).toBe('');
    expect(formatProjectShort({ customerName: '北辰汽车', projectCode: 'BC-EPS', projectNumber: 'PRJ-1' })).toBe('北辰汽车 · BC-EPS');
  });
});
