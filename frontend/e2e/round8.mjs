/**
 * 第八轮端到端验收：报表视图高级查询（任意人员 / 部门 / 科室 / 负荷分组动态匹配、按人员柱状图）
 * 与登录页每日短句（30 天每天不重样循环）。
 * 前置：使用独立演示库启动 API（默认 BASE_URL=http://localhost:5082），不要对生产/开发业务库运行。
 * 运行：cd frontend && BASE_URL=http://localhost:5082 node e2e/round8.mjs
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

// 从源码读取 30 条副标题短句，计算当天应展示的文案（与前端 getDailyShortQuote 相同算法）
const quoteSource = fs.readFileSync(path.resolve(__dirname, '../src/lib/dailyQuote.ts'), 'utf8');
const shortBlock = /export const DAILY_SHORT_QUOTES: string\[\] = \[([\s\S]*?)\];/.exec(quoteSource);
const shortQuotes = Array.from(shortBlock[1].matchAll(/'([^']+)'/g), (m) => m[1]);
const now = new Date();
const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const [y, m, d] = todayLocal.split('-').map(Number);
const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
const expectedShortQuote = shortQuotes[((dayNumber % shortQuotes.length) + shortQuotes.length) % shortQuotes.length];

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', acceptDownloads: true });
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

async function waitToastsGone() {
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 15000 });
}

function waitAnalytics(predicate) {
  return page.waitForResponse((res) => {
    if (!res.url().includes('/api/board/analytics') || res.request().method() !== 'GET' || res.status() !== 200) {
      return false;
    }
    return predicate(new URL(res.url()));
  }, { timeout: 15000 });
}

async function waitScopeContains(text) {
  await page.waitForFunction(
    (needle) => {
      const el = document.querySelector('.analytics-scope-line');
      return el && el.textContent && el.textContent.includes(needle);
    },
    text,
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
  await page.waitForTimeout(500);
}

// 1) 登录页：每日短句（30 条循环）
await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
await page.locator('.login-card').waitFor({ timeout: 10000 });
const descText = (await page.locator('.poster-desc').innerText()).trim();
assert(shortQuotes.length === 30, '短句池应为 30 条');
assert(descText === expectedShortQuote, `副标题短句应为当日寄语「${expectedShortQuote}」，实际：${descText}`);
assert(descText.length <= 20, '副标题短句应为更简短的一句话');
const loginText = await page.locator('.login-page').innerText();
assert(!loginText.includes('选中任何一位同事'), '旧的长段副标题文案应已移除');
assert(!loginText.includes('任务流转留痕，工时只有一个真相源'), '旧的长段副标题文案应已移除');
assert((await page.locator('.poster-marquee-item').count()) === 2, '主标题跑马灯应保留');
await shot('54-login-marquee.png');
await shot('01-login.png');
console.log('[ok] 登录页副标题每日短句（30 条循环）');

// 登录管理员
await login('admin', '林知远');

// 2) 敏捷看板报表视图 → 高级查询
await page.getByRole('button', { name: '报表视图', exact: true }).click();
await page.getByRole('heading', { name: '任务与待办状态报表', exact: true }).waitFor({ timeout: 10000 });
await page.locator('.analytics-kpi-card').first().waitFor({ timeout: 15000 });
assert((await page.locator('.analytics-chart-card[aria-label="按人员任务状态柱状图"]').count()) === 1, '应展示按人员任务状态柱状图');
assert((await page.locator('.analytics-chart-card[aria-label="按人员待办状态柱状图"]').count()) === 1, '应展示按人员待办状态柱状图');
await waitScopeContains('全部人员 / 全部部门');

const overallText = await page.locator('.analytics-kpi-card').first().innerText();
await page.getByRole('button', { name: /高级查询/ }).click();
const advancedPanel = page.locator('.analytics-advanced-panel');
await advancedPanel.waitFor({ timeout: 10000 });

// 2.1 部门 + 科室级联
const deptSelect = page.getByLabel('按部门筛选报表', { exact: true });
const sectionSelect = page.getByLabel('按科室筛选报表', { exact: true });
const [deptResponse] = await Promise.all([
  waitAnalytics((url) => url.searchParams.get('departmentId') && !url.searchParams.get('sectionId')),
  deptSelect.selectOption({ label: '软件开发部' }),
]);
const deptJson = await deptResponse.json();
assert(deptJson.departmentName === '软件开发部', '按部门筛选应返回部门名称');
await waitScopeContains('部门：软件开发部');
await sectionSelect.locator('option', { hasText: '软件开发部 · 软件一科' }).waitFor({ state: 'attached', timeout: 10000 });
const [sectionResponse] = await Promise.all([
  waitAnalytics((url) => url.searchParams.get('departmentId') && url.searchParams.get('sectionId')),
  sectionSelect.selectOption({ label: '软件开发部 · 软件一科' }),
]);
const sectionJson = await sectionResponse.json();
assert(sectionJson.departmentName === '软件开发部' && sectionJson.sectionName === '软件一科', '部门 + 科室筛选结果应匹配');
assert(sectionJson.tasks.total <= deptJson.tasks.total, '科室筛选应在部门范围内进一步收窄');
await waitScopeContains('科室：软件一科');
console.log('[ok] 报表高级查询：部门 + 科室级联筛选');

// 清空筛选
await page.getByRole('button', { name: '清空筛选', exact: true }).click();
await waitScopeContains('全部人员 / 全部部门');
assert((await page.locator('.analytics-advanced-panel .advanced-count').count()) === 0, '清空筛选后高级条件计数应清零');

// 2.2 任意人员（远程模糊搜索选择）
const personInput = page.getByLabel('按人员筛选报表', { exact: true });
await personInput.click();
await personInput.fill('陈思远');
const aliceOption = page.getByRole('option', { name: /陈思远/ }).first();
await aliceOption.waitFor({ timeout: 10000 });
const [personResponse] = await Promise.all([
  waitAnalytics((url) => Boolean(url.searchParams.get('assigneeId'))),
  aliceOption.click(),
]);
const personJson = await personResponse.json();
assert(personJson.assigneeName === '陈思远', '人员筛选应返回所选成员');
assert(personJson.members.length === 1 && personJson.members[0].userId === personJson.assigneeId, '按人员筛选时成员分布只包含该成员');
await waitScopeContains('人员：陈思远');
const personMemberChart = page.locator('.analytics-chart-card[aria-label="按人员任务状态柱状图"]');
assert((await personMemberChart.locator('.stacked-row').count()) === 1, '按人员筛选后人员柱状图仅一行');
const personText = await page.locator('.analytics-kpi-card').first().innerText();
assert(personText !== overallText || personJson.tasks.total === 0, '人员筛选后任务概览应随查询结果变化');
console.log('[ok] 报表高级查询：任意人员筛选与成员分布联动');

// 清空筛选
await page.getByRole('button', { name: '清空筛选', exact: true }).click();
await waitScopeContains('全部人员 / 全部部门');

// 2.3 任意负荷分组（演示分组：软件一科 4 人）
const groupSelect = page.getByLabel('按分组筛选报表', { exact: true });
const [groupResponse] = await Promise.all([
  waitAnalytics((url) => Boolean(url.searchParams.get('groupId'))),
  groupSelect.selectOption({ label: '软件一科（4 人）' }),
]);
const groupJson = await groupResponse.json();
assert(groupJson.groupName === '软件一科', '分组筛选应返回分组名称');
assert(groupJson.groupId && groupJson.members.length === 4, '分组筛选应展示分组内 4 名成员的分布');
assert(groupJson.departments.length >= 1, '分组筛选应按成员所属部门动态匹配');
await waitScopeContains('分组：软件一科');
const groupMemberChart = page.locator('.analytics-chart-card[aria-label="按人员任务状态柱状图"]');
await groupMemberChart.locator('.stacked-row').first().waitFor({ timeout: 10000 });
assert((await groupMemberChart.locator('.stacked-row').count()) === 4, '分组筛选后人员柱状图应展示 4 名成员');
await page.waitForTimeout(400);
await shot('55-board-analytics-advanced.png', true);
console.log('[ok] 报表高级查询：任意负荷分组筛选与成员柱状图');

// 2.4 分组 + 部门交集（软件一科分组 ∩ 测试验证部 = 无匹配数据）
const [combineResponse] = await Promise.all([
  waitAnalytics((url) => url.searchParams.get('groupId') && url.searchParams.get('departmentId')),
  deptSelect.selectOption({ label: '测试验证部' }),
]);
const combineJson = await combineResponse.json();
assert(combineJson.groupName === '软件一科' && combineJson.departmentName === '测试验证部', '组合筛选条件应同时生效');
assert(combineJson.tasks.total === 0 && combineJson.todos.total === 0 && combineJson.members.length === 0, '分组与部门无交集时动态结果应为空');
await waitScopeContains('部门：测试验证部');
console.log('[ok] 报表高级查询：多条件交集动态匹配为空');

assert(errors.length === 0, `浏览器控制台不应有错误：${errors.join(' | ')}`);
await browser.close();
console.log('round8 e2e passed');
