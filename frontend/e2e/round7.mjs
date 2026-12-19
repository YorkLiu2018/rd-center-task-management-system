/**
 * 第七轮端到端验收：登录页每日跑马灯寄语、敏捷看板报表视图（饼图 / 柱状图）、
 * 系统配置会议类型（新增 / 改名 / 启停）与会议主持人必填。
 * 前置：使用独立演示库启动 API（默认 BASE_URL=http://localhost:5082），不要对生产/开发业务库运行。
 * 运行：cd frontend && BASE_URL=http://localhost:5082 node e2e/round7.mjs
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

async function shot(name) {
  await page.screenshot({ path: path.join(outDir, name) });
}

async function waitToastsGone() {
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 15000 });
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

// 1) 登录页：每日寄语跑马灯
await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
await page.locator('.login-card').waitFor({ timeout: 10000 });
const marquee = page.locator('.poster-marquee');
await marquee.waitFor({ timeout: 10000 });
assert((await page.locator('.poster-title').count()) === 0, '旧标题应替换为跑马灯');
assert((await page.locator('.poster-marquee-item').count()) === 2, '跑马灯应包含两段相同文案用于无缝滚动');
const quoteText = (await page.locator('.poster-marquee-item').first().innerText()).trim();
assert(quoteText.length > 0, '每日寄语不能为空');
const animationName = await page.locator('.poster-marquee-track').evaluate((el) => getComputedStyle(el).animationName);
assert(animationName.includes('poster-marquee-flow'), `跑马灯应有流动动画，实际：${animationName}`);
await shot('54-login-marquee.png');
await shot('01-login.png');
console.log('[ok] 登录页每日寄语跑马灯');

// 登录管理员
await login('admin', '林知远');

// 2) 敏捷看板报表视图：饼图 / 柱状图 / 部门筛选
await page.getByRole('button', { name: '报表视图', exact: true }).click();
await page.getByRole('heading', { name: '任务与待办状态报表', exact: true }).waitFor({ timeout: 10000 });
await page.locator('.analytics-kpi-card').first().waitFor({ timeout: 15000 });
assert((await page.locator('.analytics-kpi-card').count()) === 2, '应展示任务概览与待办概览两张 KPI 卡片');
assert((await page.locator('.analytics-donut-seg').count()) >= 2, '任务 / 待办状态分布饼图应渲染分段');
assert((await page.locator('.stacked-row').count()) >= 2, '按部门堆叠柱状图应渲染部门行');
const donutLabels = await page.locator('.analytics-donut svg').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
assert(donutLabels.some((label) => label && label.includes('任务状态分布：共')), `缺少任务状态饼图标签：${donutLabels.join('|')}`);
assert(donutLabels.some((label) => label && label.includes('待办状态分布：共')), '缺少待办状态饼图标签');
await page.locator('.analytics-donut-seg').first().focus();
await page.waitForTimeout(200);
await shot('51-board-analytics.png');

const scopeSelect = page.getByLabel('按部门筛选报表', { exact: true });
const [deptResponse] = await Promise.all([
  page.waitForResponse((res) => res.url().includes('/api/board/analytics?departmentId=') && res.status() === 200),
  scopeSelect.selectOption({ label: '软件开发部' }),
]);
assert(deptResponse.ok(), '按部门筛选报表接口应成功');
await page.waitForFunction(() => {
  const el = document.querySelector('.analytics-card-scope');
  return el && el.textContent && el.textContent.includes('软件开发部');
}, null, { timeout: 10000 });
await scopeSelect.selectOption({ label: '全部部门' });
await page.waitForTimeout(600);
console.log('[ok] 敏捷看板报表视图（任务 / 待办饼图、按部门柱状图、部门筛选）');

// 3) 系统配置 → 会议类型：新增 / 改名
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '系统配置', exact: true }).waitFor();
await page.getByRole('tab', { name: '会议类型', exact: true }).click();
const configPanel = page.locator('.config-panel');
await configPanel.getByText('部门会议', { exact: true }).waitFor({ timeout: 10000 });
assert((await configPanel.locator('tbody tr').count()) === 4, '应展示 4 个默认会议类型');
await configPanel.getByRole('button', { name: '新增会议类型', exact: true }).click();
const typeForm = page.locator('#meeting-type-form');
await typeForm.waitFor({ timeout: 10000 });
await typeForm.locator('input').first().fill('客户评审会');
await page.getByRole('button', { name: '创建会议类型', exact: true }).click();
await page.getByText('会议类型已创建').waitFor({ timeout: 10000 });
await waitToastsGone();
const newTypeRow = configPanel.locator('tbody tr', { hasText: '客户评审会' });
await newTypeRow.waitFor({ timeout: 10000 });
await newTypeRow.getByRole('button', { name: /编辑会议类型/ }).click();
await typeForm.waitFor({ timeout: 10000 });
await typeForm.locator('input').first().fill('客户方案评审会');
await page.getByRole('button', { name: '保存修改', exact: true }).click();
await page.getByText('会议类型已更新').waitFor({ timeout: 10000 });
await waitToastsGone();
await configPanel.locator('tbody tr', { hasText: '客户方案评审会' }).waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
await shot('53-meeting-types-config.png');
console.log('[ok] 系统配置会议类型新增 / 改名');

// 4) 新建会议：仅配置的启用类型可选 + 会议主持人必填
await page.goto(`${base}/meetings`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '会议纪要', exact: true }).waitFor();
await page.getByRole('button', { name: '新建会议', exact: true }).first().click();
const meetingForm = page.locator('#meeting-form');
await meetingForm.waitFor({ timeout: 10000 });
const typeSelect = meetingForm.locator('select').first();
await page.waitForFunction(() => {
  const select = document.querySelector('#meeting-form select');
  return select && select.options.length >= 5;
}, null, { timeout: 10000 });
const optionTexts = await typeSelect.locator('option').allInnerTexts();
for (const expected of ['部门会议', '科室会议', '项目组会议', '其它会议', '客户方案评审会']) {
  assert(optionTexts.includes(expected), `会议类型下拉应包含已配置类型「${expected}」，实际：${optionTexts.join('、')}`);
}
assert(!optionTexts.includes('客户评审会'), '改名后的旧名称不应再出现在下拉选项中');
await meetingForm.getByPlaceholder('例如：软件开发部周例会').fill('第七轮验收会议');
const hostInput = meetingForm.locator('input[placeholder="例如：林知远"]');
assert((await hostInput.count()) === 1, '新建会议应有会议主持人输入框');
assert((await hostInput.inputValue()) === '林知远', '新建会议默认主持人为当前登录人');
await hostInput.fill('');
await page.getByRole('button', { name: '创建会议', exact: true }).click();
await meetingForm.getByText('请填写会议主持人。').waitFor({ timeout: 5000 });
await hostInput.fill('周明哲');
await typeSelect.selectOption({ label: '客户方案评审会' });
await meetingForm.locator('select').nth(1); // ensure form mounted
await page.getByRole('button', { name: '创建会议', exact: true }).click();
await page.getByText(/会议纪要已创建/).first().waitFor({ timeout: 15000 });
await waitToastsGone();
// 创建会议后自动打开「添加会议待办」，关闭它
const todoModal = page.locator('.modal', { has: page.locator('#meeting-todo-create-form') });
await todoModal.waitFor({ timeout: 10000 });
await todoModal.getByRole('button', { name: '取消', exact: true }).click();
await page.waitForTimeout(900);
const meetingCard = page.locator('.meeting-card', { hasText: '第七轮验收会议' });
await meetingCard.waitFor({ timeout: 15000 });
const cardText = await meetingCard.innerText();
assert(cardText.includes('客户方案评审会'), '会议卡片应显示配置的会议类型名称');
assert(cardText.includes('主持人：周明哲'), '会议卡片应显示会议主持人');
await meetingCard.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await shot('52-meeting-host-type.png');
console.log('[ok] 会议类型下拉仅显示配置项 + 主持人必填并展示');

// 5) 停用自定义会议类型后：新建会议不可选，历史会议仍显示原类型名称与主持人
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: '会议类型', exact: true }).click();
const customRow = configPanel.locator('tbody tr', { hasText: '客户方案评审会' });
await customRow.waitFor({ timeout: 10000 });
await customRow.getByRole('button', { name: /编辑会议类型/ }).click();
await typeForm.waitFor({ timeout: 10000 });
await typeForm.locator('input[type=checkbox]').uncheck();
await page.getByRole('button', { name: '保存修改', exact: true }).click();
await page.getByText('会议类型已更新').waitFor({ timeout: 10000 });
await waitToastsGone();
await page.goto(`${base}/meetings`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '新建会议', exact: true }).first().click();
await meetingForm.waitFor({ timeout: 10000 });
await page.waitForTimeout(700);
const disabledOptions = await typeSelect.locator('option').allInnerTexts();
assert(!disabledOptions.includes('客户方案评审会'), '停用后的会议类型不应出现在新建会议下拉选项中');
await page.getByRole('button', { name: '取消', exact: true }).click();
const existingCard = page.locator('.meeting-card', { hasText: '第七轮验收会议' });
await existingCard.waitFor({ timeout: 10000 });
const existingText = await existingCard.innerText();
assert(existingText.includes('客户方案评审会'), '停用类型后历史会议仍应显示原会议类型名称');
assert(existingText.includes('主持人：周明哲'), '历史会议主持人应保留');
console.log('[ok] 停用会议类型后下拉不可选，历史会议保留类型名称与主持人');

assert(errors.length === 0, `浏览器控制台不应有错误：${errors.join(' | ')}`);
await browser.close();
console.log('round7 e2e passed');
