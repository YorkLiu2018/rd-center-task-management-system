/**
 * 第十三轮端到端验收：经验教训（全员上传 / 下载、可配置分类与标签、富文本描述与评论、高级查询、报表视图）。
 * 前置：使用独立演示库启动 API（默认 BASE_URL=http://localhost:5082），不要对生产/开发业务库运行。
 * 运行：cd frontend && BASE_URL=http://localhost:5082 node e2e/round13.mjs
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
    return queryTest(url.searchParams);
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

function lessonRows() {
  return page.locator('.lessons-table tbody tr');
}

async function waitLessonRowCount(count) {
  await page.waitForFunction(
    (expected) => document.querySelectorAll('.lessons-table tbody tr').length === expected,
    count,
    { timeout: 15000 },
  );
}

function waitLessonsList(predicate = () => true) {
  return waitApi('GET', (p) => p === '/api/lessons', predicate);
}

function waitLessonsAnalytics(predicate = () => true) {
  return waitApi('GET', (p) => p === '/api/lessons/analytics', predicate);
}

function isEmptyLessonQuery(q) {
  for (const key of [
    'keyword',
    'type',
    'domainId',
    'subcategoryId',
    'tag',
    'uploaderId',
    'reviewerId',
    'departmentId',
    'sectionId',
    'uploaderKeyword',
    'reviewerKeyword',
    'tagKeyword',
    'departmentKeyword',
    'from',
    'to',
    'mineOnly',
  ]) {
    if (q.get(key)) return false;
  }
  return true;
}

async function pickUser(input, keyword, optionText) {
  await input.click();
  await input.fill(keyword);
  const option = page.locator('.user-picker-dropdown .user-picker-option', { hasText: optionText }).first();
  await option.waitFor({ state: 'visible', timeout: 10000 });
  await option.click();
  await page.waitForTimeout(150);
}

async function openUploadDialog() {
  await page.getByRole('button', { name: '上传材料', exact: true }).click();
  const dialog = page.locator('.modal.modal-xl');
  await dialog.getByRole('heading', { name: '上传经验教训材料' }).waitFor({ timeout: 10000 });
  return dialog;
}

async function submitLessonCreate(dialog, withAttachment) {
  const lessonResp = waitApi('POST', (p) => p === '/api/lessons');
  const attachResp = withAttachment ? waitApi('POST', (p) => p === '/api/attachments') : null;
  const attachGet = null;
  await dialog.getByRole('button', { name: '发布材料', exact: true }).click();
  await lessonResp;
  if (attachResp) await attachResp;
  await dialog.waitFor({ state: 'hidden', timeout: 15000 });
  return { lessonResp, attachResp, attachGet };
}

async function kpiMap() {
  const items = await page.locator('.lessons-analytics .analytics-kpi').evaluateAll((els) =>
    els.map((el) => ({
      label: el.querySelector('span')?.textContent?.trim() ?? '',
      value: el.querySelector('strong')?.textContent?.trim() ?? '',
    })),
  );
  return Object.fromEntries(items.map((item) => [item.label, item.value]));
}

async function waitReportTotal(expected, typeName) {
  await page.waitForFunction(
    ({ total, label }) => {
      const scope = document.querySelector('.lessons-analytics .analytics-scope-line')?.textContent ?? '';
      if (label && !scope.includes(`内容分类：${label}`)) return false;
      if (!label && !scope.includes('全部经验教训')) return false;
      const items = Array.from(document.querySelectorAll('.lessons-analytics .analytics-kpi'));
      const target = items.find((el) => el.querySelector('span')?.textContent?.trim() === '材料总数');
      return target?.querySelector('strong')?.textContent?.trim() === String(total);
    },
    { total: expected, label: typeName ?? '' },
    { timeout: 15000 },
  );
}

await login('admin', 'Demo@123', '林知远');

// 工作台导航：「经验教训」位于「系统报表」下方
const mainNav = page.locator('.sidebar nav[aria-label="工作台"] .nav-item');
const navNames = (await mainNav.allTextContents()).map((text) => text.trim());
const reportsIndex = navNames.indexOf('系统报表');
const lessonsIndex = navNames.indexOf('经验教训');
assert(reportsIndex >= 0 && lessonsIndex === reportsIndex + 1, `「经验教训」应位于「系统报表」下方，实际导航：${navNames.join(' | ')}`);
console.log('[ok] 工作台导航：「经验教训」位于「系统报表」下方');

// ------------------------------------------------------------
// 1) 系统配置 → 经验教训配置：默认分类 / 领域 / 二级分类 / 标签，以及新增、编辑、删除
// ------------------------------------------------------------
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: '经验教训配置', exact: true }).click();
const panel = page.locator('.lessons-config-panel');
await panel.waitFor({ timeout: 10000 });
await panel.locator('tbody tr', { hasText: 'MCU复杂驱动' }).waitFor({ timeout: 10000 });
const defaultDomains = (await panel.locator('tbody tr .config-name').allTextContents()).map((text) => text.trim());
assert(
  ['MCU复杂驱动', 'AUTOSAR开发', '项目管理', '质量管理'].every((name) => defaultDomains.includes(name)),
  `默认一级模块领域应包含 MCU复杂驱动 / AUTOSAR开发 / 项目管理 / 质量管理，实际：${defaultDomains.join(', ')}`,
);

await page.getByRole('tab', { name: '二级分类', exact: true }).click();
const mcuSubTexts = (await panel.locator('tbody tr', { hasText: 'MCU复杂驱动' }).allTextContents()).join(' ');
assert(
  ['传感器', '执行器', '电源', 'Bootloader'].every((name) => mcuSubTexts.includes(name)),
  `MCU复杂驱动下应包含 传感器 / 执行器 / 电源 / Bootloader 等二级分类，实际：${mcuSubTexts}`,
);

// 新增内容分类「最佳实践」
await page.getByRole('tab', { name: '内容分类', exact: true }).click();
await panel.locator('tbody tr', { hasText: '知识分享' }).waitFor({ timeout: 10000 });
const builtinTypeRow = panel.locator('tbody tr', { hasText: '知识分享' });
assert(
  (await builtinTypeRow.getByRole('button', { name: /删除内容分类/ }).count()) === 0,
  '内置内容分类行不应显示删除按钮',
);
await panel.getByRole('button', { name: '新增内容分类' }).click();
let dialog = page.getByRole('dialog');
await dialog.locator('#lesson-config-form input.input').first().fill('最佳实践');
await dialog.locator('#lesson-config-form input[type="number"]').fill('30');
await Promise.all([
  waitApi('POST', (p) => p === '/api/config/lesson-types'),
  dialog.getByRole('button', { name: '创建内容分类' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const customTypeRow = panel.locator('tbody tr', { hasText: '最佳实践' });
await customTypeRow.waitFor({ timeout: 10000 });
assert(
  (await customTypeRow.locator('.config-role-code').textContent())?.startsWith('lt_'),
  '自定义内容分类编码应以 lt_ 开头',
);
assert((await customTypeRow.textContent()).includes('启用中'), '新建内容分类应默认为启用中');
console.log('[ok] 经验教训配置：内置「知识分享 / 经验教训」可改名停用但不可删除，新增自定义分类「最佳实践」');

// 新增一级模块领域「硬件设计」
await page.getByRole('tab', { name: '一级模块领域', exact: true }).click();
await panel.locator('tbody tr', { hasText: 'MCU复杂驱动' }).waitFor({ timeout: 10000 });
await panel.getByRole('button', { name: '新增一级模块领域' }).click();
dialog = page.getByRole('dialog');
await dialog.locator('#lesson-config-form input.input').first().fill('硬件设计');
await dialog.locator('#lesson-config-form input[type="number"]').fill('50');
await Promise.all([
  waitApi('POST', (p) => p === '/api/config/lesson-domains'),
  dialog.getByRole('button', { name: '创建一级模块领域' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const newDomainRow = panel.locator('tbody tr', { hasText: '硬件设计' });
await newDomainRow.waitFor({ timeout: 10000 });
assert((await newDomainRow.textContent()).includes('启用中'), '新建一级模块领域应默认为启用中');

// 新增二级分类「电源完整性」
await page.getByRole('tab', { name: '二级分类', exact: true }).click();
await panel.locator('tbody tr', { hasText: '传感器' }).waitFor({ timeout: 10000 });
await panel.getByRole('button', { name: '新增二级分类' }).click();
dialog = page.getByRole('dialog');
await dialog.locator('#lesson-config-form select').selectOption({ label: '硬件设计' });
await dialog.locator('#lesson-config-form input.input').first().fill('电源完整性');
await dialog.locator('#lesson-config-form input[type="number"]').fill('10');
await Promise.all([
  waitApi('POST', (p) => p === '/api/config/lesson-subcategories'),
  dialog.getByRole('button', { name: '创建二级分类' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const newSubRow = panel.locator('tbody tr', { hasText: '电源完整性' });
await newSubRow.waitFor({ timeout: 10000 });
assert((await newSubRow.textContent()).includes('硬件设计'), '新建二级分类行应显示所属一级领域「硬件设计」');
await waitToastGone();
await shot('68-lessons-config.png', true);
console.log('[ok] 经验教训配置：新增一级模块领域「硬件设计」及其二级分类「电源完整性」');

// 新增标签选项「复盘模板」
await page.getByRole('tab', { name: '标签选项', exact: true }).click();
await panel.locator('tbody tr', { hasText: 'EMC' }).waitFor({ timeout: 10000 });
await panel.getByRole('button', { name: '新增标签选项' }).click();
dialog = page.getByRole('dialog');
await dialog.locator('#lesson-config-form input.input').first().fill('复盘模板');
await dialog.locator('#lesson-config-form input[type="number"]').fill('160');
await Promise.all([
  waitApi('POST', (p) => p === '/api/config/lesson-tags'),
  dialog.getByRole('button', { name: '创建标签选项' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await panel.locator('tbody tr', { hasText: '复盘模板' }).waitFor({ timeout: 10000 });
console.log('[ok] 经验教训配置：新增标签选项「复盘模板」');

// ------------------------------------------------------------
// 2) 普通成员 alice 上传经验教训材料（配置选项出现在下拉、领域 → 二级分类联动、标签、富文本、附件）
// ------------------------------------------------------------
await logout();
await login('alice', 'Demo@123', '陈思远');
await page.getByRole('link', { name: '经验教训', exact: true }).click();
await page.getByRole('heading', { name: '经验教训', exact: true }).waitFor({ timeout: 10000 });
await page.getByText('暂无经验教训材料').waitFor({ timeout: 10000 });
assert((await page.getByRole('button', { name: '上传材料', exact: true }).count()) === 1, '经验教训页应提供「上传材料」按钮');

dialog = await openUploadDialog();
await page.waitForTimeout(300);
assert((await dialog.locator('input[aria-label="上传人"]').inputValue()).includes('陈思远'), '新建材料时上传人应默认当前登录用户');
const formSelects = dialog.locator('#lesson-form select');
const typeOptions = await formSelects.nth(0).locator('option').allTextContents();
assert(
  ['知识分享', '经验教训', '最佳实践'].every((name) => typeOptions.some((text) => text.includes(name))),
  `内容分类下拉应包含默认与系统配置新增的分类，实际：${typeOptions.join(' | ')}`,
);
const domainOptions = await formSelects.nth(1).locator('option').allTextContents();
assert(
  ['MCU复杂驱动', 'AUTOSAR开发', '项目管理', '质量管理', '硬件设计'].every((name) =>
    domainOptions.some((text) => text.includes(name)),
  ),
  `一级模块领域下拉应包含默认与新增的领域，实际：${domainOptions.join(' | ')}`,
);
assert(await formSelects.nth(2).isDisabled(), '未选择一级模块领域时二级分类应禁用');
await formSelects.nth(1).selectOption({ label: '硬件设计' });
let subOptions = await formSelects.nth(2).locator('option').allTextContents();
assert(subOptions.some((text) => text.includes('电源完整性')), `新增领域下应出现配置的二级分类，实际：${subOptions.join(' | ')}`);
await formSelects.nth(1).selectOption({ label: 'MCU复杂驱动' });
subOptions = await formSelects.nth(2).locator('option').allTextContents();
assert(
  ['传感器', '执行器', '电源', 'Bootloader'].every((name) => subOptions.some((text) => text.includes(name))),
  `选择 MCU复杂驱动 后二级分类应包含 传感器 / 执行器 / 电源 / Bootloader，实际：${subOptions.join(' | ')}`,
);
await formSelects.nth(2).selectOption({ label: '传感器' });
await formSelects.nth(0).selectOption({ label: '经验教训' });

await pickUser(dialog.locator('input[aria-label="审核人"]'), '周明哲', '周明哲');
assert((await dialog.locator('input[aria-label="审核人"]').inputValue()).includes('周明哲'), '应成功选择审核人周明哲');

// 常用标签点选 + 自定义个性标签
await dialog.getByRole('button', { name: '常用标签 EMC', exact: true }).click();
await dialog.getByRole('button', { name: '常用标签 复盘模板', exact: true }).click();
assert(
  (await dialog.getByRole('button', { name: '常用标签 EMC', exact: true }).getAttribute('aria-pressed')) === 'true',
  '点选常用标签后应呈选中状态',
);
const tagInput = dialog.locator('input[aria-label="自定义标签"]');
await tagInput.fill('自研驱动');
await tagInput.press('Enter');
await tagInput.fill('低温启动');
await dialog.getByRole('button', { name: '添加标签', exact: true }).click();
await tagInput.fill('自研驱动');
await dialog.getByRole('button', { name: '添加标签', exact: true }).click();
await dialog.locator('.lesson-tag-error', { hasText: '该标签已添加。' }).waitFor({ timeout: 5000 });
await tagInput.fill('');
const selectedTags = (await dialog.locator('.lesson-tag-selected .lesson-tag-chip').allTextContents()).map((text) =>
  text.trim(),
);
assert(
  ['EMC', '复盘模板', '自研驱动', '低温启动'].every((name) => selectedTags.includes(name)),
  `已选标签应包含点选与自定义标签，实际：${selectedTags.join(', ')}`,
);
console.log('[ok] 上传表单：内容分类 / 一级领域 → 二级分类联动读取系统配置，常用标签点选与个性标签校验正常');

await dialog.locator('#lesson-form input.input').first().fill('XX 项目传感器采样漂移问题复盘');

const descEditor = dialog.locator('.lesson-description-field .rich-editor-content');
await descEditor.click();
await page.keyboard.type('现象：低温环境下传感器采样值漂移，导致闭环控制偏差。');
await page.keyboard.press('Control+A');
await dialog.locator('.lesson-description-field select.rich-editor-select').nth(0).selectOption('Microsoft YaHei');
await descEditor.click();
await page.keyboard.press('Control+A');
await dialog.locator('.lesson-description-field select.rich-editor-select').nth(1).selectOption('18');
await descEditor.click();
await page.keyboard.press('Control+A');
await setColorInput(dialog.locator('.lesson-description-field input[type="color"][aria-label="字体颜色"]'), '#1b6b63');
await descEditor.click();
await page.keyboard.press('Control+A');
await setColorInput(dialog.locator('.lesson-description-field input[type="color"][aria-label="文本背景色"]'), '#ffe082');
const descHtml = await descEditor.evaluate((el) => el.innerHTML);
assert(/font-size:\s*18px/i.test(descHtml), `材料描述应包含字号 18px，实际：${descHtml}`);
assert(/font-family:\s*Microsoft YaHei/i.test(descHtml), `材料描述应包含字体 Microsoft YaHei，实际：${descHtml}`);
assert(/color:\s*(#1b6b63|rgb\(27,\s*107,\s*99\))/i.test(descHtml), `材料描述应包含字体颜色，实际：${descHtml}`);
assert(/background-color:\s*(#ffe082|rgb\(255,\s*224,\s*130\))/i.test(descHtml), `材料描述应包含文本背景色，实际：${descHtml}`);

await dialog.getByRole('button', { name: '全屏放大' }).click();
await page.locator('.rich-editor.is-expanded').waitFor({ timeout: 5000 });
const richBox = await page.locator('.rich-editor.is-expanded').boundingBox();
assert(
  richBox && richBox.x <= 1 && richBox.y <= 1 && richBox.width >= 1430 && richBox.height >= 950,
  `材料描述富文本全屏应铺满视口，实际：${JSON.stringify(richBox)}`,
);
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.rich-editor.is-expanded'), null, { timeout: 5000 });
assert(await dialog.isVisible(), 'Esc 退出富文本全屏时不应关闭上传材料弹窗');
const collapsedHtml = await dialog.locator('.lesson-description-field .rich-editor-content').evaluate((el) => el.innerHTML);
assert(collapsedHtml.includes('传感器采样值漂移') && /font-size:\s*18px/i.test(collapsedHtml), '退出全屏后材料描述内容与样式应保留');
console.log('[ok] 材料描述富文本：字体 / 字号 / 颜色 / 背景色与全屏放大均正常');

const m1FileName = '复盘报告-传感器漂移.txt';
const m1FileContent = 'E2E-13 经验教训复盘报告附件内容';
await dialog.locator('.attachment-file-input').setInputFiles({
  name: m1FileName,
  mimeType: 'text/plain',
  buffer: Buffer.from(m1FileContent, 'utf8'),
});
await dialog.locator('.attachment-pending-item', { hasText: m1FileName }).waitFor({ timeout: 5000 });
await dialog.locator('.modal-body').evaluate((el) => {
  el.scrollTop = 0;
});
await page.waitForTimeout(200);
await shot('69-lesson-upload.png');

await submitLessonCreate(dialog, true);
await waitLessonRowCount(1);
const m1Row = page.locator('.lessons-table tbody tr', { hasText: 'XX 项目传感器采样漂移问题复盘' });
await m1Row.waitFor({ timeout: 15000 });
const m1RowText = await m1Row.textContent();
assert(
  ['经验教训', 'MCU复杂驱动', '传感器', '陈思远', '周明哲', 'EMC', '复盘模板', '自研驱动', '低温启动'].every((text) =>
    m1RowText.includes(text),
  ),
  `材料列表行应展示分类 / 领域 / 上传人 / 审核人 / 标签，实际：${m1RowText}`,
);
let m1Stats = (await m1Row.locator('.lesson-stat').allTextContents()).map((text) => text.trim());
assert(m1Stats[0] === '1' && m1Stats[1] === '0', `新建材料应显示附件 1 / 评论 0，实际：${m1Stats.join(' / ')}`);
await page.waitForTimeout(400);
await waitToastGone();
await shot('70-lessons-list.png', true);
console.log('[ok] 普通成员上传经验教训材料（含 4 个标签、富文本描述与待上传附件），列表展示正确');

// ------------------------------------------------------------
// 3) 材料详情：富文本渲染、附件下载、评论（富文本 / 编辑）；材料编辑与追加附件
// ------------------------------------------------------------
await m1Row.locator('.lesson-title-btn').click();
let detail = page.locator('.modal.modal-xl');
await detail.locator('.lesson-detail-content').waitFor({ timeout: 10000 });
assert((await detail.locator('.lesson-detail-title').textContent()) === 'XX 项目传感器采样漂移问题复盘', '详情应显示材料标题');
assert((await detail.locator('.lesson-detail-meta-grid').textContent()).includes('周明哲'), '详情应显示审核人周明哲');
await detail.locator('.lesson-detail-content span').first().waitFor({ timeout: 10000 });
const descSpans = await detail.locator('.lesson-detail-content span').evaluateAll((els) =>
  els.map((el) => {
    const cs = getComputedStyle(el);
    return {
      text: el.textContent ?? '',
      fontSize: cs.fontSize,
      fontFamily: cs.fontFamily,
      color: cs.color,
      bg: cs.backgroundColor,
    };
  }),
);
assert(descSpans.some((s) => s.text.includes('传感器采样值漂移')), '详情应渲染材料描述富文本内容');
assert(descSpans.some((s) => s.fontSize === '18px'), `详情应保留 18px 字号：${JSON.stringify(descSpans)}`);
assert(descSpans.some((s) => /Microsoft YaHei/i.test(s.fontFamily)), '详情应保留字体 Microsoft YaHei');
assert(descSpans.some((s) => s.color === 'rgb(27, 107, 99)'), '详情应保留字体颜色 #1b6b63');
assert(descSpans.some((s) => s.bg === 'rgb(255, 224, 130)'), '详情应保留文本背景色 #ffe082');

const [download] = await Promise.all([
  page.waitForEvent('download'),
  detail.locator('.attachment-link', { hasText: m1FileName }).click(),
]);
assert(download.suggestedFilename() === m1FileName, `下载附件文件名应为 ${m1FileName}，实际：${download.suggestedFilename()}`);
assert(fs.readFileSync(await download.path(), 'utf8').includes(m1FileContent), '下载附件内容应与上传内容一致');

// 发表富文本评论
const commentEditor = detail.locator('.lesson-comment-form .rich-editor-content');
await commentEditor.click();
await page.keyboard.type('补充：低温下漂移更明显，需关注参考电压温漂。');
await page.keyboard.press('Control+A');
await setColorInput(detail.locator('.lesson-comment-form input[type="color"][aria-label="字体颜色"]'), '#b45309');
const commentHtml = await commentEditor.evaluate((el) => el.innerHTML);
assert(/color:\s*(#b45309|rgb\(180,\s*83,\s*9\))/i.test(commentHtml), `评论富文本应包含字体颜色，实际：${commentHtml}`);
await Promise.all([
  waitApi('POST', (p) => /^\/api\/lessons\/\d+\/comments$/.test(p)),
  detail.getByRole('button', { name: '发表评论', exact: true }).click(),
]);
const aliceComment = detail.locator('.lesson-comment', { hasText: '补充：低温下漂移更明显' });
await aliceComment.waitFor({ timeout: 10000 });
const aliceCommentColors = await aliceComment
  .locator('.lesson-comment-content span')
  .evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
assert(aliceCommentColors.includes('rgb(180, 83, 9)'), `评论详情应保留富文本字体颜色，实际：${aliceCommentColors.join(', ')}`);
await page.waitForTimeout(400);
await waitToastGone();
await shot('71-lesson-detail.png');

// 编辑自己的评论
await aliceComment.getByRole('button', { name: '编辑评论' }).click();
const commentEditEditor = detail.locator('.lesson-comment-edit .rich-editor-content');
await commentEditEditor.click();
await page.keyboard.press('Control+A');
await page.keyboard.type('补充（已修订）：低温下漂移更明显，需关注参考电压温漂并增加温箱标定。');
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/lessons\/\d+\/comments\/\d+$/.test(p)),
  detail.locator('.lesson-comment-edit').getByRole('button', { name: '保存修改' }).click(),
]);
await detail.locator('.lesson-comment', { hasText: '补充（已修订）' }).waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
console.log('[ok] 材料详情：富文本渲染、附件鉴权下载、富文本评论发表与编辑均正常');

await detail.locator('.modal-close').click();
await detail.waitFor({ state: 'hidden', timeout: 10000 });

// 编辑材料：回填、追加标签、上传追加附件
await m1Row.getByRole('button', { name: /编辑材料/ }).click();
dialog = page.locator('.modal.modal-xl');
await dialog.getByRole('heading', { name: '编辑经验教训材料' }).waitFor({ timeout: 10000 });
assert(
  (await dialog.locator('#lesson-form input.input').first().inputValue()) === 'XX 项目传感器采样漂移问题复盘',
  '编辑材料应回填原标题',
);
const editSelects = dialog.locator('#lesson-form select');
assert((await editSelects.nth(0).inputValue()) === 'experience', '编辑材料应回填内容分类');
assert((await editSelects.nth(1).locator('option:checked').textContent()) === 'MCU复杂驱动', '编辑材料应回填一级领域');
assert((await editSelects.nth(2).locator('option:checked').textContent()) === '传感器', '编辑材料应回填二级分类');
assert((await dialog.locator('input[aria-label="上传人"]').inputValue()).includes('陈思远'), '编辑材料应回填上传人');
assert((await dialog.locator('input[aria-label="审核人"]').inputValue()).includes('周明哲'), '编辑材料应回填审核人');
const editSelectedTags = (await dialog.locator('.lesson-tag-selected .lesson-tag-chip').allTextContents()).map((text) =>
  text.trim(),
);
assert(
  ['EMC', '复盘模板', '自研驱动', '低温启动'].every((name) => editSelectedTags.includes(name)),
  `编辑材料应回填已选标签，实际：${editSelectedTags.join(', ')}`,
);
await dialog.locator('#lesson-form input.input').first().fill('XX 项目传感器采样漂移问题复盘（修订）');
await dialog.getByRole('button', { name: '常用标签 功能安全', exact: true }).click();
const m2FileName = '改进措施清单.txt';
const m2FileContent = 'E2E-13 改进措施附件内容';
const attachUploadResp = waitApi('POST', (p) => p === '/api/attachments');
await dialog.locator('.lesson-attachment-field .attachment-file-input').setInputFiles({
  name: m2FileName,
  mimeType: 'text/plain',
  buffer: Buffer.from(m2FileContent, 'utf8'),
});
await attachUploadResp;
await dialog.locator('.attachment-links', { hasText: m2FileName }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/lessons\/\d+$/.test(p)),
  dialog.getByRole('button', { name: '保存修改', exact: true }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 15000 });
const revisedM1Row = page.locator('.lessons-table tbody tr', { hasText: 'XX 项目传感器采样漂移问题复盘（修订）' });
await revisedM1Row.waitFor({ timeout: 10000 });
assert((await revisedM1Row.textContent()).includes('功能安全'), '编辑后材料行应显示新增标签「功能安全」');
m1Stats = (await revisedM1Row.locator('.lesson-stat').allTextContents()).map((text) => text.trim());
assert(m1Stats[0] === '2' && m1Stats[1] === '1', `编辑后材料应显示附件 2 / 评论 1，实际：${m1Stats.join(' / ')}`);
console.log('[ok] 编辑材料：回填正确，可追加标签与即时上传附件，列表计数同步更新');

// ------------------------------------------------------------
// 4) 普通成员 bob：权限边界、全员可下载 / 可评论、上传知识分享材料、删除自己创建的材料
// ------------------------------------------------------------
await logout();
await login('bob', 'Demo@123', '赵一鸣');
await page.goto(`${base}/lessons`, { waitUntil: 'networkidle' });
await waitLessonRowCount(1);
let bobM1Row = page.locator('.lessons-table tbody tr', { hasText: '（修订）' });
await bobM1Row.waitFor({ timeout: 10000 });
assert((await bobM1Row.locator('.row-action').count()) === 1, '非创建者成员在材料列表中只应看到查看按钮');
assert((await bobM1Row.getByRole('button', { name: /编辑材料/ }).count()) === 0, '非创建者成员不应看到编辑材料按钮');
assert((await bobM1Row.getByRole('button', { name: /删除材料/ }).count()) === 0, '非创建者成员不应看到删除材料按钮');

await bobM1Row.locator('.lesson-title-btn').click();
detail = page.locator('.modal.modal-xl');
await detail.locator('.lesson-detail-content').waitFor({ timeout: 10000 });
assert((await detail.getByRole('button', { name: '编辑材料', exact: true }).count()) === 0, '非创建者 / 上传人不应看到编辑材料按钮');
assert((await detail.getByRole('button', { name: '删除材料', exact: true }).count()) === 0, '非创建者不应看到删除材料按钮');
const aliceCommentBobView = detail.locator('.lesson-comment', { hasText: '补充（已修订）' });
await aliceCommentBobView.waitFor({ timeout: 10000 });
assert((await aliceCommentBobView.locator('.lesson-comment-actions').count()) === 0, '普通成员不应看到他人评论的编辑 / 删除按钮');

const [download2] = await Promise.all([
  page.waitForEvent('download'),
  detail.locator('.attachment-link', { hasText: m2FileName }).click(),
]);
assert(fs.readFileSync(await download2.path(), 'utf8').includes(m2FileContent), '其他成员应可下载材料附件且内容一致');

// bob 在他人材料下发表评论，可编辑 / 删除自己的评论
const bobCommentEditor = detail.locator('.lesson-comment-form .rich-editor-content');
await bobCommentEditor.click();
await page.keyboard.type('从测试角度补充：需要增加温箱标定用例。');
await Promise.all([
  waitApi('POST', (p) => /^\/api\/lessons\/\d+\/comments$/.test(p)),
  detail.getByRole('button', { name: '发表评论', exact: true }).click(),
]);
let bobComment = detail.locator('.lesson-comment', { hasText: '从测试角度补充' });
await bobComment.waitFor({ timeout: 10000 });
await bobComment.getByRole('button', { name: '编辑评论' }).waitFor({ timeout: 5000 });
await bobComment.getByRole('button', { name: '删除评论' }).waitFor({ timeout: 5000 });
await bobComment.getByRole('button', { name: '编辑评论' }).click();
const bobEditEditor = detail.locator('.lesson-comment-edit .rich-editor-content');
await bobEditEditor.click();
await page.keyboard.press('Control+A');
await page.keyboard.type('从测试角度补充（已修订）：需要增加温箱标定与高低温循环用例。');
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/lessons\/\d+\/comments\/\d+$/.test(p)),
  detail.locator('.lesson-comment-edit').getByRole('button', { name: '保存修改' }).click(),
]);
await detail.locator('.lesson-comment', { hasText: '从测试角度补充（已修订）' }).waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
await detail.locator('.modal-close').click();
await detail.waitFor({ state: 'hidden', timeout: 10000 });
console.log('[ok] 普通成员权限：不能编辑 / 删除他人材料与他人评论，可下载附件、发表并编辑自己的评论');

// bob 上传知识分享材料（AUTOSAR开发 / CAN 通信）
dialog = await openUploadDialog();
await page.waitForTimeout(250);
assert((await dialog.locator('input[aria-label="上传人"]').inputValue()).includes('赵一鸣'), '新建材料时上传人应默认当前登录用户 bob');
await dialog.locator('#lesson-form input.input').first().fill('AUTOSAR CAN 通信栈配置要点分享');
const bobSelects = dialog.locator('#lesson-form select');
await bobSelects.nth(0).selectOption({ label: '知识分享' });
await bobSelects.nth(1).selectOption({ label: 'AUTOSAR开发' });
await bobSelects.nth(2).selectOption({ label: 'CAN 通信' });
await pickUser(dialog.locator('input[aria-label="审核人"]'), '周明哲', '周明哲');
await dialog.getByRole('button', { name: '常用标签 CAN总线', exact: true }).click();
await dialog.getByRole('button', { name: '常用标签 功能安全', exact: true }).click();
const bobDesc = dialog.locator('.lesson-description-field .rich-editor-content');
await bobDesc.click();
await page.keyboard.type('CAN 通信栈配置要点：波特率、采样点与超时监控参数需与整车网络保持一致。');
const m3FileName = 'CAN配置要点.txt';
const m3FileContent = 'E2E-13 CAN 通信配置要点附件';
await dialog.locator('.attachment-file-input').setInputFiles({
  name: m3FileName,
  mimeType: 'text/plain',
  buffer: Buffer.from(m3FileContent, 'utf8'),
});
await dialog.locator('.attachment-pending-item', { hasText: m3FileName }).waitFor({ timeout: 5000 });
await submitLessonCreate(dialog, true);
await waitLessonRowCount(2);
const m2Row = page.locator('.lessons-table tbody tr', { hasText: 'AUTOSAR CAN 通信栈配置要点分享' });
await m2Row.waitFor({ timeout: 10000 });
const m2RowText = await m2Row.textContent();
assert(
  ['知识分享', 'AUTOSAR开发', 'CAN 通信', '赵一鸣', '周明哲', 'CAN总线', '功能安全'].every((text) => m2RowText.includes(text)),
  `知识分享材料行应展示分类 / 领域 / 上传人 / 审核人 / 标签，实际：${m2RowText}`,
);
assert(await m2Row.getByRole('button', { name: /编辑材料/ }).count() === 1, '创建者应可编辑自己的材料');
assert(await m2Row.getByRole('button', { name: /删除材料/ }).count() === 1, '创建者应可删除自己的材料');

await m2Row.locator('.lesson-title-btn').click();
detail = page.locator('.modal.modal-xl');
await detail.locator('.lesson-detail-content').waitFor({ timeout: 10000 });
const m2CommentEditor = detail.locator('.lesson-comment-form .rich-editor-content');
await m2CommentEditor.click();
await page.keyboard.type('补充：波特率与采样点需与整车网络一致。');
await Promise.all([
  waitApi('POST', (p) => /^\/api\/lessons\/\d+\/comments$/.test(p)),
  detail.getByRole('button', { name: '发表评论', exact: true }).click(),
]);
await detail.locator('.lesson-comment', { hasText: '补充：波特率与采样点需与整车网络一致' }).waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
await detail.locator('.modal-close').click();
await detail.waitFor({ state: 'hidden', timeout: 10000 });

// bob 创建并删除临时材料
dialog = await openUploadDialog();
await page.waitForTimeout(250);
await dialog.locator('#lesson-form input.input').first().fill('待删除临时材料');
const m4Selects = dialog.locator('#lesson-form select');
await m4Selects.nth(0).selectOption({ label: '经验教训' });
await m4Selects.nth(1).selectOption({ label: '项目管理' });
await m4Selects.nth(2).selectOption({ label: '进度管理' });
await pickUser(dialog.locator('input[aria-label="审核人"]'), '周明哲', '周明哲');
const m4Desc = dialog.locator('.lesson-description-field .rich-editor-content');
await m4Desc.click();
await page.keyboard.type('临时测试用材料，创建后立即删除。');
await submitLessonCreate(dialog, false);
await waitLessonRowCount(3);
const m4Row = page.locator('.lessons-table tbody tr', { hasText: '待删除临时材料' });
await m4Row.waitFor({ timeout: 10000 });
await m4Row.getByRole('button', { name: /删除材料/ }).click();
let confirm = page.locator('.modal.modal-sm');
await confirm.getByRole('heading', { name: '删除经验教训材料' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/lessons\/\d+$/.test(p)),
  confirm.getByRole('button', { name: '确认删除' }).click(),
]);
await confirm.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForFunction(() => document.querySelectorAll('.lessons-table tbody tr').length === 2, null, { timeout: 15000 });
await m4Row.waitFor({ state: 'detached', timeout: 10000 });
console.log('[ok] 普通成员上传知识分享材料、评论，并可删除自己创建的材料');

// ------------------------------------------------------------
// 5) 管理员：上传材料（改选上传人）、删除他人评论、高级查询、报表视图
// ------------------------------------------------------------
await logout();
await login('admin', 'Demo@123', '林知远');
await page.goto(`${base}/lessons`, { waitUntil: 'networkidle' });
await waitLessonRowCount(2);

dialog = await openUploadDialog();
await dialog.locator('#lesson-form input.input').first().fill('客户需求变更管理复盘');
const adminSelects = dialog.locator('#lesson-form select');
await adminSelects.nth(0).selectOption({ label: '经验教训' });
await adminSelects.nth(1).selectOption({ label: '项目管理' });
await adminSelects.nth(2).selectOption({ label: '需求管理' });
await pickUser(dialog.locator('input[aria-label="上传人"]'), '周明哲', '周明哲');
await pickUser(dialog.locator('input[aria-label="审核人"]'), '林知远', '林知远');
assert((await dialog.locator('input[aria-label="上传人"]').inputValue()).includes('周明哲'), '管理员应可将上传人指定为其他成员');
await dialog.getByRole('button', { name: '常用标签 需求变更', exact: true }).click();
await dialog.getByRole('button', { name: '常用标签 客户评审', exact: true }).click();
const adminDesc = dialog.locator('.lesson-description-field .rich-editor-content');
await adminDesc.click();
await page.keyboard.type('客户需求变更管理复盘：需求变更需经过评审、影响分析与基线更新。');
await submitLessonCreate(dialog, false);
await waitLessonRowCount(3);
const m3Row = page.locator('.lessons-table tbody tr', { hasText: '客户需求变更管理复盘' });
await m3Row.waitFor({ timeout: 10000 });
const m3RowText = await m3Row.textContent();
assert(
  ['经验教训', '项目管理', '需求管理', '周明哲', '林知远', '需求变更', '客户评审'].every((text) => m3RowText.includes(text)),
  `管理员代传材料行应展示指定上传人周明哲与审核人林知远，实际：${m3RowText}`,
);
console.log('[ok] 管理员上传材料并指定上传人 / 审核人，共导入 3 份材料');

// 管理员删除他人评论（bob 在 alice 材料下的评论）
const adminM1Row = page.locator('.lessons-table tbody tr', { hasText: '（修订）' });
await adminM1Row.locator('.lesson-title-btn').click();
detail = page.locator('.modal.modal-xl');
await detail.locator('.lesson-detail-content').waitFor({ timeout: 10000 });
assert((await detail.getByRole('button', { name: '编辑材料', exact: true }).count()) === 1, '管理员应可编辑任意材料');
assert((await detail.getByRole('button', { name: '删除材料', exact: true }).count()) === 1, '管理员应可删除任意材料');
const bobCommentForAdmin = detail.locator('.lesson-comment', { hasText: '从测试角度补充（已修订）' });
await bobCommentForAdmin.getByRole('button', { name: '删除评论' }).click();
confirm = page.locator('.modal.modal-sm');
await confirm.getByRole('heading', { name: '删除评论' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/lessons\/\d+\/comments\/\d+$/.test(p)),
  confirm.getByRole('button', { name: '确认删除' }).click(),
]);
await confirm.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForFunction(
  () => !Array.from(document.querySelectorAll('.lesson-comment')).some((el) => el.textContent.includes('从测试角度补充')),
  null,
  { timeout: 10000 },
);
assert((await detail.locator('.lesson-comment').count()) === 1, '管理员删除他人评论后材料仅剩 1 条评论');
await detail.locator('.modal-close').click();
await detail.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForTimeout(300);
console.log('[ok] 管理员可编辑 / 删除任意材料并删除他人评论');

// 高级查询
await page.getByRole('button', { name: /高级查询/ }).click();
const adv = page.locator('.advanced-panel');
await adv.waitFor({ timeout: 5000 });
const searchInput = page.locator('input[aria-label="模糊搜索经验教训"]');
const typeFilter = page.locator('select[aria-label="按内容分类筛选"]');
const domainFilter = page.locator('select[aria-label="按一级领域筛选"]');
const subcategoryFilter = page.locator('select[aria-label="按二级分类筛选"]');
const advSelects = adv.locator('select');
const advInputs = adv.locator('input.input');
const advMine = adv.locator('input[type="checkbox"]');
const clearFiltersBtn = page.getByRole('button', { name: '清空筛选', exact: true });

let resp = waitLessonsList((q) => q.get('keyword') === '传感器采样');
await searchInput.fill('传感器采样');
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('（修订）'), '关键词模糊搜索应命中修订后的材料');
await searchInput.fill('');
await waitLessonRowCount(3);

resp = waitLessonsList((q) => q.get('type') === 'knowledge');
await typeFilter.selectOption('knowledge');
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('AUTOSAR CAN 通信栈配置要点分享'), '按内容分类筛选应命中知识分享材料');
await typeFilter.selectOption('');
await waitLessonRowCount(3);

resp = waitLessonsList((q) => Boolean(q.get('domainId')) && !q.get('subcategoryId'));
await domainFilter.selectOption({ label: '项目管理' });
await resp;
await waitLessonRowCount(1);
const filteredSubOptions = await subcategoryFilter.locator('option').allTextContents();
assert(
  filteredSubOptions.some((text) => text.includes('需求管理')) && !filteredSubOptions.some((text) => text.includes('传感器')),
  `选择一级领域后二级分类应联动过滤，实际：${filteredSubOptions.join(' | ')}`,
);
resp = waitLessonsList((q) => Boolean(q.get('domainId')) && Boolean(q.get('subcategoryId')));
await subcategoryFilter.selectOption({ label: '需求管理' });
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('客户需求变更管理复盘'), '按一级领域 + 二级分类级联筛选应命中项目管理材料');

// 清空筛选
await clearFiltersBtn.click();
await waitLessonRowCount(3);

// 标签筛选（高级查询）
resp = waitLessonsList((q) => q.get('tag') === 'EMC');
await advSelects.nth(0).selectOption({ label: 'EMC' });
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('（修订）'), '按标签 EMC 筛选应命中传感器漂移复盘材料');
await page.waitForTimeout(300);
await waitToastGone();
await shot('72-lessons-advanced.png', true);
await clearFiltersBtn.click();
await waitLessonRowCount(3);

// 上传人 / 审核人选择器筛选（上传人周明哲 → 1，审核人周明哲 → 2）
resp = waitLessonsList((q) => Boolean(q.get('uploaderId')) && !q.get('reviewerId'));
await pickUser(adv.locator('input[role="combobox"]').nth(0), '周明哲', '周明哲');
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('客户需求变更管理复盘'), '按上传人周明哲筛选应命中管理员代传的材料');
await clearFiltersBtn.click();
await waitLessonRowCount(3);

resp = waitLessonsList((q) => Boolean(q.get('reviewerId')) && !q.get('uploaderId'));
await pickUser(adv.locator('input[role="combobox"]').nth(1), '周明哲', '周明哲');
await resp;
await waitLessonRowCount(2);
await clearFiltersBtn.click();
await waitLessonRowCount(3);

// 关键词模糊匹配：上传人 / 审核人 / 标签 / 部门
resp = waitLessonsList((q) => q.get('uploaderKeyword') === '周明哲');
await advInputs.nth(0).fill('周明哲');
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('客户需求变更管理复盘'), '上传人关键词应只匹配上传人');
await clearFiltersBtn.click();
await waitLessonRowCount(3);

resp = waitLessonsList((q) => q.get('reviewerKeyword') === '周明哲');
await advInputs.nth(1).fill('周明哲');
await resp;
await waitLessonRowCount(2);
await clearFiltersBtn.click();
await waitLessonRowCount(3);

resp = waitLessonsList((q) => q.get('tagKeyword') === '复盘');
await advInputs.nth(2).fill('复盘');
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('（修订）'), '标签关键词应命中带「复盘模板」标签的材料');
await clearFiltersBtn.click();
await waitLessonRowCount(3);

// 部门 / 科室 / 部门关键词
resp = waitLessonsList((q) => Boolean(q.get('departmentId')));
await advSelects.nth(1).selectOption({ label: '软件开发部' });
await resp;
await waitLessonRowCount(3);
const sectionOptions = await advSelects.nth(2).locator('option').allTextContents();
assert(sectionOptions.some((text) => text.includes('软件一科')), '选择部门后科室下拉应加载对应科室');
resp = waitLessonsList((q) => Boolean(q.get('sectionId')));
await advSelects.nth(2).selectOption({ label: '软件开发部 · 软件一科' });
await resp;
await waitLessonRowCount(3);
await clearFiltersBtn.click();
await waitLessonRowCount(3);

resp = waitLessonsList((q) => q.get('departmentKeyword') === '测试');
await advInputs.nth(3).fill('测试');
await resp;
await waitLessonRowCount(0);
await page.getByText('暂无经验教训材料').waitFor({ timeout: 10000 });
await clearFiltersBtn.click();
await waitLessonRowCount(3);

// 只看我上传 / 创建的（admin 创建了 M3，但上传人是周明哲）
resp = waitLessonsList((q) => q.get('mineOnly') === 'true');
await advMine.check();
await resp;
await waitLessonRowCount(1);
assert((await lessonRows().first().textContent()).includes('客户需求变更管理复盘'), '只看我上传 / 创建的应包含管理员创建的材料');
await clearFiltersBtn.click();
await waitLessonRowCount(3);

// 上传日期筛选：昨天之前无数据
const yesterdayDate = new Date();
yesterdayDate.setDate(yesterdayDate.getDate() - 1);
const pad = (n) => String(n).padStart(2, '0');
const yesterday = `${yesterdayDate.getFullYear()}-${pad(yesterdayDate.getMonth() + 1)}-${pad(yesterdayDate.getDate())}`;
resp = waitLessonsList((q) => q.get('from') === yesterday);
await advInputs.nth(4).fill(yesterday);
await resp;
resp = waitLessonsList((q) => q.get('from') === yesterday && q.get('to') === yesterday);
await advInputs.nth(5).fill(yesterday);
await resp;
await waitLessonRowCount(0);
await clearFiltersBtn.click();
await waitLessonRowCount(3);

const today = localToday();
resp = waitLessonsList((q) => q.get('from') === today);
await advInputs.nth(4).fill(today);
await resp;
resp = waitLessonsList((q) => q.get('from') === today && q.get('to') === today);
await advInputs.nth(5).fill(today);
await resp;
await waitLessonRowCount(3);
await clearFiltersBtn.click();
await waitLessonRowCount(3);
await page.getByRole('button', { name: /高级查询/ }).click();
await adv.waitFor({ state: 'hidden', timeout: 5000 });
console.log('[ok] 高级查询：关键词 / 分类 / 领域 → 二级分类 / 标签 / 上传人 / 审核人 / 模糊匹配 / 部门科室 / 日期 / 只看我的均正常');

// 报表视图
await page.getByRole('button', { name: '报表视图', exact: true }).click();
await page.locator('.lessons-analytics .analytics-kpi-card').first().waitFor({ timeout: 10000 });
await waitReportTotal(3);
const kpis = await kpiMap();
assert(kpis['材料总数'] === '3', `报表材料总数应为 3，实际：${kpis['材料总数']}`);
assert(kpis['知识分享'] === '1' && kpis['经验教训'] === '2', `知识分享 / 经验教训应为 1 / 2，实际：${kpis['知识分享']} / ${kpis['经验教训']}`);
assert(kpis['附件总数'] === '3' && kpis['评论总数'] === '2', `附件 / 评论应为 3 / 2，实际：${kpis['附件总数']} / ${kpis['评论总数']}`);
assert(
  kpis['覆盖一级领域'] === '3' && kpis['覆盖二级分类'] === '3' && kpis['覆盖标签'] === '8' && kpis['上传人数'] === '3',
  `分类与来源 KPI 不符：${JSON.stringify(kpis)}`,
);
assert(kpis['篇均评论'] === '0.7', `篇均评论应为 0.7，实际：${kpis['篇均评论']}`);
assert((await page.locator('.lessons-analytics .analytics-scope-line').textContent()).includes('全部经验教训'), '未筛选时报表范围应显示全部经验教训');

const typeCard = page.locator('.lessons-analytics article[aria-label="内容分类分布饼图"]');
const typeLegend = await typeCard.locator('.analytics-legend li').allTextContents();
assert(
  typeLegend.some((text) => text.includes('知识分享') && text.includes('1') && text.includes('33.3%')),
  `内容分类饼图应包含知识分享 1（33.3%）：${typeLegend.join(' | ')}`,
);
assert(
  typeLegend.some((text) => text.includes('经验教训') && text.includes('2') && text.includes('66.7%')),
  `内容分类饼图应包含经验教训 2（66.7%）：${typeLegend.join(' | ')}`,
);
const domainCard = page.locator('.lessons-analytics article[aria-label="一级领域分布饼图"]');
const domainLegend = await domainCard.locator('.analytics-legend li').allTextContents();
assert(
  ['MCU复杂驱动', 'AUTOSAR开发', '项目管理'].every((name) => domainLegend.some((text) => text.includes(name) && text.includes('33.3%'))),
  `一级领域饼图应包含三个领域各 33.3%：${domainLegend.join(' | ')}`,
);
const domainRows = await page.locator('.lessons-analytics article[aria-label="按一级领域分类分布柱状图"] .stacked-row').allTextContents();
assert(domainRows.length === 3 && domainRows.every((text) => text.includes('共 1 项')), `按一级领域堆叠柱应展示 3 个领域各 1 项：${domainRows.join(' | ')}`);
const subRows = await page.locator('.lessons-analytics article[aria-label="按二级分类分类分布柱状图"] .stacked-row').allTextContents();
assert(
  ['MCU复杂驱动 · 传感器', 'AUTOSAR开发 · CAN 通信', '项目管理 · 需求管理'].every((label) => subRows.some((text) => text.includes(label))),
  `按二级分类堆叠柱应展示领域 · 二级分类：${subRows.join(' | ')}`,
);
const uploaderRows = await page.locator('.lessons-analytics article[aria-label="按上传人分类分布柱状图"] .stacked-row').allTextContents();
assert(
  ['陈思远（软件一科）', '赵一鸣（软件一科）', '周明哲（软件一科）'].every((label) => uploaderRows.some((text) => text.includes(label))),
  `按上传人堆叠柱应展示三位上传人：${uploaderRows.join(' | ')}`,
);
const tagBarRows = page.locator('.lessons-analytics article[aria-label="标签分布"] .lesson-tag-bar-row');
assert((await tagBarRows.count()) === 8, `标签分布应展示 8 个标签，实际：${await tagBarRows.count()}`);
const funcSafetyBar = tagBarRows.filter({ hasText: '功能安全' });
assert((await funcSafetyBar.locator('.lesson-tag-bar-count').textContent()) === '2', '标签「功能安全」应统计 2 份材料');
const reviewTemplateBar = tagBarRows.filter({ hasText: '复盘模板' });
assert((await reviewTemplateBar.locator('.lesson-tag-bar-count').textContent()) === '1', '停用标签在历史材料上的统计应保留');
await waitToastGone();
await shot('73-lessons-report.png', true);
console.log('[ok] 报表视图：材料概览 / 分类与来源 KPI、分类与领域饼图、领域 / 二级分类 / 上传人堆叠柱状图、标签分布全部正确');

// 报表与筛选联动
resp = waitLessonsAnalytics((q) => q.get('type') === 'knowledge');
await typeFilter.selectOption('knowledge');
await resp;
await waitReportTotal(1, '知识分享');
const filteredKpis = await kpiMap();
assert(
  filteredKpis['材料总数'] === '1' && filteredKpis['知识分享'] === '1' && filteredKpis['经验教训'] === '0' &&
    filteredKpis['附件总数'] === '1' && filteredKpis['评论总数'] === '1' && filteredKpis['覆盖一级领域'] === '1' &&
    filteredKpis['覆盖二级分类'] === '1' && filteredKpis['覆盖标签'] === '2' && filteredKpis['上传人数'] === '1' &&
    filteredKpis['篇均评论'] === '1.0',
  `按知识分享筛选后的报表 KPI 不符：${JSON.stringify(filteredKpis)}`,
);
assert((await page.locator('.lessons-analytics .analytics-scope-line').textContent()).includes('内容分类：知识分享'), '报表范围应显示内容分类：知识分享');
await clearFiltersBtn.click();
await waitReportTotal(3);
console.log('[ok] 报表视图与页面筛选 / 高级查询联动，清空筛选后恢复全量统计');

await page.getByRole('button', { name: '材料列表', exact: true }).click();
await waitLessonRowCount(3);

// ------------------------------------------------------------
// 6) 配置项的停用 / 删除与下拉联动、历史材料保留原名称
// ------------------------------------------------------------
await page.goto(`${base}/system-config`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: '经验教训配置', exact: true }).click();
await panel.waitFor({ timeout: 10000 });

// 删除未使用的自定义内容分类「最佳实践」
await page.getByRole('tab', { name: '内容分类', exact: true }).click();
let customRow = panel.locator('tbody tr', { hasText: '最佳实践' });
await customRow.waitFor({ timeout: 10000 });
await customRow.getByRole('button', { name: /删除内容分类/ }).click();
confirm = page.locator('.modal.modal-sm');
await confirm.getByRole('heading', { name: '删除内容分类' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/config\/lesson-types\/\d+$/.test(p)),
  confirm.getByRole('button', { name: '确认删除' }).click(),
]);
await confirm.waitFor({ state: 'hidden', timeout: 10000 });
await customRow.waitFor({ state: 'detached', timeout: 10000 });

// 仍有二级分类的领域不可删除 → 删除未使用二级分类后可删除领域
await page.getByRole('tab', { name: '一级模块领域', exact: true }).click();
let hwRow = panel.locator('tbody tr', { hasText: '硬件设计' });
await hwRow.waitFor({ timeout: 10000 });
assert(await hwRow.getByRole('button', { name: /删除一级模块领域/ }).isDisabled(), '仍有二级分类的一级模块领域删除按钮应禁用');
await page.getByRole('tab', { name: '二级分类', exact: true }).click();
let subRow = panel.locator('tbody tr', { hasText: '电源完整性' });
await subRow.waitFor({ timeout: 10000 });
await subRow.getByRole('button', { name: /删除二级分类/ }).click();
confirm = page.locator('.modal.modal-sm');
await confirm.getByRole('heading', { name: '删除二级分类' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/config\/lesson-subcategories\/\d+$/.test(p)),
  confirm.getByRole('button', { name: '确认删除' }).click(),
]);
await confirm.waitFor({ state: 'hidden', timeout: 10000 });
await subRow.waitFor({ state: 'detached', timeout: 10000 });
await page.getByRole('tab', { name: '一级模块领域', exact: true }).click();
hwRow = panel.locator('tbody tr', { hasText: '硬件设计' });
await hwRow.waitFor({ timeout: 10000 });
await page.waitForFunction(
  () => {
    const row = Array.from(document.querySelectorAll('.lessons-config-panel tbody tr')).find((tr) => tr.textContent?.includes('硬件设计'));
    const btn = row?.querySelector('button.row-action-danger');
    return Boolean(btn) && !btn.disabled;
  },
  null,
  { timeout: 10000 },
);
await hwRow.getByRole('button', { name: /删除一级模块领域/ }).click();
confirm = page.locator('.modal.modal-sm');
await confirm.getByRole('heading', { name: '删除一级模块领域' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/config\/lesson-domains\/\d+$/.test(p)),
  confirm.getByRole('button', { name: '确认删除' }).click(),
]);
await confirm.waitFor({ state: 'hidden', timeout: 10000 });
await hwRow.waitFor({ state: 'detached', timeout: 10000 });

// 标签：新增未使用标签可删除；已被材料使用的「复盘模板」可停用（不删除）
await page.getByRole('tab', { name: '标签选项', exact: true }).click();
await panel.locator('tbody tr', { hasText: 'EMC' }).waitFor({ timeout: 10000 });
await panel.getByRole('button', { name: '新增标签选项' }).click();
dialog = page.getByRole('dialog');
await dialog.locator('#lesson-config-form input.input').first().fill('临时标签');
await Promise.all([
  waitApi('POST', (p) => p === '/api/config/lesson-tags'),
  dialog.getByRole('button', { name: '创建标签选项' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
const tempTagRow = panel.locator('tbody tr', { hasText: '临时标签' });
await tempTagRow.waitFor({ timeout: 10000 });
await tempTagRow.getByRole('button', { name: /删除标签选项/ }).click();
confirm = page.locator('.modal.modal-sm');
await confirm.getByRole('heading', { name: '删除标签选项' }).waitFor({ timeout: 10000 });
await Promise.all([
  waitApi('DELETE', (p) => /^\/api\/config\/lesson-tags\/\d+$/.test(p)),
  confirm.getByRole('button', { name: '确认删除' }).click(),
]);
await confirm.waitFor({ state: 'hidden', timeout: 10000 });
await tempTagRow.waitFor({ state: 'detached', timeout: 10000 });

const reviewTagRow = panel.locator('tbody tr', { hasText: '复盘模板' });
await reviewTagRow.waitFor({ timeout: 10000 });
assert(await reviewTagRow.getByRole('button', { name: /删除标签选项/ }).isDisabled(), '已被材料使用的标签删除按钮应禁用');
await reviewTagRow.getByRole('button', { name: /编辑标签选项/ }).click();
dialog = page.getByRole('dialog');
await dialog.locator('#lesson-config-form input[type="checkbox"]').uncheck();
await Promise.all([
  waitApi('PUT', (p) => /^\/api\/config\/lesson-tags\/\d+$/.test(p)),
  dialog.getByRole('button', { name: '保存修改' }).click(),
]);
await dialog.waitFor({ state: 'hidden', timeout: 10000 });
await page.waitForFunction(
  () => {
    const row = Array.from(document.querySelectorAll('.lessons-config-panel tbody tr')).find((tr) => tr.textContent?.includes('复盘模板'));
    return Boolean(row) && row.textContent.includes('已停用');
  },
  null,
  { timeout: 10000 },
);
console.log('[ok] 配置项停用 / 删除与引用保护：未使用项可删除，被引用项删除按钮禁用，停用后保留历史材料名称');

// 配置变更同步到上传下拉与常用标签
await page.goto(`${base}/lessons`, { waitUntil: 'networkidle' });
await waitLessonRowCount(3);
dialog = await openUploadDialog();
await page.waitForTimeout(300);
const finalTypeOptions = await dialog.locator('#lesson-form select').nth(0).locator('option').allTextContents();
assert(finalTypeOptions.some((text) => text.includes('知识分享')) && finalTypeOptions.some((text) => text.includes('经验教训')), '剩余内容分类应保留内置两项');
assert(!finalTypeOptions.some((text) => text.includes('最佳实践')), '已删除的内容分类不应再出现在上传下拉中');
const finalDomainOptions = await dialog.locator('#lesson-form select').nth(1).locator('option').allTextContents();
assert(!finalDomainOptions.some((text) => text.includes('硬件设计')), '已删除的一级模块领域不应再出现在上传下拉中');
assert((await dialog.getByRole('button', { name: '常用标签 EMC', exact: true }).count()) === 1, '启用的常用标签仍应出现在上传表单中');
assert((await dialog.getByRole('button', { name: '常用标签 复盘模板', exact: true }).count()) === 0, '已停用的标签不应再出现在常用标签选项中');
await dialog.getByRole('button', { name: '取消', exact: true }).click();
await dialog.waitFor({ state: 'hidden', timeout: 10000 });

// 历史材料仍保留已停用标签
const finalM1Row = page.locator('.lessons-table tbody tr', { hasText: '（修订）' });
await finalM1Row.waitFor({ timeout: 10000 });
assert((await finalM1Row.textContent()).includes('复盘模板'), '历史材料行应保留已停用标签');
await finalM1Row.locator('.lesson-title-btn').click();
detail = page.locator('.modal.modal-xl');
await detail.locator('.lesson-detail-content').waitFor({ timeout: 10000 });
assert((await detail.locator('.lesson-detail-tags').textContent()).includes('复盘模板'), '历史材料详情应保留已停用标签');
await detail.locator('.modal-close').click();
await detail.waitFor({ state: 'hidden', timeout: 10000 });
console.log('[ok] 经验教训配置同步到上传下拉与常用标签，历史材料保留已停用标签名称');

const realErrors = errors.filter((text) => !text.includes('favicon'));
assert(realErrors.length === 0, `浏览器控制台出现错误：${realErrors.join(' | ')}`);
console.log('Round 13 E2E: ALL PASSED');
await browser.close();
