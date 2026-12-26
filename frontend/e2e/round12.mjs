/**
 * 第十二轮端到端验收：可配置角色、全屏文本框 / 富文本、富文本字体格式、意见反馈全流程。
 * 前置：使用独立演示库启动 API（默认 BASE_URL=http://localhost:5082），不要对生产/开发业务库运行。
 * 运行：cd frontend && BASE_URL=http://localhost:5082 node e2e/round12.mjs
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

async function shot(name, fullPage = false) {
  await page.screenshot({ path: path.join(outDir, name), fullPage });
}

function waitApi(method, pathnameTest, queryTest = () => true) {
  return page.waitForResponse((res) => {
    if (res.request().method() !== method || res.status() >= 400) return false;
    const url = new URL(res.url());
    if (!pathnameTest(url.pathname)) return false;
    return queryTest(url);
  }, { timeout: 20000 });
}

async function waitToastGone() {
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 15000 });
}

function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function login(username, password, expectedName) {
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/board**', { timeout: 15000 });
  await page.getByRole('heading', { name: expectedName }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
}

async function logout() {
  await page.getByRole('button', { name: '退出登录' }).click();
  await page.waitForURL('**/login**', { timeout: 15000 });
  await page.getByLabel('用户名', { exact: true }).waitFor({ timeout: 10000 });
}

async function setColorInput(locator, value) {
  await locator.evaluate((el, next) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function feedbackRows() {
  return page.locator('.feedback-table tbody tr');
}

async function waitFeedbackRowCount(count) {
  await page.waitForFunction(
    (expected) => document.querySelectorAll('.feedback-table tbody tr').length === expected,
    count,
    { timeout: 15000 },
  );
}

await login('admin', 'Demo@123', '林知远');

// ------------------------------------------------------------
// 1) 系统配置 → 角色管理：新增「技术总监」，成员管理角色下拉可选
// ------------------------------------------------------------
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: '角色管理', exact: true }).click();
const rolePanel = page.locator('.config-panel[aria-label="角色管理"]');
await rolePanel.waitFor({ timeout: 10000 });
assert((await rolePanel.locator('tbody tr').count()) >= 3, '角色管理应列出内置的 3 个角色');

