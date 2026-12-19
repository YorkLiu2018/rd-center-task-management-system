/**
 * 第九轮端到端验收：任务管理 / 会议纪要报表视图与高级查询联动。
 * 前置：使用独立演示库启动 API（默认 BASE_URL=http://localhost:5082），不要对生产/开发业务库运行。
 * 运行：cd frontend && BASE_URL=http://localhost:5082 node e2e/round9.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.BASE_URL || 'http://localhost:5082';
const chromePath = process.env.CHROME_PATH || 'D:/TOOLS/chrome-win/chrome.exe';
const outDir = path.resolve(__dirname, '../../docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('response', (res) => {
  if (res.status() >= 400) console.log('[http-error]', res.status(), res.request().method(), res.url());
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function shot(name, fullPage = false) {
  await page.screenshot({ path: path.join(outDir, name), fullPage });
}

function waitTaskAnalytics(predicate) {
  return page.waitForResponse((res) => {
    if (!res.url().includes('/api/tasks/analytics') || res.request().method() !== 'GET' || res.status() !== 200) {
      return false;
    }
    return predicate(new URL(res.url()));
  }, { timeout: 15000 });
}

function waitMeetingAnalytics(predicate) {
  return page.waitForResponse((res) => {
    if (!res.url().includes('/api/meetings/analytics') || res.request().method() !== 'GET' || res.status() !== 200) {
      return false;
    }
    return predicate(new URL(res.url()));
  }, { timeout: 15000 });
}

async function waitScopeContains(needles) {
  await page.waitForFunction(
    (list) => {
      const el = document.querySelector('.analytics-scope-line');
      if (!el || !el.textContent) return false;
      return list.every((needle) => el.textContent.includes(needle));
    },
    Array.isArray(needles) ? needles : [needles],
    { timeout: 10000 },
  );
}

async function waitScopeExcludes(needles) {
  await page.waitForFunction(
    (list) => {
      const el = document.querySelector('.analytics-scope-line');
      if (!el || !el.textContent) return false;
      return list.every((needle) => !el.textContent.includes(needle));
    },
    needles,
    { timeout: 10000 },
  );
}

async function login(username, expectedName) {
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('密码', { exact: true }).fill('Demo@123');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/board**', { timeout: 15000 });
  await page.getByRole('heading', { name: expectedName }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
}

await login('admin', '林知远');

// 1) 任务管理报表视图
await page.goto(`${base}/tasks`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '任务管理', exact: true }).waitFor({ timeout: 10000 });
await page.locator('.tasks-table tbody tr').first().waitFor({ timeout: 15000 });
assert((await page.locator('[aria-label="任务管理视图"] button').count()) === 2, '任务管理应提供「任务列表 / 报表视图」切换');

const [taskDefaultRes] = await Promise.all([
  waitTaskAnalytics((url) => url.searchParams.size === 0 || (!url.searchParams.get('departmentId') && !url.searchParams.get('assigneeId'))),
  page.getByRole('button', { name: '报表视图', exact: true }).click(),
]);
const taskDefault = await taskDefaultRes.json();
assert(taskDefault.tasks.total === 36, `演示任务总数应为 36，实际：${taskDefault.tasks.total}`);
assert(taskDefault.tasks.todo === 13 && taskDefault.tasks.inProgress === 16 && taskDefault.tasks.blocked === 5 && taskDefault.tasks.done === 2, '默认任务状态汇总应与演示数据一致');
assert(taskDefault.overdueBreakdown.onTrack === 34 && taskDefault.overdueBreakdown.done === 2, '默认逾期情况拆分应正确');
assert(taskDefault.departments.length === 4, '默认应按 4 个部门汇总任务');
assert(taskDefault.assignees.length === 15, '默认应按 15 名负责人汇总任务');
assert(taskDefault.projects.length === 4, '默认应按 4 个项目汇总任务');

await page.getByRole('heading', { name: '任务状态报表', exact: true }).waitFor({ timeout: 10000 });
await page.locator('.analytics-kpi-card').first().waitFor({ timeout: 15000 });
assert((await page.locator('.analytics-kpi-card').count()) === 1, '任务报表应展示一张任务概览 KPI 卡片');
for (const label of ['任务状态分布饼图', '逾期情况分布饼图', '按部门任务状态柱状图', '按负责人任务状态柱状图', '按项目任务状态柱状图']) {
  assert((await page.locator(`.analytics-chart-card[aria-label="${label}"]`).count()) === 1, `缺少图表卡片：${label}`);
}
const taskDonutLabels = await page.locator('.task-analytics .analytics-donut svg').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
assert(taskDonutLabels.some((label) => label && label.includes('任务状态分布：共 36')), `缺少任务状态饼图标签：${taskDonutLabels.join('|')}`);
assert(taskDonutLabels.some((label) => label && label.includes('逾期情况分布：共 36')), '缺少逾期情况饼图标签');
assert((await page.locator('.analytics-chart-card[aria-label="按部门任务状态柱状图"] .stacked-row').count()) === 4, '按部门柱状图应有 4 行');
assert((await page.locator('.analytics-chart-card[aria-label="按负责人任务状态柱状图"] .stacked-row').count()) === 15, '按负责人柱状图应有 15 行');
assert((await page.locator('.analytics-chart-card[aria-label="按项目任务状态柱状图"] .stacked-row').count()) === 4, '按项目柱状图应有 4 行');
assert((await page.locator('.tasks-table').count()) === 0, '报表视图下不应渲染任务列表表格');
assert((await page.locator('.filter-count').count()) === 0, '报表视图下不显示列表计数');
await waitScopeContains('全部任务');
console.log('[ok] 任务管理报表视图：KPI、饼图、部门 / 负责人 / 项目柱状图');

// 1.1 部门筛选
const taskDeptSelect = page.getByLabel('按部门筛选', { exact: true });
const [taskDeptRes] = await Promise.all([
  waitTaskAnalytics((url) => Boolean(url.searchParams.get('departmentId')) && !url.searchParams.get('assigneeId')),
  taskDeptSelect.selectOption({ label: '软件开发部' }),
]);
const taskDept = await taskDeptRes.json();
assert(taskDept.departmentName === '软件开发部', '任务报表应返回所选部门名称');
assert(taskDept.tasks.total === 20, `软件开发部任务应为 20，实际：${taskDept.tasks.total}`);
assert(taskDept.departments.length === 1 && taskDept.departments[0].departmentName === '软件开发部', '按部门筛选后部门柱状图仅一行');
await waitScopeContains('部门：软件开发部');
assert((await page.locator('.analytics-chart-card[aria-label="按部门任务状态柱状图"] .stacked-row').count()) === 1, '按部门柱状图应随筛选收窄为 1 行');

// 1.2 负责人（UserPicker）+ 高级查询面板
const taskAssigneeInput = page.getByLabel('按负责人筛选', { exact: true });
await taskAssigneeInput.click();
await taskAssigneeInput.fill('陈思远');
const taskAliceOption = page.getByRole('option', { name: /陈思远/ }).first();
await taskAliceOption.waitFor({ timeout: 10000 });
const [taskAliceRes] = await Promise.all([
  waitTaskAnalytics((url) => url.searchParams.get('assigneeId') && url.searchParams.get('departmentId')),
  taskAliceOption.click(),
]);
const taskAlice = await taskAliceRes.json();
assert(taskAlice.assigneeName === '陈思远' && taskAlice.tasks.total === 5, '按负责人筛选后应返回陈思远的 5 项任务');
assert(taskAlice.assignees.length === 1 && taskAlice.assignees[0].userName === '陈思远', '按负责人筛选后负责人柱状图仅一行');
assert(taskAlice.tasks.todo === 1 && taskAlice.tasks.inProgress === 2 && taskAlice.tasks.blocked === 1 && taskAlice.tasks.done === 1, '陈思远任务状态分布应与演示数据一致');
await waitScopeContains('人员：陈思远');
assert((await page.locator('.analytics-chart-card[aria-label="按负责人任务状态柱状图"] .stacked-row').count()) === 1, '按负责人柱状图应收窄为 1 行');

await page.getByRole('button', { name: /高级查询/ }).click();
const taskAdvanced = page.locator('.advanced-panel');
await taskAdvanced.waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
await shot('56-task-report.png', true);
console.log('[ok] 任务管理报表：部门 + 负责人筛选联动');

// 1.3 高级查询：项目
const taskProjectSelect = taskAdvanced.locator('.field', { hasText: '所属项目' }).locator('select');
const [taskProjectRes] = await Promise.all([
  waitTaskAnalytics((url) => url.searchParams.get('assigneeId') && url.searchParams.get('departmentId') && url.searchParams.get('projectId')),
  taskProjectSelect.selectOption({ index: 1 }),
]);
const taskProject = await taskProjectRes.json();
assert(taskProject.projectLabel === '北辰汽车 · BC-EPS · PRJ-2026-001', '任务报表应返回所选项目名称');
assert(taskProject.tasks.total === 2 && taskProject.tasks.inProgress === 1 && taskProject.tasks.done === 1, '项目 + 负责人 + 部门交集应为 2 项任务');
assert(taskProject.projects.length === 1, '按项目筛选后项目柱状图仅一行');
await waitScopeContains('项目：北辰汽车 · BC-EPS · PRJ-2026-001');

// 1.4 高级查询：多选状态（进行中）交集
const taskStatusChip = taskAdvanced.locator('.status-chip', { hasText: '进行中' });
const [taskStatusRes] = await Promise.all([
  waitTaskAnalytics((url) => url.searchParams.get('statuses') === 'in_progress' && url.searchParams.get('projectId')),
  taskStatusChip.click(),
]);
const taskStatus = await taskStatusRes.json();
assert(taskStatus.tasks.total === 1 && taskStatus.tasks.inProgress === 1 && taskStatus.tasks.todo === 0 && taskStatus.tasks.blocked === 0 && taskStatus.tasks.done === 0, '进行中状态筛选后仅保留 1 项进行中任务');
assert(taskStatus.statuses === 'in_progress', '任务报表应回显所选状态');
await waitScopeContains('状态：进行中');
console.log('[ok] 任务管理报表：高级查询项目 + 状态交集动态匹配');

await page.getByRole('button', { name: '清空筛选', exact: true }).click();
await waitScopeContains('全部任务');
assert((await taskAdvanced.locator('.advanced-count').count()) === 0, '任务清空筛选后高级条件计数应清零');
assert((await taskAdvanced.locator('.status-chip.is-active').count()) === 0, '任务清空筛选后状态多选应取消');
assert((await page.locator('.analytics-chart-card[aria-label="按负责人任务状态柱状图"] .stacked-row').count()) === 15, '清空筛选后负责人柱状图应恢复 15 行');
console.log('[ok] 任务管理报表：清空筛选恢复全部汇总');

// 2) 会议纪要报表视图
await page.goto(`${base}/meetings`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '会议纪要', exact: true }).waitFor({ timeout: 10000 });
assert((await page.locator('[aria-label="会议纪要视图"] button').count()) === 2, '会议纪要应提供「会议列表 / 报表视图」切换');
const [meetDefaultRes] = await Promise.all([
  waitMeetingAnalytics((url) => !url.searchParams.get('assigneeId') && !url.searchParams.get('meetingType') && !url.searchParams.get('todoStatus') && !url.searchParams.get('departmentId')),
  page.getByRole('button', { name: '报表视图', exact: true }).click(),
]);
const meetDefault = await meetDefaultRes.json();
assert(meetDefault.meetingTotal === 4 && meetDefault.typeCount === 3 && meetDefault.departmentCount === 3 && meetDefault.projectCount === 2, '默认会议概览应与演示数据一致');
assert(meetDefault.todos.total === 10 && meetDefault.todos.open === 6 && meetDefault.todos.inProgress === 3 && meetDefault.todos.done === 0 && meetDefault.todos.closed === 1 && meetDefault.todos.overdue === 1, '默认待办汇总应与演示数据一致');
assert(meetDefault.types.length === 3 && meetDefault.departments.length === 3 && meetDefault.assignees.length === 8, '默认类型 / 部门 / 待办负责人分布应为 3 / 3 / 8 行');

await page.getByRole('heading', { name: '会议纪要与待办报表', exact: true }).waitFor({ timeout: 10000 });
await page.locator('.analytics-kpi-card').first().waitFor({ timeout: 15000 });
assert((await page.locator('.analytics-kpi-card').count()) === 2, '会议报表应展示会议概览与待办概览两张 KPI 卡片');
for (const label of ['待办状态分布饼图', '会议类型分布饼图', '按部门待办状态柱状图', '按会议类型待办状态柱状图', '按待办负责人待办状态柱状图']) {
  assert((await page.locator(`.analytics-chart-card[aria-label="${label}"]`).count()) === 1, `缺少图表卡片：${label}`);
}
const meetDonutLabels = await page.locator('.meeting-analytics .analytics-donut svg').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
assert(meetDonutLabels.some((label) => label && label.includes('待办状态分布：共 10')), `缺少待办状态饼图标签：${meetDonutLabels.join('|')}`);
assert(meetDonutLabels.some((label) => label && label.includes('会议类型分布：共 4')), '缺少会议类型饼图标签');
assert((await page.locator('.analytics-chart-card[aria-label="按部门待办状态柱状图"] .stacked-row').count()) === 3, '按部门待办柱状图应有 3 行');
assert((await page.locator('.analytics-chart-card[aria-label="按会议类型待办状态柱状图"] .stacked-row').count()) === 3, '按会议类型待办柱状图应有 3 行');
assert((await page.locator('.analytics-chart-card[aria-label="按待办负责人待办状态柱状图"] .stacked-row').count()) === 8, '按待办负责人柱状图应有 8 行');
assert((await page.locator('.filter-count').count()) === 0, '会议报表视图下不显示列表计数');
await waitScopeContains('期间：');
console.log('[ok] 会议纪要报表视图：KPI、待办状态 / 会议类型饼图、部门 / 类型 / 负责人柱状图');

// 2.1 高级查询：待办负责人
await page.getByRole('button', { name: /高级查询/ }).click();
const meetAdvanced = page.locator('.advanced-panel');
await meetAdvanced.waitFor({ timeout: 10000 });
const meetAssigneeInput = page.getByLabel('按待办负责人筛选', { exact: true });
await meetAssigneeInput.click();
await meetAssigneeInput.fill('陈思远');
const meetAliceOption = page.getByRole('option', { name: /陈思远/ }).first();
await meetAliceOption.waitFor({ timeout: 10000 });
const [meetAliceRes] = await Promise.all([
  waitMeetingAnalytics((url) => url.searchParams.get('assigneeId') === '3' && !url.searchParams.get('meetingType')),
  meetAliceOption.click(),
]);
const meetAlice = await meetAliceRes.json();
assert(meetAlice.assigneeName === '陈思远', '会议报表应返回所选待办负责人');
assert(meetAlice.meetingTotal === 2 && meetAlice.todos.total === 2 && meetAlice.todos.open === 1 && meetAlice.todos.inProgress === 1 && meetAlice.todos.overdue === 1, '陈思远关联会议与待办汇总应与演示数据一致');
assert(meetAlice.assignees.length === 1 && meetAlice.assignees[0].assigneeId === meetAlice.assigneeId, '按待办负责人筛选后负责人柱状图仅一行');
await waitScopeContains('待办负责人：陈思远');
assert((await page.locator('.analytics-chart-card[aria-label="按待办负责人待办状态柱状图"] .stacked-row').count()) === 1, '按待办负责人柱状图应收窄为 1 行');
await page.waitForTimeout(300);
await shot('57-meeting-report.png', true);

// 2.2 会议类型筛选（与负责人条件组合）
const meetTypeSelect = page.getByLabel('按会议类型筛选', { exact: true });
const [meetTypeRes] = await Promise.all([
  waitMeetingAnalytics((url) => url.searchParams.get('meetingType') === 'department' && url.searchParams.get('assigneeId') === '3'),
  meetTypeSelect.selectOption({ label: '部门会议' }),
]);
const meetType = await meetTypeRes.json();
assert(meetType.meetingTypeName === '部门会议' && meetType.meetingTotal === 1, '会议类型 + 负责人交集应返回 1 场部门会议');
assert(meetType.todos.total === 1 && meetType.todos.inProgress === 1, '该部门会议下应仅有陈思远的 1 项处理中待办');
assert(meetType.types.length === 1 && meetType.types[0].meetingType === 'department', '按会议类型筛选后类型柱状图仅一行');
assert(meetType.assignees.length === 1 && meetType.departments.length === 1, '组合筛选后负责人与部门柱状图仅一行');
await waitScopeContains(['类型：部门会议', '待办负责人：陈思远']);
console.log('[ok] 会议纪要报表：待办负责人 + 会议类型筛选联动');

// 清空筛选
await page.getByRole('button', { name: '清空筛选', exact: true }).click();
await waitScopeContains('期间：');
await waitScopeExcludes(['待办负责人', '类型：', '部门：']);
assert((await meetAdvanced.locator('.advanced-count').count()) === 0, '会议清空筛选后高级条件计数应清零');
assert((await page.locator('.analytics-chart-card[aria-label="按待办负责人待办状态柱状图"] .stacked-row').count()) === 8, '会议清空筛选后负责人柱状图应恢复 8 行');

// 2.3 高级查询：待办状态
const meetTodoStatusSelect = meetAdvanced.locator('.field', { hasText: '待办状态' }).locator('select');
const [meetTodoRes] = await Promise.all([
  waitMeetingAnalytics((url) => url.searchParams.get('todoStatus') === 'in_progress' && !url.searchParams.get('meetingType') && !url.searchParams.get('assigneeId') && !url.searchParams.get('departmentId')),
  meetTodoStatusSelect.selectOption({ label: '处理中' }),
]);
const meetTodo = await meetTodoRes.json();
assert(meetTodo.todos.total === 3 && meetTodo.todos.inProgress === 3 && meetTodo.todos.open === 0 && meetTodo.todos.done === 0 && meetTodo.todos.closed === 0, '按待办状态筛选后应仅汇总处理中的 3 项待办');
assert(meetTodo.todos.overdue === 0, '处理中的 3 项待办均未逾期');
assert(meetTodo.meetingTotal === 3, '按待办状态筛选后会议总数应收敛为含处理中待办的 3 场会议');
await waitScopeContains('待办状态：处理中');
const filteredDonutLabels = await page.locator('.meeting-analytics .analytics-donut svg').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
assert(filteredDonutLabels.some((label) => label && label.includes('待办状态分布：共 3')), '筛选后待办状态饼图总数应变为 3');

// 2.4 部门筛选（与待办状态组合）
const meetDeptSelect = page.getByLabel('按部门筛选', { exact: true });
const [meetDeptRes] = await Promise.all([
  waitMeetingAnalytics((url) => url.searchParams.get('departmentId') === '1' && url.searchParams.get('todoStatus') === 'in_progress'),
  meetDeptSelect.selectOption({ label: '软件开发部' }),
]);
const meetDept = await meetDeptRes.json();
assert(meetDept.departmentName === '软件开发部', '会议报表应返回所选部门名称');
assert(meetDept.meetingTotal === 2 && meetDept.todos.total === 2 && meetDept.todos.inProgress === 2, '软件开发部处理中的待办应为 2 项');
assert(meetDept.departments.length === 1 && meetDept.departments[0].departmentName === '软件开发部', '按部门筛选后部门柱状图仅一行');
await waitScopeContains(['部门：软件开发部', '待办状态：处理中']);
console.log('[ok] 会议纪要报表：待办状态 + 部门交集动态匹配');

await page.getByRole('button', { name: '清空筛选', exact: true }).click();
await waitScopeContains('期间：');
await waitScopeExcludes(['待办状态', '部门：']);
assert((await page.locator('.analytics-chart-card[aria-label="按待办负责人待办状态柱状图"] .stacked-row').count()) === 8, '会议清空筛选后分布应恢复全量');
console.log('[ok] 会议纪要报表：清空筛选恢复全部汇总');

assert(errors.length === 0, `浏览器控制台不应有错误：${errors.join(' | ')}`);
await browser.close();
console.log('round9 e2e passed');
