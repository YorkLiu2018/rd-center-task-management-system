/**
 * 端到端冒烟验证（真实 Chrome + 真实 MySQL + 真实前后端）。
 * 前置：本地 MySQL 运行中；API 以 Development 模式启动在 :5080 且使用全新演示数据（见 README 的“重置演示数据”）；Vite 开发服务器在 :5173。
 * 运行：cd frontend && node e2e/smoke.mjs
 * 可选环境变量：BASE_URL（默认 http://localhost:5173）、CHROME_PATH（默认 D:/TOOLS/chrome-win/chrome.exe）。
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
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

async function shot(name, fullPage = false) {
  await page.screenshot({ path: path.join(outDir, name), fullPage });
}

/** 整页截图：临时把视口高度设为页面高度，让 sticky 侧栏完整铺满，避免 fullPage 截图底部露出空白。 */
async function shotPage(name) {
  const height = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.innerHeight));
  await page.setViewportSize({ width: 1440, height });
  await page.waitForTimeout(220);
  await shot(name);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.waitForTimeout(150);
}

async function waitToastsGone() {
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 12000 });
}

async function login(username, { password = 'Demo@123', expectedName } = {}) {
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/board**', { timeout: 15000 });
  const name = expectedName ?? (username === 'admin' ? '林知远' : '陈思远');
  await page.getByRole('heading', { name }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
}

async function apiLoginStatus(username, password) {
  const apiBase = process.env.API_BASE || 'http://localhost:5080';
  const response = await fetch(`${apiBase}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return response.status;
}

async function dragCard(title, targetColClass) {
  const card = page.locator('.task-drag-wrap').filter({ hasText: title }).first();
  const col = page.locator(`.kanban-col.${targetColClass}`);
  await card.scrollIntoViewIfNeeded();
  const cb = await card.boundingBox();
  const tb = await col.boundingBox();
  assert(cb && tb, `找不到拖拽坐标：${title} -> ${targetColClass}`);
  await page.mouse.move(cb.x + cb.width / 2, cb.y + 24);
  await page.mouse.down();
  await page.mouse.move(cb.x + cb.width / 2 + 14, cb.y + 32, { steps: 4 });
  await page.mouse.move(tb.x + tb.width / 2, tb.y + 110, { steps: 14 });
  await page.waitForTimeout(180);
  await page.mouse.up();
}

// 1) 登录页：新品牌名称 + 皮肤/语言切换 + 开发者联系方式
await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
assert((await page.title()).includes('研发中心北辰管理系统'), '页面标题未更新为新系统名称');
assert((await page.locator('.login-title').innerText()).includes('登录研发中心北辰管理系统'), '登录标题未更新');
const loginContact = await page.locator('.login-contact').innerText();
assert(loginContact.includes('刘昌元') && loginContact.includes('liuchangyuan@btl-auto.com'), '登录页缺少开发者联系方式');
assert((await page.locator('.login-prefs .theme-swatch').count()) === 3, '登录页应提供 3 套皮肤');
assert((await page.locator('.login-prefs .lang-switch').count()) === 1, '登录页应提供语言切换');
const hintText = await page.locator('.initial-hint').innerText();
assert(hintText.includes('admin') && hintText.includes('Demo@123'), '登录页应提示首次登录默认管理员账号与默认密码');
await shot('01-login.png');
console.log('[ok] 登录页品牌、皮肤/语言控件与联系方式');

// 2) 敏捷看板（干净演示数据）
await login('alice');
await shotPage('02-board.png');

// 2.1 顶部标题粘性固定
const beforeScroll = await page.evaluate(() => document.documentElement.scrollHeight);
assert(beforeScroll > 1100, '看板页面高度不足以验证滚动');
await page.evaluate(() => window.scrollTo(0, 650));
await page.waitForTimeout(400);
const stickyBox = await page.locator('.board-sticky-head').boundingBox();
assert(stickyBox && stickyBox.y >= -2 && stickyBox.y <= 4, `滚动后看板顶部标题未固定在顶部：${JSON.stringify(stickyBox)}`);
assert(await page.getByRole('heading', { name: '敏捷看板', exact: true }).isVisible(), '滚动后看板标题应保持可见');
await page.evaluate(() => window.scrollTo(0, 0));
console.log('[ok] 看板滚动时顶部标题固定');

// 2.2 个人任务/工时趋势图：按年 / 按月 / 按周 / 按日
await page.locator('.trend-panel').scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
async function trendNumbers() {
  return page.locator('.trend-kpi-value').allInnerTexts();
}
const monthNumbers = await trendNumbers();
assert(monthNumbers.length === 4 && Number(monthNumbers[2].replace(/[^\d.]/g, '')) > 0, `个人趋势按月应展示计划工时：${monthNumbers}`);
assert((await page.locator('.trend-hit').count()) > 0, '个人趋势图缺少可交互数据区');
for (const label of ['按周', '按日', '按年', '按月']) {
  await page.locator('.trend-panel').getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(900);
  assert((await page.locator('.trend-panel .trend-hit').count()) > 0, `趋势粒度 ${label} 未渲染数据`);
}
await page.waitForTimeout(400);
await shot('03-board-trend.png');
console.log('[ok] 个人趋势图（年/月/周/日）与粘性标题');

// 3) 看板拖拽流转：非法拦截 -> 开始处理 -> 阻塞（必须填写原因）
await page.evaluate(() => window.scrollTo(0, 0));
await dragCard('任务状态流转历史补全', 'col-done');
await page.getByText(/不能直接移到「已完成」/).waitFor({ timeout: 5000 });
assert((await page.locator('.kanban-col.col-todo').innerText()).includes('任务状态流转历史补全'), '非法拖拽不应改变任务列');
console.log('[ok] 非法流转被拦截');

await dragCard('任务状态流转历史补全', 'col-in_progress');
await page.getByText(/已流转为进行中/).waitFor({ timeout: 8000 });
await page.waitForTimeout(900);
assert((await page.locator('.kanban-col.col-in_progress').innerText()).includes('任务状态流转历史补全'), '任务未移入进行中列');
console.log('[ok] 待开始 -> 进行中');

await dragCard('任务状态流转历史补全', 'col-blocked');
let dialog = page.getByRole('dialog');
await dialog.waitFor({ timeout: 5000 });
await dialog.getByRole('textbox').fill('等待联调环境开放，接口联调暂时无法继续');
await page.waitForTimeout(350);
await shot('04-blocked-dialog.png');
await dialog.getByRole('button', { name: '确认阻塞' }).click();
await page.getByText(/已流转为已阻塞/).waitFor({ timeout: 8000 });
await dialog.waitFor({ state: 'hidden' });
await page.waitForTimeout(900);
assert((await page.locator('.kanban-col.col-blocked').innerText()).includes('等待联调环境开放'), '阻塞原因未显示在卡片上');
await waitToastsGone();
await shot('05-board-with-blocked.png');
console.log('[ok] 进行中 -> 阻塞 并填写原因');

// 4) 任务详情时间线与解除阻塞
await page.locator('.task-drag-wrap').filter({ hasText: '任务状态流转历史补全' }).locator('.task-card-title').click();
const detail = page.getByRole('dialog');
await detail.waitFor({ timeout: 5000 });
await detail.getByRole('heading', { name: /流转记录/ }).waitFor();
await page.waitForTimeout(450);
const detailText = await detail.innerText();
for (const expected of ['创建为「待开始」', '待开始 → 进行中', '进行中 → 已阻塞', '解除阻塞', '等待联调环境开放']) {
  assert(detailText.includes(expected), `任务详情缺少：${expected}`);
}
await shot('06-task-detail.png');
await detail.getByRole('button', { name: '解除阻塞' }).click();
await page.getByText(/已更新为「进行中」/).waitFor({ timeout: 8000 });
await page.waitForTimeout(700);
const detailAfter = await detail.innerText();
for (const expected of ['进行中', '标记完成', '标记阻塞']) {
  assert(detailAfter.includes(expected), `解除阻塞后详情缺少：${expected}`);
}
assert(!detailAfter.includes('解除阻塞'), '解除阻塞后不应再出现“解除阻塞”按钮');
await detail.getByRole('button', { name: '关闭', exact: true }).first().click();
await detail.waitFor({ state: 'hidden' });
await waitToastsGone();
console.log('[ok] 详情时间线 + 解除阻塞');

// 5) 卡片快捷记工时弹窗
await page.locator('.task-drag-wrap').filter({ hasText: '敏捷看板个人视图联调' }).locator('.log-quick-btn').click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '填报工时' }).waitFor();
await page.waitForTimeout(350);
await shot('07-quick-log-modal.png');
await dialog.getByRole('button', { name: '取消' }).click();
await dialog.waitFor({ state: 'hidden' });
await waitToastsGone();
console.log('[ok] 卡片快捷记工时入口');

// 6) 任务页：模糊查询 / 高级查询 / 新建任务
await page.getByRole('link', { name: '任务管理', exact: true }).click();
await page.waitForURL('**/tasks');
await page.getByRole('heading', { name: '任务管理', exact: true }).waitFor();
await page.waitForTimeout(700);
await shotPage('08-tasks.png');

// 6.1 模糊查询
const taskSearch = page.getByLabel('模糊搜索任务');
await taskSearch.fill('个人视图');
await page.waitForTimeout(700);
let taskRows = page.locator('.tasks-table tbody tr');
assert((await taskRows.count()) >= 1, '任务模糊搜索应有结果');
assert((await page.locator('.tasks-table tbody').innerText()).includes('敏捷看板个人视图联调'), '任务模糊搜索结果不正确');
await taskSearch.fill('');
await page.waitForTimeout(700);

// 6.2 高级查询与多选状态
await page.getByRole('button', { name: /高级查询/ }).click();
await page.waitForTimeout(350);
await page.getByLabel('负责人姓名 / 账号（模糊）').fill('陈思远');
await page.waitForTimeout(700);
assert((await page.locator('.tasks-table tbody tr').count()) > 0, '按负责人模糊查询应有结果');
assert((await page.locator('.tasks-table tbody').innerText()).includes('陈思远'), '负责人模糊查询结果不含陈思远');
await page.locator('.advanced-panel select').first().selectOption({ label: '软件开发部 · 软件一科' });
await page.waitForTimeout(700);
assert((await page.locator('.tasks-table tbody tr').count()) > 0, '按科室筛选应有结果');
await page.locator('.advanced-panel').getByRole('button', { name: '进行中' }).click();
await page.waitForTimeout(900);
const pendingRows = await page.locator('.tasks-table tbody tr').allInnerTexts();
assert(pendingRows.length > 0 && pendingRows.every((text) => text.includes('进行中')), '状态多选筛选结果应全部为进行中');
await shotPage('09-tasks-advanced.png');
await page.getByRole('button', { name: '清空筛选' }).click();
await page.waitForTimeout(600);
await page.getByRole('button', { name: /高级查询/ }).click();
console.log('[ok] 任务模糊查询与高级筛选');

// 6.3 新建任务
await page.getByRole('button', { name: '新建任务' }).first().click();
dialog = page.getByRole('dialog');
await dialog.waitFor();
await page.waitForTimeout(350);
await shot('10-task-modal.png');
await dialog.getByRole('textbox', { name: /任务标题/ }).fill('E2E 验收任务：看板回归与截图');
await dialog.getByRole('textbox', { name: /任务描述/ }).fill('通过浏览器端到端创建，验证任务 CRUD、看板联动与工时汇总。');
await dialog.getByLabel(/^所属项目/).selectOption({ label: '北辰汽车 · BC-EPS · PRJ-2026-001' });
await dialog.getByLabel(/计划工时/).fill('2.5');
await dialog.getByRole('button', { name: '创建任务' }).click();
await page.getByText('任务已创建').waitFor({ timeout: 10000 });
await page.waitForTimeout(700);
await waitToastsGone();
await shotPage('11-tasks-after-create.png');
await taskSearch.fill('E2E 验收');
await page.waitForTimeout(700);
const e2eTaskRow = page.locator('.tasks-table tbody tr');
assert((await e2eTaskRow.count()) === 1, '新建任务应能通过关键词搜索到');
const e2eTaskText = await e2eTaskRow.innerText();
assert(e2eTaskText.includes('北辰汽车') && e2eTaskText.includes('BC-EPS') && e2eTaskText.includes('PRJ-2026-001'), '任务列表未显示所属项目信息');
await taskSearch.fill('');
await page.waitForTimeout(600);
console.log('[ok] 新建任务（含项目选择与项目列显示）');

// 7) 工时日志页：列表 -> 模糊查询 -> 填报工时 -> 保存后实时汇总
await page.getByRole('link', { name: '工时日志', exact: true }).click();
await page.waitForURL('**/work-logs');
await page.getByRole('heading', { name: '工时日志' }).waitFor();
await page.waitForTimeout(700);
await shotPage('12-worklogs.png');

await page.getByRole('button', { name: '填报工时' }).first().click();
dialog = page.getByRole('dialog');
await dialog.waitFor();
await dialog.getByLabel(/^任务/).selectOption({ label: '【待开始】E2E 验收任务：看板回归与截图' });
await dialog.getByRole('button', { name: '2 小时' }).click();
await dialog.getByLabel(/^备注/).fill('编写并执行端到端验收脚本');
await page.waitForTimeout(350);
await shot('13-worklog-modal.png');
await dialog.getByRole('button', { name: '保存工时' }).click();
await page.getByText('已记录 2 小时').waitFor({ timeout: 10000 });
await page.waitForTimeout(700);
await waitToastsGone();
await shotPage('14-worklogs-after-log.png');
assert((await page.locator('.log-project').first().innerText()).includes('北辰汽车'), '工时日志未显示任务所属项目');

const logSearch = page.getByLabel('模糊搜索工时');
await logSearch.fill('端到端');
await page.waitForTimeout(750);
const logRowsText = await page.locator('.log-list').innerText();
assert(logRowsText.includes('E2E 验收任务：看板回归与截图'), '工时日志模糊查询未命中新记录');
await page.getByRole('button', { name: '重置筛选' }).click();
await page.waitForTimeout(600);
console.log('[ok] 填报工时、模糊查询并实时汇总');

// 8) 工时汇总：日 / 周 / 数据表
await page.getByRole('link', { name: '工时汇总', exact: true }).click();
await page.waitForURL('**/summary');
await page.getByRole('heading', { name: '工时汇总' }).waitFor();
await page.waitForTimeout(900);
await shotPage('15-summary-day.png');
const lastHit = page.locator('.chart-hit').last();
await lastHit.hover();
await page.waitForTimeout(250);
assert((await page.locator('.chart-tooltip').innerText()).includes('小时'), '图表悬停提示未出现');
await page.mouse.move(12, 12);
await page.getByRole('button', { name: '周', exact: true }).click();
await page.waitForTimeout(900);
await shotPage('16-summary-week.png');
await page.getByRole('button', { name: '数据表' }).click();
await page.locator('.summary-bucket-table tbody tr').first().waitFor();
const bucketRows = await page.locator('.summary-bucket-table tbody tr').count();
assert(bucketRows > 0, '数据表视图没有行');
await page.getByRole('button', { name: '图表' }).click();
console.log('[ok] 工时汇总（日/周/数据表/悬停提示）');

// 9) 管理员：成员管理 + 新增成员 + 修改/复位密码
await page.getByRole('button', { name: '退出登录' }).click();
await page.waitForURL('**/login');
await login('admin');
await page.getByRole('link', { name: '成员管理', exact: true }).click();
await page.waitForURL('**/team');
await page.getByRole('heading', { name: '成员管理' }).waitFor();
await page.waitForTimeout(700);
assert((await page.locator('.team-table thead').innerText()).includes('科室'), '成员管理表格缺少科室列');
await shotPage('17-team.png');

const memberSearch = page.getByLabel('搜索成员');
await memberSearch.fill('陈思远');
await page.waitForTimeout(800);
assert((await page.locator('.team-table tbody tr').count()) === 1, '成员模糊查询应只匹配 1 条');
await memberSearch.fill('');
await page.waitForTimeout(700);

await page.getByRole('button', { name: '新增成员' }).first().click();
dialog = page.getByRole('dialog');
await dialog.waitFor();
await page.waitForTimeout(450);
await dialog.getByLabel(/^用户名/).fill('e2epwd');
await dialog.getByLabel(/^姓名/).fill('密码验证员');
await dialog.getByLabel(/^所属科室/).selectOption({ label: '软件二科' });
await dialog.getByLabel(/^初始密码/).fill('E2ePass@123');
await shot('18-team-modal.png');
await dialog.getByRole('button', { name: '创建成员' }).click();
await page.getByText('成员账号已创建').waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
await waitToastsGone();

await memberSearch.fill('e2epwd');
await page.waitForTimeout(850);
const newRow = page.locator('.team-table tbody tr').filter({ hasText: '密码验证员' }).first();
await newRow.waitFor({ timeout: 8000 });
assert((await newRow.innerText()).includes('软件二科'), '新成员未显示所属科室');
assert((await apiLoginStatus('e2epwd', 'E2ePass@123')) === 200, '新成员初始密码应可登录');

// 复位为临时密码
await newRow.getByTitle('修改 / 复位密码').click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '修改 / 复位密码' }).waitFor();
await page.waitForTimeout(350);
await shot('19-password-modal.png');
await dialog.getByRole('button', { name: /复位为临时密码/ }).click();
await dialog.getByRole('button', { name: '生成临时密码' }).click();
const tempCode = dialog.locator('.password-result-box code');
await tempCode.waitFor({ timeout: 8000 });
const tempPassword = (await tempCode.innerText()).trim();
assert(tempPassword.length === 12, `临时密码长度应为 12，实际 ${tempPassword.length}`);
await shot('20-password-result.png');
await dialog.getByRole('button', { name: '我已记录，关闭' }).click();
await dialog.waitFor({ state: 'hidden' });
await waitToastsGone();
assert((await apiLoginStatus('e2epwd', 'E2ePass@123')) === 401, '复位密码后旧密码应失效');
assert((await apiLoginStatus('e2epwd', tempPassword)) === 200, '临时密码应可登录');

// 指定新密码
await newRow.getByTitle('修改 / 复位密码').click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '修改 / 复位密码' }).waitFor();
await dialog.getByLabel(/^新密码/).fill('NewE2e@456');
await dialog.getByLabel(/^确认新密码/).fill('NewE2e@456');
await dialog.getByRole('button', { name: '修改密码' }).click();
await page.getByText('密码已修改，该成员旧的登录状态已失效').waitFor({ timeout: 8000 });
await dialog.waitFor({ state: 'hidden' });
await waitToastsGone();
assert((await apiLoginStatus('e2epwd', tempPassword)) === 401, '修改密码后临时密码应失效');
assert((await apiLoginStatus('e2epwd', 'NewE2e@456')) === 200, '管理员指定的新密码应可登录');
await memberSearch.fill('');
await page.waitForTimeout(600);
console.log('[ok] 成员管理：搜索、新增带科室成员、复位临时密码、指定新密码');

// 10) 管理员任务弹窗：远程模糊人员选择器
await page.getByRole('link', { name: '任务管理', exact: true }).click();
await page.waitForURL('**/tasks');
await page.getByRole('button', { name: '新建任务' }).first().click();
dialog = page.getByRole('dialog');
await dialog.waitFor();
const picker = dialog.getByRole('combobox', { name: '负责人', exact: true });
await picker.click();
await picker.fill('陈思远');
await page.getByRole('option', { name: /陈思远/ }).waitFor({ timeout: 6000 });
await page.waitForTimeout(650);
assert((await picker.inputValue()) === '陈思远', `人员选择器输入框不应被清空，实际为「${await picker.inputValue()}」`);
assert(
  (await page.locator('.user-picker-dropdown .user-picker-option').count()) === 1,
  '人员选择器输入关键字后应只显示匹配成员',
);
await shot('21-task-picker.png');
await page.locator('.user-picker-dropdown').getByRole('option', { name: /陈思远/ }).click();
assert((await picker.inputValue()).includes('陈思远'), '人员选择器未回填所选成员');
await dialog.getByRole('button', { name: '取消' }).click();
await dialog.waitFor({ state: 'hidden' });
console.log('[ok] 远程模糊人员选择器（弹窗内不被裁剪）');

// 11) 系统配置：部门 / 科室 / 联系信息 / 角色说明
await page.getByRole('link', { name: '系统配置', exact: true }).click();
await page.waitForURL('**/system-config');
await page.getByRole('heading', { name: '系统配置' }).waitFor();
await page.waitForTimeout(700);
await shotPage('22-system-config.png');
await page.getByRole('tab', { name: '科室管理' }).click();
await page.locator('.config-table tbody tr').first().waitFor();
assert((await page.locator('.config-table tbody tr').count()) === 10, '应展示 10 个演示科室');
assert((await page.locator('.config-table').innerText()).includes('电子硬件开发一科'), '科室列表缺少电子硬件开发一科');
await shotPage('23-system-config-sections.png');
await page.getByRole('button', { name: '新增科室' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '新增科室' }).waitFor();
await page.waitForTimeout(300);
await shot('24-system-config-section-modal.png');
await dialog.getByRole('button', { name: '取消' }).click();
await dialog.waitFor({ state: 'hidden' });

await page.getByRole('tab', { name: '项目管理' }).click();
await page.locator('.config-table tbody tr').first().waitFor();
const projectTableText = await page.locator('.config-table').innerText();
assert(projectTableText.includes('北辰汽车') && projectTableText.includes('BC-EPS') && projectTableText.includes('PRJ-2026-001'), '项目配置列表缺少演示项目');
assert(projectTableText.includes('恒基电子') && projectTableText.includes('HJ-HW'), '项目配置列表缺少电子硬件项目');
await shot('34-system-config-projects.png');
await page.getByRole('button', { name: '新增项目' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '新增项目' }).waitFor();
await page.waitForTimeout(350);
await dialog.getByLabel(/^客户名称/).fill('E2E 客户');
await dialog.getByLabel(/^项目代号/).fill('E2E-PRJ');
await dialog.getByLabel(/^项目编号/).fill('PRJ-E2E-001');
await shot('35-project-modal.png');
await dialog.getByRole('button', { name: '创建项目' }).click();
await page.getByText('项目已创建').waitFor({ timeout: 8000 });
await page.waitForTimeout(700);
await waitToastsGone();
assert((await page.locator('.config-table').innerText()).includes('E2E-PRJ'), '新增项目未出现在项目配置列表');

await page.getByRole('tab', { name: '联系信息' }).click();
const devNameInput = page.getByLabel(/开发者姓名/);
await devNameInput.waitFor();
await page.waitForFunction(
  () => document.querySelector('.contact-settings-form input')?.value === '刘昌元',
  null,
  { timeout: 5000 },
);
assert((await devNameInput.inputValue()) === '刘昌元', '联系信息开发者应为刘昌元');
assert((await page.getByLabel(/联系邮箱/).inputValue()) === 'liuchangyuan@btl-auto.com', '联系邮箱不正确');
await shot('25-system-config-contact.png');
await page.getByRole('button', { name: '保存联系信息' }).click();
await page.getByText(/联系信息已保存/).waitFor({ timeout: 8000 });
await waitToastsGone();

await page.getByRole('tab', { name: '角色与口径说明' }).click();
await page.getByText('固定口径（只读）').waitFor();
await shotPage('26-system-config-roles.png');
console.log('[ok] 系统配置（部门/科室/联系信息/角色说明）');

// 12) 系统报表：筛选、图表、明细、Excel / PDF 一键导出
await page.getByRole('link', { name: '系统报表', exact: true }).click();
await page.waitForURL('**/reports');
await page.getByRole('heading', { name: '系统报表' }).waitFor();
await page.waitForTimeout(1000);
assert((await page.locator('.report-kpi').count()) === 5, '报表应展示 5 个汇总指标');
assert((await page.locator('.report-chart-panel .trend-hit').count()) > 0, '报表趋势图未渲染');
await shotPage('27-reports.png');

await page.getByRole('tab', { name: /按科室/ }).click();
await page.waitForTimeout(300);
assert((await page.locator('.report-table').innerText()).includes('软件一科'), '按科室明细缺少软件一科');
await shotPage('28-reports-by-section.png');
await page.getByRole('tab', { name: /按成员/ }).click();
await page.waitForTimeout(300);
assert((await page.locator('.report-table').innerText()).includes('陈思远'), '按成员明细缺少陈思远');
await page.getByRole('tab', { name: /按项目/ }).click();
await page.waitForTimeout(300);
const projectReportText = await page.locator('.report-table').innerText();
assert(projectReportText.includes('北辰汽车') && projectReportText.includes('BC-EPS'), '按项目明细缺少北辰汽车项目');
await page.getByRole('tab', { name: /按成员/ }).click();
await page.waitForTimeout(300);

// 筛选：部门 -> 科室 -> 人员（模糊选择）-> 角色
const reportFilters = page.locator('.report-filters');
await reportFilters.getByLabel('按部门筛选').selectOption({ label: '软件开发部' });
await page.waitForTimeout(800);
await reportFilters.getByLabel('按科室筛选').selectOption({ label: '软件开发部 · 软件一科' });
await page.waitForTimeout(800);
const filteredUsers = await page.locator('.report-table').innerText();
assert(filteredUsers.includes('陈思远') && !filteredUsers.includes('邓凯文'), '部门/科室筛选结果不正确');
const reportPicker = reportFilters.getByRole('combobox', { name: '按人员筛选' });
await reportPicker.click();
await reportPicker.fill('陈思远');
await page.getByRole('option', { name: /陈思远/ }).waitFor({ timeout: 6000 });
await page.getByRole('option', { name: /陈思远/ }).click();
await page.waitForTimeout(800);
const oneUserText = await page.locator('.report-table').innerText();
assert(oneUserText.includes('陈思远') && !oneUserText.includes('周明哲'), '按人员筛选结果不正确');
await page.getByRole('button', { name: '清空筛选' }).click();
await page.waitForTimeout(800);
await page.getByRole('tab', { name: /按周期/ }).click();
await page.waitForTimeout(400);

// 粒度：按月 / 按年 / 自由日期 / 按日
for (const [label, expectPeriod] of [['按月', '2026'], ['按年', '2026'], ['自由日期', '']]) {
  await page.locator('.report-filters').getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(950);
  assert((await page.locator('.report-chart-panel .trend-hit').count()) > 0, `报表粒度 ${label} 未渲染数据`);
  if (expectPeriod) {
    assert((await page.locator('.report-table').innerText()).includes(expectPeriod), `报表粒度 ${label} 未展示周期数据`);
  }
}
assert((await page.locator('.report-kpi-lead').innerText()).includes('自由日期'), '自由日期模式说明缺失');
await page.locator('.report-filters').getByRole('button', { name: '按日', exact: true }).click();
await page.waitForTimeout(950);
await page.getByRole('tab', { name: /按周期/ }).click();
await page.waitForTimeout(300);

async function exportReport(buttonName, extension) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }),
    page.getByRole('button', { name: buttonName }).click(),
  ]);
  const fileName = download.suggestedFilename();
  assert(fileName.endsWith(extension), `${buttonName} 文件扩展名不正确：${fileName}`);
  const filePath = await download.path();
  assert(filePath && fs.existsSync(filePath), `${buttonName} 未生成下载文件`);
  const buffer = fs.readFileSync(filePath);
  assert(buffer.length > 4000, `${buttonName} 文件内容过小：${buffer.length} 字节`);
  if (extension === '.xlsx') {
    assert(buffer[0] === 0x50 && buffer[1] === 0x4b, 'Excel 文件应为有效的 xlsx(zip) 格式');
  } else {
    assert(buffer.subarray(0, 4).toString() === '%PDF', 'PDF 文件头不正确');
  }
  console.log(`[ok] ${buttonName} -> ${fileName} (${buffer.length} bytes)`);
  await waitToastsGone();
  return { fileName, size: buffer.length };
}

await exportReport('导出 Excel', '.xlsx');
await exportReport('导出 PDF', '.pdf');
console.log('[ok] 系统报表筛选、图表与 Excel/PDF 导出');

// 13) 联系我们
await page.getByRole('link', { name: '联系我们', exact: true }).click();
await page.waitForURL('**/contact');
await page.getByRole('heading', { name: '联系我们' }).waitFor();
await page.locator('.contact-card-main').waitFor({ timeout: 8000 });
const contactText = await page.locator('.contact-card-main').innerText();
assert(contactText.includes('刘昌元'), '联系我们未展示开发者刘昌元');
assert((await page.locator('a.contact-email').getAttribute('href')) === 'mailto:liuchangyuan@btl-auto.com', '联系我们邮箱链接不正确');
await page.waitForTimeout(400);
await shotPage('29-contact.png');
console.log('[ok] 联系我们');

// 13.1) 使用说明：状态机图与流程图
await page.getByRole('link', { name: '使用说明', exact: true }).click();
await page.waitForURL('**/guide');
await page.getByRole('heading', { name: '使用说明', exact: true }).waitFor();
await page.locator('.guide-state-svg').waitFor({ timeout: 8000 });
const guideEdgeText = await page.locator('.guide-edge-table').innerText();
for (const state of ['待开始', '进行中', '已阻塞', '已完成']) {
  assert(guideEdgeText.includes(state), `使用说明状态机缺少状态：${state}`);
}
assert((await page.locator('.guide-page').innerText()).includes('核心工作流'), '使用说明缺少核心工作流');
assert((await page.locator('.guide-state-wrap svg text').count()) >= 4, '使用说明状态机 SVG 未渲染');
await page.waitForTimeout(400);
await shotPage('36-guide.png');

// 13.2) 负荷管理：全员对比、负荷看板、分组批量添加成员与删除
await page.getByRole('link', { name: '负荷管理', exact: true }).click();
await page.waitForURL('**/load');
await page.getByRole('heading', { name: '负荷管理', exact: true }).waitFor();
await page.locator('.load-kpis').waitFor({ timeout: 10000 });
assert((await page.locator('.load-compare-row').count()) === 16, '负荷对比视图应展示全员 16 人（含 E2E 新增成员）');
assert((await page.locator('.load-legend').innerText()).includes('超过 13h'), '负荷图例缺少阈值说明');
await page.waitForTimeout(500);
await shotPage('37-load-compare.png');

await page.locator('.load-view-toggle').getByRole('button', { name: '负荷看板' }).click();
await page.locator('.load-board-card').first().waitFor({ timeout: 8000 });
assert((await page.locator('.load-board-card').count()) === 16, '负荷看板应展示全员 16 人（含 E2E 新增成员）');
await page.waitForTimeout(450);
await shotPage('38-load-board.png');
await page.locator('.load-view-toggle').getByRole('button', { name: '负荷对比' }).click();
await page.waitForTimeout(450);

// 粒度切换
for (const label of ['按季', '按年', '任意时段', '按日']) {
  await page.locator('.load-filter-row').first().getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(900);
  assert((await page.locator('.load-matrix .load-sticky-col').count()) > 0, `负荷粒度 ${label} 未渲染矩阵`);
}

// 新建分组 -> 自动进入成员管理 -> 筛选并批量添加 -> 查看分组 -> 删除分组
await page.getByRole('button', { name: '新建分组' }).first().click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '新建分组' }).waitFor();
await dialog.getByLabel(/^分组名称/).fill('E2E 测试组');
await dialog.getByLabel(/^分组说明/).fill('端到端负荷分组验证');
await dialog.getByRole('button', { name: '创建分组' }).click();
await page.getByText('分组已创建').waitFor({ timeout: 8000 });
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '管理分组成员' }).waitFor({ timeout: 8000 });
await dialog.getByLabel('搜索待添加成员').fill('何博文');
await page.waitForTimeout(800);
const candidateRow = dialog.locator('.load-candidate').filter({ hasText: '何博文' }).first();
await candidateRow.waitFor({ timeout: 8000 });
await candidateRow.locator('input[type="checkbox"]').check();
await dialog.getByRole('button', { name: /批量添加到分组/ }).click();
await page.getByText('已批量添加 1 名成员到分组').waitFor({ timeout: 8000 });
await page.waitForTimeout(600);
await dialog.getByRole('button', { name: '关闭', exact: true }).click();
await dialog.waitFor({ state: 'hidden' });
await page.waitForTimeout(900);
assert((await page.locator('.load-group-bar').innerText()).includes('E2E 测试组'), '未选中新建的负荷分组');
assert((await page.locator('.load-compare-list').innerText()).includes('何博文'), '分组筛选后未展示组成员何博文');
await waitToastsGone();
await shotPage('39-load-group.png');
await page.getByRole('button', { name: '删除分组' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '删除分组' }).waitFor();
await dialog.getByRole('button', { name: '确认删除' }).click();
await page.getByText('分组已删除').waitFor({ timeout: 8000 });
await waitToastsGone();
console.log('[ok] 负荷管理（全员对比 / 负荷看板 / 分组批量成员 / 阈值图例）');

// 14) 三套皮肤切换
await page.getByRole('link', { name: '敏捷看板', exact: true }).click();
await page.waitForURL('**/board');
await page.getByRole('heading', { name: '林知远' }).waitFor({ timeout: 12000 });
await page.waitForTimeout(900);
const themeChecks = [
  ['海盐', 'ocean', '30-theme-ocean.png'],
  ['暖砂', 'sunset', '31-theme-sunset.png'],
];
for (const [label, id, file] of themeChecks) {
  await page.getByRole('button', { name: `切换皮肤：${label}` }).click();
  await page.waitForTimeout(450);
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === id, `皮肤 ${label} 未生效`);
  await shot(file);
}
await page.getByRole('button', { name: '切换皮肤：松墨' }).click();
await page.waitForTimeout(350);
assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'pine', '未切回默认皮肤松墨');
console.log('[ok] 三套皮肤切换（松墨/海盐/暖砂）');

// 15) 中英文界面切换
await page.getByRole('button', { name: '切换语言' }).click();
await page.waitForTimeout(600);
assert((await page.evaluate(() => document.documentElement.lang)) === 'en', '语言切换后 html lang 未更新');
const navText = await page.locator('.sidebar').innerText();
assert(navText.includes('Agile Board') && navText.includes('Task Management') && navText.includes('Load Management') && navText.includes('User Guide') && navText.includes('Member Management') && navText.includes('System Settings'), '英文主导航未生效');
assert((await page.locator('.page-title').innerText()) === 'Agile Board', '英文看板标题未更新');
await page.waitForTimeout(400);
await shotPage('32-english-board.png');
await page.getByRole('link', { name: 'System Reports', exact: true }).click();
await page.waitForURL('**/reports');
await page.getByRole('heading', { name: 'System Reports' }).waitFor();
await page.waitForTimeout(1000);
assert((await page.locator('.report-export-actions').innerText()).includes('Export Excel'), '英文报表导出按钮未翻译');
await shotPage('33-english-reports.png');
await page.getByRole('button', { name: 'Switch language' }).click();
await page.waitForTimeout(500);
assert((await page.evaluate(() => document.documentElement.lang)) === 'zh-CN', '切回中文后 html lang 未更新');
await page.getByRole('heading', { name: '系统报表' }).waitFor();
console.log('[ok] 中英文界面切换');

await browser.close();

if (errors.length > 0) {
  console.error('浏览器控制台错误：', errors);
  process.exit(1);
}
console.log(`SMOKE PASSED — 截图已输出到 ${outDir}`);
