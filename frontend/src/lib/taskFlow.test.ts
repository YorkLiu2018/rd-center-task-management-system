import { describe, expect, it } from 'vitest';
import { canManageTask, canTransition, invalidTransitionMessage, resolveRoleLevel, roleLabel, statusLabel, transitionLabel } from './taskFlow';

describe('taskFlow 状态流转规则', () => {
  it('允许的流转与服务端 TransitionMap 保持一致', () => {
    const allowed: Array<[string, string]> = [
      ['todo', 'in_progress'],
      ['in_progress', 'blocked'],
      ['in_progress', 'done'],
      ['in_progress', 'todo'],
      ['blocked', 'in_progress'],
      ['blocked', 'todo'],
      ['done', 'in_progress'],
    ];
    for (const [from, to] of allowed) {
      expect(canTransition(from as never, to as never), `${from} -> ${to}`).toBe(true);
    }
  });

  it('拒绝越级与同状态流转', () => {
    const denied: Array<[string, string]> = [
      ['todo', 'done'],
      ['todo', 'blocked'],
      ['todo', 'todo'],
      ['blocked', 'done'],
      ['done', 'todo'],
      ['done', 'blocked'],
      ['in_progress', 'in_progress'],
    ];
    for (const [from, to] of denied) {
      expect(canTransition(from as never, to as never), `${from} -> ${to}`).toBe(false);
    }
  });

  it('非法流转提示包含当前状态、目标状态和可流转方向', () => {
    const message = invalidTransitionMessage('todo', 'done');
    expect(message).toContain('待开始');
    expect(message).toContain('已完成');
    expect(message).toContain('进行中');
  });

  it('状态、流转动作与角色都有中文文案', () => {
    expect(statusLabel('todo')).toBe('待开始');
    expect(statusLabel('in_progress')).toBe('进行中');
    expect(statusLabel('blocked')).toBe('已阻塞');
    expect(statusLabel('done')).toBe('已完成');
    expect(statusLabel('unknown')).toBe('未知状态');

    expect(transitionLabel('todo', 'in_progress')).toBe('开始处理');
    expect(transitionLabel('in_progress', 'blocked')).toBe('标记阻塞');
    expect(transitionLabel('blocked', 'in_progress')).toBe('解除阻塞');
    expect(transitionLabel('done', 'in_progress')).toBe('重新打开');

    expect(roleLabel('admin')).toBe('管理员');
    expect(roleLabel('manager')).toBe('部门经理');
    expect(roleLabel('member')).toBe('成员');
    expect(roleLabel('role_abc123', '技术总监')).toBe('技术总监');
    expect(roleLabel('role_abc123')).toBe('role_abc123');
  });
});

describe('canManageTask 权限口径', () => {
  const task = { assigneeId: 3, departmentId: 1 };

  it('管理员可管理任意部门任务', () => {
    expect(canManageTask(task, { id: 1, role: 'admin', departmentId: 99 })).toBe(true);
  });

  it('部门经理仅可管理本部门任务', () => {
    expect(canManageTask(task, { id: 2, role: 'manager', departmentId: 1 })).toBe(true);
    expect(canManageTask(task, { id: 2, role: 'manager', departmentId: 2 })).toBe(false);
  });

  it('成员仅可管理自己负责的任务', () => {
    expect(canManageTask(task, { id: 3, role: 'member', departmentId: 1 })).toBe(true);
    expect(canManageTask(task, { id: 4, role: 'member', departmentId: 1 })).toBe(false);
  });

  it('未登录用户没有管理权限', () => {
    expect(canManageTask(task, null)).toBe(false);
  });

  it('自定义角色按 roleLevel 权限级别判定（管理员 / 部门经理 / 成员）', () => {
    expect(resolveRoleLevel({ role: 'role_x', roleLevel: 'admin' })).toBe('admin');
    expect(resolveRoleLevel({ role: 'role_y', roleLevel: 'manager' })).toBe('manager');
    expect(resolveRoleLevel({ role: 'role_z', roleLevel: 'member' })).toBe('member');
    expect(resolveRoleLevel({ role: 'manager' })).toBe('manager');
    expect(resolveRoleLevel(null)).toBe('member');
    expect(canManageTask(task, { id: 1, role: 'role_x', roleLevel: 'admin', departmentId: 99 })).toBe(true);
    expect(canManageTask(task, { id: 2, role: 'role_y', roleLevel: 'manager', departmentId: 1 })).toBe(true);
    expect(canManageTask(task, { id: 2, role: 'role_y', roleLevel: 'manager', departmentId: 2 })).toBe(false);
    expect(canManageTask(task, { id: 3, role: 'role_z', roleLevel: 'member', departmentId: 1 })).toBe(true);
    expect(canManageTask(task, { id: 4, role: 'role_z', roleLevel: 'member', departmentId: 1 })).toBe(false);
  });
});