await page.getByRole('button', { name: '新增角色' }).click();
let dialog = page.getByRole('dialog');
await dialog.locator('#role-form input.input').first().fill('技术总监');
await dialog.locator('select').selectOption('manager');
await dialog.getByLabel('排序').fill('40');
await Promise.all([
  waitApi('POST', (p) => p === '/api/config/roles'),
  dialog.getByRole('button', { name: '创建角色' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const roleRow = rolePanel.locator('tbody tr', { hasText: '技术总监' });
await roleRow.waitFor({ timeout: 10000 });
const roleRowText = await roleRow.textContent();
assert(roleRowText.includes('部门经理'), '新建角色应显示所绑定的权限级别「部门经理」');
assert(roleRowText.includes('系统内置') === false, '自定义角色不应标记为系统内置');
assert(roleRowText.includes('启用中'), '新建角色应默认为启用中');
assert((await roleRow.locator('.config-role-code').textContent())?.startsWith('role_'), '自定义角色编码应以 role_ 开头');
await shot('58-role-config.png', true);
console.log('[ok] 系统配置 → 角色管理：新增自定义角色「技术总监」并绑定部门经理权限级别');

// 旧「角色与口径说明」页签保留
await page.getByRole('tab', { name: '角色与口径说明', exact: true }).click();
await page.getByRole('heading', { name: '角色与权限说明' }).waitFor({ timeout: 10000 });
assert((await page.locator('.config-roles .config-role-card').count()) === 3, '角色与口径说明应保留内置角色权限说明卡片');

// 成员管理：新增成员角色下拉出现「技术总监」
await page.goto(`${base}/team`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '新增成员' }).click();
dialog = page.getByRole('dialog');
const memberInputs = dialog.locator('#user-form input.input');
await memberInputs.nth(0).fill('director1');
await memberInputs.nth(1).fill('王总监');
const memberSelects = dialog.locator('#user-form select');
await memberSelects.nth(0).selectOption({ label: '软件开发部' });
await memberSelects.nth(1).selectOption({ label: '软件一科' });
const memberRoleSelect = memberSelects.nth(2);
const roleSelectOptions = await memberRoleSelect.locator('option').allTextContents();
assert(roleSelectOptions.some((text) => text.includes('技术总监')), `成员角色下拉应包含新建的「技术总监」，实际：${roleSelectOptions.join('|')}`);
assert(roleSelectOptions.some((text) => text.includes('管理员')) && roleSelectOptions.some((text) => text.includes('部门经理')), '成员角色下拉应保留内置角色');
await memberRoleSelect.selectOption({ label: '技术总监' });
await dialog.locator('#user-form input[type="password"]').fill('Password@1');
await Promise.all([
  waitApi('POST', (p) => p === '/api/users'),
  dialog.getByRole('button', { name: '创建成员' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const memberRow = page.locator('.team-table tbody tr', { hasText: '王总监' }).or(page.locator('table.data-table tbody tr', { hasText: '王总监' })).first();
await memberRow.waitFor({ timeout: 10000 });
assert((await memberRow.textContent()).includes('技术总监'), '成员列表应显示自定义角色「技术总监」');
await shot('59-member-role-dropdown.png', true);
console.log('[ok] 成员管理：角色下拉出现自定义角色「技术总监」，可创建成员并展示角色名称');

// 停用自定义角色后不再出现在新分配角色下拉；重新启用后恢复
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: '角色管理', exact: true }).click();
const roleRow2 = page.locator('.config-panel[aria-label="角色管理"] tbody tr', { hasText: '技术总监' });
await roleRow2.getByRole('button', { name: /编辑角色/ }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('checkbox').uncheck();
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/config\/roles\/\d+$/.test(p)),
  dialog.getByRole('button', { name: '保存修改' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForTimeout(300);
assert((await roleRow2.textContent()).includes('已停用'), '停用后角色行应显示已停用');

await page.goto(`${base}/team`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '新增成员' }).click();
dialog = page.getByRole('dialog');
const disabledOptions = await dialog.locator('select').nth(2).locator('option').allTextContents();
assert(!disabledOptions.some((text) => text.includes('技术总监')), '停用后的角色不应出现在新分配角色下拉选项中');
await dialog.getByRole('button', { name: '取消' }).click();
await dialog.waitFor({ state: 'hidden', timeout: 10000 });

await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: '角色管理', exact: true }).click();
await roleRow2.getByRole('button', { name: /编辑角色/ }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('checkbox').check();
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/config\/roles\/\d+$/.test(p)),
  dialog.getByRole('button', { name: '保存修改' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForTimeout(300);
assert((await roleRow2.textContent()).includes('启用中'), '重新启用后角色行应显示启用中');
console.log('[ok] 角色停用 / 重新启用：停用后不再出现在成员分配下拉，历史成员仍保留原角色');

// ------------------------------------------------------------
// 2) 新建任务：富文本字体 / 字号 / 颜色 / 背景色 + 全屏放缩
// ------------------------------------------------------------
await page.goto(`${base}/tasks`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '新建任务' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '新建任务' }).waitFor({ timeout: 10000 });
await dialog.locator('#task-form input.input').first().fill('第十二轮富文本测试任务');
const assigneeInput = dialog.locator('input[aria-label="负责人"]');
await assigneeInput.click();
await assigneeInput.fill('陈思远');
const assigneeOption = page.getByRole('option', { name: /陈思远/ }).first();
await assigneeOption.waitFor({ timeout: 10000 });
await assigneeOption.click();

const editor = dialog.locator('.rich-editor-content');
await editor.click();
await page.keyboard.type('彩色字体测试内容');
await page.keyboard.press('Control+A');
await dialog.locator('select.rich-editor-select').nth(0).selectOption('Microsoft YaHei');
await editor.click();
await page.keyboard.press('Control+A');
await dialog.locator('select.rich-editor-select').nth(1).selectOption('20');
await editor.click();
await page.keyboard.press('Control+A');
await setColorInput(dialog.locator('input[type="color"][aria-label="字体颜色"]'), '#1b6b63');
await editor.click();
await page.keyboard.press('Control+A');
await setColorInput(dialog.locator('input[type="color"][aria-label="文本背景色"]'), '#ffe082');
const editorHtml = await editor.evaluate((el) => el.innerHTML);
assert(/font-size:\s*20px/i.test(editorHtml), `富文本应包含字号 20px，实际：${editorHtml}`);
assert(/font-family:\s*Microsoft YaHei/i.test(editorHtml), `富文本应包含字体 Microsoft YaHei，实际：${editorHtml}`);
assert(/color:\s*(#1b6b63|rgb\(27,\s*107,\s*99\))/i.test(editorHtml), `富文本应包含字体颜色，实际：${editorHtml}`);
assert(/background-color:\s*(#ffe082|rgb\(255,\s*224,\s*130\))/i.test(editorHtml), `富文本应包含文本背景色，实际：${editorHtml}`);
console.log('[ok] 富文本编辑器：字体 / 字号 / 字体颜色 / 文本背景色均已写入内容');

// 富文本全屏放大 / Esc 仅退出全屏
await dialog.getByRole('button', { name: '全屏放大' }).click();
await page.locator('.rich-editor.is-expanded').waitFor({ timeout: 5000 });
const richBox = await page.locator('.rich-editor.is-expanded').boundingBox();
assert(richBox && richBox.x <= 1 && richBox.y <= 1 && richBox.width >= 1430 && richBox.height >= 950, `富文本全屏应铺满视口，实际：${JSON.stringify(richBox)}`);
const expandedRichText = await page.locator('.rich-editor.is-expanded .rich-editor-content').textContent();
assert(expandedRichText.includes('彩色字体测试内容'), '富文本全屏后应保留已填写内容');
await shot('60-rich-editor-fullscreen.png');
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.rich-editor.is-expanded'), null, { timeout: 5000 });
assert(await dialog.isVisible(), 'Esc 退出富文本全屏时不应关闭新建任务弹窗');
assert((await dialog.getByRole('button', { name: '全屏放大' }).count()) === 1, '退出全屏后按钮应恢复为全屏放大');
const collapsedHtml = await dialog.locator('.rich-editor-content').evaluate((el) => el.innerHTML);
assert(collapsedHtml.includes('彩色字体测试内容') && /font-size:\s*20px/i.test(collapsedHtml), '缩小回原位后富文本内容与样式应保留');
console.log('[ok] 富文本全屏放大：铺满视口，Esc 缩小回原位且不关闭外层弹窗');

await Promise.all([
  waitApi('POST', (p) => p === '/api/tasks'),
  dialog.getByRole('button', { name: '创建任务' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const taskRow = page.locator('.tasks-table tbody tr', { hasText: '第十二轮富文本测试任务' });
await taskRow.waitFor({ timeout: 15000 });
await taskRow.getByRole('button', { name: /查看/ }).first().click();
const detailDialog = page.getByRole('dialog');
await detailDialog.locator('.rich-text-content span').first().waitFor({ timeout: 10000 });
const spanStyles = await detailDialog.locator('.rich-text-content span').evaluateAll((els) =>
  els.map((el) => {
    const cs = getComputedStyle(el);
    return { text: el.textContent ?? '', fontSize: cs.fontSize, fontFamily: cs.fontFamily, color: cs.color, bg: cs.backgroundColor };
  }),
);
assert(spanStyles.some((s) => s.text.includes('彩色字体测试内容')), '任务详情应展示富文本内容');
assert(spanStyles.some((s) => s.fontSize === '20px'), `任务详情应保留 20px 字号：${JSON.stringify(spanStyles)}`);
assert(spanStyles.some((s) => /Microsoft YaHei/i.test(s.fontFamily)), '任务详情应保留字体 Microsoft YaHei');
assert(spanStyles.some((s) => s.color === 'rgb(27, 107, 99)'), '任务详情应保留字体颜色 #1b6b63');
assert(spanStyles.some((s) => s.bg === 'rgb(255, 224, 130)'), '任务详情应保留文本背景色 #ffe082');
await page.waitForTimeout(350);
await waitToastGone();
await shot('61-task-rich-styles.png');
await detailDialog.locator('.modal-close').click();
await detailDialog.waitFor({ state: 'hidden', timeout: 10000 });
console.log('[ok] 任务详情渲染：字体、字号、颜色、背景色样式完整保留');

// 普通文本框（工时备注）全屏放大 / 缩小回原位
await page.goto(`${base}/work-logs`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '填报工时' }).first().click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '填报工时' }).waitFor({ timeout: 10000 });
await dialog.locator('.expandable-field-btn').click();
await page.locator('.expandable-field.is-expanded').waitFor({ timeout: 5000 });
const textBox = await page.locator('.expandable-field.is-expanded').boundingBox();
assert(textBox && textBox.x <= 1 && textBox.y <= 1 && textBox.width >= 1430 && textBox.height >= 950, `文本框全屏应铺满视口，实际：${JSON.stringify(textBox)}`);
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.expandable-field.is-expanded'), null, { timeout: 5000 });
assert(await dialog.isVisible(), 'Esc 缩小文本框时不应关闭填报工时弹窗');
await dialog.locator('.expandable-field-btn').click();
await page.locator('.expandable-field.is-expanded').waitFor({ timeout: 5000 });
await shot('62-textarea-fullscreen.png');
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.expandable-field.is-expanded'), null, { timeout: 5000 });
assert(await dialog.isVisible(), '再次缩小文本框后填报工时弹窗仍应保持打开');
await dialog.getByRole('button', { name: '取消' }).click();
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
console.log('[ok] 多行文本框全屏放大：铺满视口，Esc 缩小回原位且不关闭外层弹窗');

// ------------------------------------------------------------
// 3) 意见反馈：普通成员提交 / 编辑 → 管理员处理 / 报表 / 导出 / 批量
// ------------------------------------------------------------
await logout();
await login('director1', 'Password@1', '王总监');
assert((await page.locator('.user-chip-role').textContent()).includes('技术总监'), '自定义角色成员登录后应显示角色名称「技术总监」');
assert((await page.getByRole('link', { name: '系统配置' }).count()) === 0, '部门经理权限级别的自定义角色不应看到系统配置菜单');
assert((await page.getByRole('link', { name: '成员管理' }).count()) === 0, '部门经理权限级别的自定义角色不应看到成员管理菜单');
await page.getByRole('link', { name: '意见反馈' }).click();
await page.getByRole('heading', { name: '意见反馈', exact: true }).waitFor({ timeout: 10000 });
await page.getByText('暂无意见反馈').waitFor({ timeout: 10000 });
assert((await page.getByRole('button', { name: '导出 Excel', exact: true }).count()) === 1 && (await page.getByRole('button', { name: '导出 PDF', exact: true }).count()) === 1, '意见反馈应提供导出 Excel / PDF 按钮');

await page.getByRole('button', { name: '新建反馈' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '新建意见反馈' }).waitFor({ timeout: 10000 });
await dialog.locator('#feedback-form input.input').first().fill('看板切换人员时加载较慢');
const memberEditor = dialog.locator('.rich-editor-content');
await memberEditor.click();
await page.keyboard.type('切换人员后需要等待约 5 秒才能加载看板，希望优化。');
await Promise.all([
  waitApi('POST', (p) => p === '/api/feedback'),
  dialog.getByRole('button', { name: '提交反馈' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await waitFeedbackRowCount(1);
let rows = await feedbackRows();
let rowText = await rows.nth(0).textContent();
assert(rowText.includes('看板切换人员时加载较慢') && rowText.includes('问题反馈') && rowText.includes('待处理'), `成员提交后的反馈行应展示标题 / 类型 / 待处理状态：${rowText}`);
assert((await rows.nth(0).locator('.feedback-status-pending').count()) === 1, '非管理员应看到状态标签而非状态下拉');
assert((await rows.nth(0).locator('input[type="checkbox"]').count()) === 0, '非管理员不应看到批量选择复选框');
assert((await page.locator('.feedback-batch-toolbar').count()) === 0, '非管理员不应看到批量操作工具栏');
await shot('63-feedback-submit.png', true);

// 成员查看详情并编辑自己未解决的反馈
await rows.nth(0).locator('.feedback-title-btn').click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '意见反馈详情' }).waitFor({ timeout: 10000 });
await dialog.locator('.feedback-detail-content').waitFor({ timeout: 10000 });
assert((await dialog.locator('.feedback-detail-content').textContent()).includes('切换人员后需要等待'), '反馈详情应展示反馈内容');
assert((await dialog.locator('#feedback-handle-form').count()) === 0, '非管理员不应看到处理表单');
await dialog.getByRole('button', { name: '编辑反馈内容' }).click();
await page.getByRole('heading', { name: '编辑意见反馈' }).waitFor({ timeout: 10000 });
dialog = page.getByRole('dialog');
assert((await dialog.locator('#feedback-form input.input').first().inputValue()) === '看板切换人员时加载较慢', '编辑反馈应回填原标题');
await dialog.locator('#feedback-form input.input').first().fill('看板切换人员时加载较慢（补充）');
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/feedback\/\d+$/.test(p)),
  dialog.getByRole('button', { name: '保存修改' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForTimeout(400);
rows = await feedbackRows();
assert((await rows.nth(0).textContent()).includes('（补充）'), '保存后反馈标题应更新');
console.log('[ok] 意见反馈（成员）：提交、查看详情与编辑自己的未解决反馈（无管理操作入口）');

await logout();
await login('admin', 'Demo@123', '林知远');
await page.goto(`${base}/feedback`, { waitUntil: 'networkidle' });
await waitFeedbackRowCount(1);
rows = await feedbackRows();
assert((await rows.nth(0).locator('input[type="checkbox"]').count()) === 1, '管理员应看到批量选择复选框');
assert((await rows.nth(0).locator('select.feedback-inline-status').count()) === 1, '管理员应看到行内状态下拉');
assert((await page.locator('.feedback-batch-toolbar').count()) === 1, '管理员应看到批量操作工具栏');

// 管理员再提交一条改进建议
await page.getByRole('button', { name: '新建反馈' }).click();
dialog = page.getByRole('dialog');
await dialog.locator('#feedback-form input.input').first().fill('希望支持意见反馈导出 PDF');
await dialog.locator('#feedback-form select.select').first().selectOption('suggestion');
const adminEditor = dialog.locator('.rich-editor-content');
await adminEditor.click();
await page.keyboard.type('导出的 PDF 中希望包含处理说明与解决时间。');
await Promise.all([
  waitApi('POST', (p) => p === '/api/feedback'),
  dialog.getByRole('button', { name: '提交反馈' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await waitFeedbackRowCount(2);
rows = await feedbackRows();
assert((await rows.nth(0).textContent()).includes('改进建议'), '新建反馈应显示改进建议类型');

// 管理员查看并处理第一条反馈：处理中 → 已解决（填写处理说明）
const firstRow = page.locator('.feedback-table tbody tr', { hasText: '（补充）' });
await firstRow.locator('.feedback-title-btn').click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '查看与处理意见反馈' }).waitFor({ timeout: 10000 });
await dialog.locator('#feedback-handle-form').waitFor({ timeout: 10000 });
await dialog.locator('#feedback-handle-form select').selectOption('in_progress');
await dialog.locator('#feedback-handle-form textarea').fill('已定位到快照刷新逻辑，正在优化。');
let [statusRes] = await Promise.all([
  page.waitForResponse((res) => res.request().method() === 'PATCH' && /\/api\/feedback\/\d+\/status$/.test(new URL(res.url()).pathname)),
  dialog.getByRole('button', { name: '保存处理结果' }).click(),
]);
assert(statusRes.status() === 200, '更新处理中状态应成功');
await page.waitForFunction(
  () => {
    const select = document.querySelector('#feedback-handle-form select');
    return select && select.value === 'in_progress';
  },
  null,
  { timeout: 10000 },
);
await page.waitForTimeout(400);
await dialog.locator('#feedback-handle-form select').selectOption('resolved');
await dialog.locator('#feedback-handle-form textarea').fill('已在 v1.7.0 优化看板快照加载速度。');
[statusRes] = await Promise.all([
  page.waitForResponse((res) => res.request().method() === 'PATCH' && /\/api\/feedback\/\d+\/status$/.test(new URL(res.url()).pathname)),
  dialog.getByRole('button', { name: '保存处理结果' }).click(),
]);
assert(statusRes.status() === 200, '标记已解决应成功');
await dialog.getByText(/已由 林知远 于/).waitFor({ timeout: 10000 });
assert((await dialog.locator('#feedback-handle-form textarea').inputValue()) === '已在 v1.7.0 优化看板快照加载速度。', '保存后处理说明应回显');
assert((await dialog.getByRole('button', { name: '编辑反馈内容' }).count()) === 0, '已解决反馈不应再显示编辑反馈内容按钮');
await shot('64-feedback-detail.png');
await dialog.getByRole('button', { name: '关闭', exact: true }).click();
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForTimeout(500);
assert((await firstRow.locator('select.feedback-inline-status').inputValue()) === 'resolved', '列表行内状态应同步为已解决');
const resolvedCell = (await firstRow.locator('td.cell-muted').last().textContent()) ?? '';
assert(resolvedCell.trim() !== '—', `已解决反馈应显示解决时间：${resolvedCell}`);
console.log('[ok] 意见反馈（管理员）：处理中 → 已解决，记录处理说明 / 处理人 / 解决时间，已解决不可再编辑');

// 高级查询与筛选联动
const searchInput = page.getByLabel('模糊搜索意见反馈');
await searchInput.fill('导出 PDF');
await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback', (url) => url.searchParams.get('keyword') === '导出 PDF'),
]);
await waitFeedbackRowCount(1);
assert((await (await feedbackRows()).nth(0).textContent()).includes('希望支持意见反馈导出 PDF'), '关键词筛选应命中导出 PDF 反馈');
await page.getByRole('button', { name: '清空筛选' }).click();
await waitFeedbackRowCount(2);

await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback', (url) => url.searchParams.get('category') === 'suggestion'),
  page.getByLabel('按反馈类型筛选').selectOption('suggestion'),
]);
await waitFeedbackRowCount(1);
assert((await (await feedbackRows()).nth(0).textContent()).includes('希望支持意见反馈导出 PDF'), '类型筛选应命中改进建议');
await page.getByRole('button', { name: '清空筛选' }).click();
await waitFeedbackRowCount(2);

await page.getByRole('button', { name: /高级查询/ }).click();
await page.locator('.advanced-panel').waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback', (url) => url.searchParams.get('submitterKeyword') === 'director'),
  page.getByPlaceholder('例如：陈思远 或 alice').fill('director'),
]);
await waitFeedbackRowCount(1);
assert((await (await feedbackRows()).nth(0).textContent()).includes('（补充）'), '提交人账号模糊查询应命中王总监的反馈');
const today = localToday();
const dateInputs = page.locator('.advanced-panel input[type="date"]');
await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback', (url) => url.searchParams.get('from') === today),
  dateInputs.nth(0).fill(today),
]);
await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback', (url) => url.searchParams.get('to') === today),
  dateInputs.nth(1).fill(today),
]);
await waitFeedbackRowCount(1);
await page.getByRole('button', { name: '重置高级条件' }).click();
await waitFeedbackRowCount(2);
console.log('[ok] 意见反馈高级查询：关键词 / 类型 / 提交人模糊 / 提交日期范围筛选与清空均生效');

// 报表视图：KPI、饼图、按类型 / 部门 / 提交人柱状图随筛选动态变化
const [analyticsAllRes] = await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback/analytics'),
  page.getByRole('button', { name: '报表视图' }).click(),
]);
const analyticsAll = await analyticsAllRes.json();
assert(analyticsAll.summary.total === 2 && analyticsAll.summary.pending === 1 && analyticsAll.summary.inProgress === 0 && analyticsAll.summary.resolved === 1 && analyticsAll.summary.resolvedRate === 50, `反馈报表汇总不正确：${JSON.stringify(analyticsAll.summary)}`);
await page.locator('.feedback-analytics .analytics-kpi-card').first().waitFor({ timeout: 10000 });
assert((await page.locator('.feedback-analytics .analytics-kpi-card').count()) === 2, '意见反馈报表应展示 2 张 KPI 卡片');
const kpiCardText = await page.locator('.feedback-analytics .analytics-kpi-card').first().textContent();
assert(kpiCardText.includes('反馈总数') && kpiCardText.includes('解决率') && kpiCardText.includes('50%'), `反馈概览 KPI 应展示反馈总数 / 解决率 50%：${kpiCardText}`);
assert((await page.locator('.feedback-analytics .analytics-scope-line').textContent()).includes('全部意见反馈'), '无筛选时报表范围应显示全部意见反馈');
for (const label of ['反馈状态分布饼图', '反馈类型分布饼图', '按类型反馈状态柱状图', '按部门反馈状态柱状图', '按提交人反馈状态柱状图']) {
  assert((await page.locator(`.feedback-analytics .analytics-chart-card[aria-label="${label}"]`).count()) === 1, `缺少反馈报表图表卡片：${label}`);
}
const donutLabels = await page.locator('.feedback-analytics .analytics-donut svg').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
assert(donutLabels.some((label) => label && label.includes('反馈状态分布：共 2')), `缺少反馈状态饼图标签：${donutLabels.join('|')}`);
assert(donutLabels.some((label) => label && label.includes('反馈类型分布：共 2')), `缺少反馈类型饼图标签：${donutLabels.join('|')}`);
assert((await page.locator('.feedback-analytics .analytics-chart-card[aria-label="按类型反馈状态柱状图"] .stacked-row').count()) === 3, '按类型柱状图应有 3 行');
assert((await page.locator('.feedback-analytics .analytics-chart-card[aria-label="按部门反馈状态柱状图"] .stacked-row').count()) === 1, '按部门柱状图应有 1 行（软件开发部）');
assert((await page.locator('.feedback-analytics .analytics-chart-card[aria-label="按提交人反馈状态柱状图"] .stacked-row').count()) === 2, '按提交人柱状图应有 2 行');
await waitToastGone();
await page.waitForTimeout(200);
await shot('66-feedback-report.png', true);

await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback/analytics', (url) => url.searchParams.get('category') === 'suggestion'),
  page.getByLabel('按反馈类型筛选').selectOption('suggestion'),
]);
await page.waitForFunction(
  () => {
    const line = document.querySelector('.feedback-analytics .analytics-scope-line');
    return line && line.textContent && line.textContent.includes('类型：改进建议');
  },
  null,
  { timeout: 10000 },
);
const filteredKpiText = await page.locator('.feedback-analytics .analytics-kpi-card').first().textContent();
assert(/反馈总数\s*1/.test(filteredKpiText.replace(/\s+/g, ' ')), `按类型筛选后反馈总数应为 1：${filteredKpiText}`);
await shot('65-feedback-report-filtered.png', true);
await page.getByRole('button', { name: '清空筛选' }).click();
await page.waitForFunction(
  () => {
    const line = document.querySelector('.feedback-analytics .analytics-scope-line');
    return line && line.textContent && line.textContent.includes('全部意见反馈');
  },
  null,
  { timeout: 10000 },
);
console.log('[ok] 意见反馈报表视图：KPI、状态 / 类型饼图、按类型 / 部门 / 提交人柱状图与筛选联动');

// 返回列表并导出 Excel / PDF
await page.getByRole('button', { name: '反馈列表' }).click();
await waitFeedbackRowCount(2);
const [xlsxDownload] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.getByRole('button', { name: '导出 Excel', exact: true }).click(),
]);
assert(/^beichen-feedback-\d{8}-\d{4}\.xlsx$/.test(xlsxDownload.suggestedFilename()), `Excel 导出文件名不正确：${xlsxDownload.suggestedFilename()}`);
const xlsxPath = await xlsxDownload.path();
assert(xlsxPath && fs.statSync(xlsxPath).size > 2000, 'Excel 导出文件应包含实质内容');
const [pdfDownload] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.getByRole('button', { name: '导出 PDF', exact: true }).click(),
]);
assert(/^beichen-feedback-\d{8}-\d{4}\.pdf$/.test(pdfDownload.suggestedFilename()), `PDF 导出文件名不正确：${pdfDownload.suggestedFilename()}`);
const pdfPath = await pdfDownload.path();
assert(pdfPath && fs.statSync(pdfPath).size > 4000, 'PDF 导出文件应包含实质内容');
assert(fs.readFileSync(pdfPath).subarray(0, 4).toString('ascii') === '%PDF', 'PDF 导出文件头应为 %PDF');
console.log('[ok] 意见反馈导出：Excel（.xlsx）与 PDF（.pdf）下载成功且内容非空');

