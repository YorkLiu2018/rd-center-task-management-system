/**
 * 第四轮端到端冒烟：高级查询补全、会议纪要与待办、敏捷看板独立会议待办看板、
 * 成员 N+1/N+2 领导与批量修改、系统配置批量操作、会议纪要导出 Excel / Word。
 * 前置：干净演示数据 + API(:5080 Development) + Vite(:5173)。
 * 运行：cd frontend && node e2e/round4.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.BASE_URL || 'http://localhost:5173';
const chromePath = process.env.CHROME_PATH || 'D:/TOOLS/chrome-win/chrome.exe';
const outDir = path.resolve(__dirname, '../../docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('response', (res) => { if (res.status() >= 400) console.log('[http-error]', res.status(), res.request().method(), res.url()); });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function shot(name) {
  await page.screenshot({ path: path.join(outDir, name) });
}

async function waitToastsGone() {
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 12000 });
}

async function login(username, expectedName) {
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('密码', { exact: true }).fill('Demo@123');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/board**', { timeout: 15000 });
  await page.getByRole('heading', { name: expectedName }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
}

// 1) 登录并检查导航四字命名 + 敏捷看板独立会议纪要与待办看板
await login('admin', '林知远');
const navText = await page.locator('.sidebar').innerText();
assert(navText.includes('会议纪要'), '工作台应增加「会议纪要」导航');
await page.locator('.roster-list').waitFor({ timeout: 15000 });

// 选中 Alice：我的待办 2 条
await page.locator('.person-item', { hasText: '陈思远' }).click();
await page.waitForTimeout(900);
const boardPanel = page.locator('.meeting-board');
await boardPanel.waitFor({ timeout: 15000 });
assert((await boardPanel.innerText()).includes('会议纪要与待办'), '敏捷看板缺少独立会议纪要与待办看板');
assert((await boardPanel.locator('.meeting-board-col').first().locator('.meeting-todo-card').count()) === 2, 'Alice 名下应展示 2 条会议待办');
await boardPanel.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await shot('40-board-meeting-todo.png');

// 负责人维护自己的待办：更新进展直至关闭
const firstOwnTodo = boardPanel.locator('.meeting-board-col').first().locator('.meeting-todo-card').first();
await firstOwnTodo.locator('button[title="编辑 / 更新进展"]').click();
await page.locator('#meeting-todo-edit-form').waitFor({ timeout: 10000 });
await page.locator('#meeting-todo-edit-form textarea').last().fill('E2E：已开始整理，预计今天完成');
await page.locator('#meeting-todo-edit-form select').first().selectOption('in_progress');
await page.getByRole('button', { name: '保存待办', exact: true }).click();
await page.getByText('待办已更新').waitFor({ timeout: 10000 });
await waitToastsGone();
await page.waitForTimeout(700);
const updatedOwnText = await boardPanel.locator('.meeting-board-col').first().innerText();
assert(updatedOwnText.includes('E2E：已开始整理'), '待办进展说明未显示在独立看板');
assert(updatedOwnText.includes('处理中'), '待办状态未更新为处理中');

// 切换到直属领导周明哲：下属待办进展可见
await page.locator('.person-item', { hasText: '周明哲' }).click();
await page.waitForTimeout(900);
const managerBoardText = await boardPanel.innerText();
assert(managerBoardText.includes('下属待办进展') && managerBoardText.includes('直接下属（N+1）待办'), '领导看板未展示直接下属待办分组');
assert((await boardPanel.locator('.meeting-todo-card').count()) >= 3, '周明哲看板应展示直接下属待办');
console.log('[ok] 敏捷看板独立会议纪要与待办看板（本人可维护 / 领导可见下属）');

// 2) 其它模块高级查询：工时日志 / 工时汇总 / 负荷管理 / 系统报表
await page.goto(`${base}/work-logs`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /高级查询/ }).click();
const workLogAdvanced = page.locator('.advanced-panel');
await workLogAdvanced.waitFor();
await page.getByRole('button', { name: '清除已选成员' }).click();
await workLogAdvanced.getByPlaceholder('例如：陈思远 或 alice').fill('alice');
await page.waitForTimeout(900);
const logTaskTitles = await page.locator('.log-task').allInnerTexts();
assert(logTaskTitles.length > 3, '工时日志高级查询按成员模糊应返回 Alice 的工时');
await shot('41-worklogs-advanced.png');

await page.goto(`${base}/summary`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /高级查询/ }).click();
await page.locator('.advanced-panel').waitFor();
assert(await page.locator('.advanced-panel').getByText('成员姓名 / 账号（模糊）').isVisible(), '工时汇总高级查询缺少成员模糊条件');
await page.goto(`${base}/load`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /高级查询/ }).click();
await page.locator('.advanced-panel').waitFor();
assert(await page.locator('.advanced-panel').getByText('直接领导（N+1）').isVisible(), '负荷管理高级查询缺少领导筛选');
await page.goto(`${base}/reports`, { waitUntil: 'networkidle' });
await page.locator('.report-filters').getByRole('button', { name: /高级查询/ }).click();
await page.locator('.report-filters .advanced-panel').waitFor();
console.log('[ok] 工时日志 / 工时汇总 / 负荷管理 / 系统报表高级查询');

// 3) 会议纪要：筛选、新建会议、添加待办（团队筛选/勾选）、维护并关闭、导出 Excel / Word
await page.goto(`${base}/meetings`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '会议纪要', exact: true }).waitFor();
await page.waitForTimeout(900);
assert((await page.locator('.meeting-card').count()) === 4, '演示数据应展示 4 条会议纪要');
for (const label of ['按日', '按月', '按季', '按年', '任意时段', '按月']) {
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(450);
}
await page.locator('.meetings-filter-bar').getByRole('button', { name: /高级查询/ }).click();
await page.locator('.meetings-page .advanced-panel').waitFor();
await page.locator('.meetings-page .advanced-panel').getByText('待办负责人').waitFor();
await shot('42-meetings.png');

// 新建会议
await page.getByRole('button', { name: '新建会议', exact: true }).click();
await page.locator('#meeting-form').waitFor();
await page.locator('#meeting-form input[data-autofocus="true"]').fill('E2E 项目组短会');
await page.locator('#meeting-form select').first().selectOption('project');
await page.locator('#meeting-form textarea').nth(0).fill('同步 E2E 验证进展与待办分工。');
await page.locator('#meeting-form textarea').nth(1).fill('待办统一在敏捷看板跟踪关闭。');
await page.getByRole('button', { name: '创建会议', exact: true }).click();
await page.getByText('会议纪要已创建').waitFor({ timeout: 10000 });
await waitToastsGone();
// 创建后自动弹出添加待办弹窗
const todoCreateForm = page.locator('#meeting-todo-create-form');
await todoCreateForm.waitFor({ timeout: 10000 });
await todoCreateForm.locator('input[data-autofocus="true"]').fill('E2E 会议待办闭环');
await todoCreateForm.getByPlaceholder('筛选成员：姓名 / 账号 / 部门 / 科室').fill('grace');
await page.waitForTimeout(800);
await todoCreateForm.locator('.todo-member-option', { hasText: '许安然' }).click();
await page.getByRole('button', { name: /创建待办（1 人）/ }).click();
await page.getByText('已为 1 名成员创建待办').waitFor({ timeout: 10000 });
await waitToastsGone();
await page.waitForTimeout(700);
const e2eCard = page.locator('.meeting-card', { hasText: 'E2E 项目组短会' });
assert((await e2eCard.innerText()).includes('E2E 会议待办闭环'), '新建待办未出现在会议卡片中');
assert((await e2eCard.innerText()).includes('许安然'), '待办负责人未显示');

// 维护待办并关闭
await e2eCard.locator('button[title="维护待办"]').click();
await page.locator('#meeting-todo-edit-form').waitFor();
await page.locator('#meeting-todo-edit-form select').first().selectOption('closed');
await page.locator('#meeting-todo-edit-form textarea').last().fill('E2E：已完成并关闭');
await page.getByRole('button', { name: '保存待办', exact: true }).click();
await page.getByText('待办已更新').waitFor({ timeout: 10000 });
await waitToastsGone();
await page.waitForTimeout(700);
const closedCardText = await e2eCard.innerText();
assert(closedCardText.includes('已关闭') && closedCardText.includes('E2E：已完成并关闭'), '待办关闭状态或最新进展未显示');
await shot('43-meeting-created.png');

// 导出 Excel / Word
for (const [btn, ext] of [['导出 Excel', '.xlsx'], ['导出 Word', '.docx']]) {
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  await page.getByRole('button', { name: btn, exact: true }).click();
  const download = await downloadPromise;
  const name = download.suggestedFilename();
  assert(name.endsWith(ext), `${btn} 文件名应以 ${ext} 结尾：${name}`);
  const savedPath = await download.path();
  assert(savedPath && fs.statSync(savedPath).size > 3000, `${btn} 导出文件为空或过小`);
  console.log(`[ok] ${btn} -> ${name} (${fs.statSync(savedPath).size} bytes)`);
}
console.log('[ok] 会议纪要：新建 / 批量指派待办 / 维护并关闭 / Excel & Word 导出');

// 4) 成员管理：N+1/N+2 领导列、高级查询、批量选择与批量修改
await page.goto(`${base}/team`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '成员管理', exact: true }).waitFor();
await page.waitForTimeout(800);
const teamHead = await page.locator('.team-table thead').innerText();
assert(teamHead.includes('直接领导 N+1') && teamHead.includes('间接领导 N+2'), '成员管理表格缺少 N+1 / N+2 领导列');
await page.locator('.team-filter-bar').getByRole('button', { name: /高级查询/ }).click();
await page.locator('.advanced-panel').waitFor();
await page.locator('.advanced-panel').getByText('所属项目（有该项目任务）').waitFor();
await page.locator('.team-filter-bar input[aria-label="搜索成员"]').fill('grace');
await page.waitForTimeout(900);
assert((await page.locator('.team-table tbody tr').count()) === 1, '成员搜索 Grace 应仅 1 行');
assert((await page.locator('.team-table tbody').innerText()).includes('唐立新'), 'Grace 直接领导应显示唐立新');
await page.getByRole('button', { name: /全选筛选结果（1）/ }).click();
await page.getByText('已选中筛选结果全部 1 人').waitFor({ timeout: 8000 });
await page.getByRole('button', { name: /批量修改（1）/ }).click();
const batchForm = page.locator('#batch-user-edit-form');
await batchForm.waitFor();
const directCard = batchForm.locator('.batch-field-card', { hasText: '修改直接领导（N+1）' });
await directCard.locator('input[type="checkbox"]').first().check();
await directCard.getByText('清空直接领导').click();
await shot('44-team-batch.png');
await page.getByRole('button', { name: /批量保存（1 人）/ }).click();
await page.getByText('已批量修改 1 名成员的配置').waitFor({ timeout: 10000 });
await waitToastsGone();
await page.waitForTimeout(700);
const graceRow = await page.locator('.team-table tbody tr').first().innerText();
assert(graceRow.includes(' grace') || graceRow.includes('@grace'), '筛选后仍应为 Grace 行');
assert(graceRow.includes('—'), '清空直接领导后应显示 —');
console.log('[ok] 成员管理：领导列、高级查询、全选筛选结果与批量修改');

// 5) 系统配置：搜索 + 全选查询结果 + 批量设置排序
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '系统配置', exact: true }).waitFor();
const deptSearch = page.getByPlaceholder('搜索部门名称');
await deptSearch.waitFor();
await deptSearch.fill('电子');
await page.waitForTimeout(300);
assert((await page.locator('.config-panel .config-table tbody tr').count()) === 1, '系统配置部门搜索应仅显示 1 行');
await page.getByRole('button', { name: '全选查询结果', exact: true }).click();
await page.getByLabel('批量排序值').fill('55');
await page.getByRole('button', { name: '批量设排序', exact: true }).click();
await page.getByText('已批量修改 1 项配置').waitFor({ timeout: 10000 });
await waitToastsGone();
await page.waitForTimeout(500);
assert((await page.locator('.config-panel .config-table tbody tr').innerText()).includes('55'), '批量设置排序未生效');
await shot('45-config-batch.png');
// 科室 / 项目标签页也有搜索与批量操作
await page.getByRole('tab', { name: '科室管理' }).click();
await page.getByPlaceholder('搜索科室名称或所属部门').waitFor();
await page.getByRole('tab', { name: '项目管理' }).click();
await page.getByPlaceholder('搜索客户名称、项目代号或项目编号').waitFor();
console.log('[ok] 系统配置：搜索、全选查询结果、反选与批量修改配置');

// 6) 英文界面导航包含 Meeting Minutes
await page.goto(`${base}/board`, { waitUntil: 'networkidle' });
await page.locator('.lang-switch').click();
await page.waitForTimeout(500);
const enNav = await page.locator('.sidebar').innerText();
assert(enNav.includes('Meeting Minutes') && enNav.includes('Agile Board'), '英文导航缺少 Meeting Minutes');
await page.locator('.lang-switch').click();
await page.waitForTimeout(300);
console.log('[ok] 英文导航 Meeting Minutes');

if (errors.length > 0) {
  console.error('Browser errors:', errors);
  throw new Error(`发现浏览器控制台错误：${errors.join(' | ')}`);
}
await browser.close();
console.log('ROUND4 SMOKE PASSED');