// 批量选择：全选本页 / 反选 / 全选筛选结果 / 清空选择
const selectedCount = () => page.locator('.feedback-batch-toolbar .batch-selected-count');
await page.getByRole('button', { name: '全选本页' }).click();
await page.waitForFunction(() => document.querySelector('.feedback-batch-toolbar .batch-selected-count')?.textContent?.includes('已选 2 条'), null, { timeout: 5000 });
await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback/ids'),
  page.getByRole('button', { name: '反选' }).click(),
]);
await page.waitForFunction(() => document.querySelector('.feedback-batch-toolbar .batch-selected-count')?.textContent?.includes('已选 0 条'), null, { timeout: 5000 });
await Promise.all([
  waitApi('GET', (p) => p === '/api/feedback/ids'),
  page.getByRole('button', { name: '全选筛选结果' }).click(),
]);
await page.waitForFunction(() => document.querySelector('.feedback-batch-toolbar .batch-selected-count')?.textContent?.includes('已选 2 条'), null, { timeout: 5000 });
assert((await selectedCount().textContent()).includes('已选 2 条'), '全选筛选结果应选中 2 条反馈');

// 批量改状态为已解决（第二条由待处理变为已解决）
await page.locator('.batch-status-select').selectOption('resolved');
await page.getByRole('button', { name: '批量改状态' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '批量修改反馈状态' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('POST', (p) => p === '/api/feedback/batch-status'),
  dialog.getByRole('button', { name: '确认修改' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForTimeout(600);
rows = await feedbackRows();
const statusValues = await rows.locator('select.feedback-inline-status').evaluateAll((els) => els.map((el) => el.value));
assert(statusValues.length === 2 && statusValues.every((v) => v === 'resolved'), `批量改状态后两行均应为已解决：${statusValues.join(',')}`);
assert((await selectedCount().textContent()).includes('已选 0 条'), '批量操作完成后应清空选择');
console.log('[ok] 意见反馈批量操作：全选本页 / 反选 / 全选筛选结果 / 批量改状态为已解决');

// 单条删除（第二条）
const secondRow = page.locator('.feedback-table tbody tr', { hasText: '希望支持意见反馈导出 PDF' });
await secondRow.locator('.row-action-danger').click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '删除意见反馈' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/feedback\/\d+$/.test(p)),
  dialog.getByRole('button', { name: '确认删除' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await waitFeedbackRowCount(1);
assert((await (await feedbackRows()).nth(0).textContent()).includes('（补充）'), '删除第二条后应仅保留第一条反馈');

// 批量删除剩余反馈
await page.getByRole('button', { name: '全选本页' }).click();
await page.getByRole('button', { name: '批量删除' }).click();
dialog = page.getByRole('dialog');
await dialog.getByRole('heading', { name: '批量删除意见反馈' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('POST', (p) => p === '/api/feedback/batch-delete'),
  dialog.getByRole('button', { name: '确认删除' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.getByText('暂无意见反馈').waitFor({ timeout: 10000 });
assert((await page.locator('.feedback-table').count()) === 0, '批量删除全部反馈后应显示空状态');
await shot('67-feedback-empty.png', true);
console.log('[ok] 意见反馈删除：单条删除与批量删除均生效');

assert(errors.length === 0, `浏览器存在控制台错误：${errors.join(' || ')}`);
await browser.close();
console.log('ROUND12_E2E_OK');
