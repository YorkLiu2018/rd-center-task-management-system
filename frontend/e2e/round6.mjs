/**
 * 第六轮端到端验收：登录页精简、联系我们版本信息、任务 / 会议 / 待办富文本编辑与附件上传下载删除。
 * 前置：使用独立演示库启动 API（默认 BASE_URL=http://localhost:5082），不要对生产/开发业务库运行。
 * 运行：cd frontend && BASE_URL=http://localhost:5082 node e2e/round6.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.BASE_URL || 'http://localhost:5082';
const chromePath = process.env.CHROME_PATH || 'D:/TOOLS/chrome-win/chrome.exe';
const outDir = path.resolve(__dirname, '../../docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdcenter-r6-'));
const taskFile = path.join(tempDir, '验收说明.txt');
const taskExtraFile = path.join(tempDir, '补充材料.txt');
const meetingFile = path.join(tempDir, '会议材料.txt');
const todoFile = path.join(tempDir, '待办清单.md');
fs.writeFileSync(taskFile, '第六轮任务附件验收内容\n', 'utf8');
fs.writeFileSync(taskExtraFile, '补充材料验收内容\n', 'utf8');
fs.writeFileSync(meetingFile, '第六轮会议附件验收内容\n', 'utf8');
fs.writeFileSync(todoFile, '# 第六轮待办附件验收\n', 'utf8');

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

async function typeRichText(editor, segments) {
  await editor.click();
  for (const seg of segments) {
    if (seg.command) {
      const label = seg.command;
      await editor.locator('xpath=..').getByRole('button', { name: label, exact: true }).click();
      continue;
    }
    if (seg.enter) {
      await page.keyboard.press('Enter');
      continue;
    }
    await page.keyboard.type(seg.text, { delay: 5 });
  }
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

// 1) 登录页精简：移除多余文案
await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
await page.locator('.login-card').waitFor({ timeout: 10000 });
const loginText = await page.locator('.login-page').innerText();
assert(!loginText.includes('每天站会'), '登录页不应再显示「每天站会，按人过进展」');
assert(!(await page.locator('.poster-lead').count()), '登录页不应再渲染 poster-lead 文案');
await shot('46-login-clean.png');
await shot('01-login.png');
console.log('[ok] 登录页已去除多余文案');

// 登录管理员
await login('admin', '林知远');

// 2) 联系我们：关于本系统展示当前版本信息
await page.goto(`${base}/contact`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '联系我们', exact: true }).waitFor();
const contactCard = page.locator('.contact-card', { hasText: '关于本系统' });
await contactCard.waitFor();
const versionText = await contactCard.locator('.contact-version').innerText();
const versionFile = fs.readFileSync(path.resolve(__dirname, '../../VERSION'), 'utf8').trim();
assert(versionText.includes(`v${versionFile}`), `版本信息应展示 v${versionFile}，实际：${versionText}`);
assert(versionText.includes('当前版本'), '版本信息应包含「当前版本」');
await shot('47-contact-version.png');
await shot('29-contact.png');
console.log(`[ok] 联系我们展示当前版本 v${versionFile}`);

// 3) 任务管理：富文本新建 + 待上传附件 -> 创建 -> 详情渲染 / 附件下载 / 编辑时上传与删除
await page.goto(`${base}/tasks`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '任务管理', exact: true }).waitFor();
await page.getByRole('button', { name: '新建任务', exact: true }).click();
const taskForm = page.locator('#task-form');
await taskForm.waitFor({ timeout: 10000 });
await taskForm.getByPlaceholder('例如：敏捷看板个人视图联调').fill('富文本与附件验收任务');
const taskEditor = taskForm.locator('.rich-editor-content').first();
assert(await taskEditor.getAttribute('aria-label') === '任务描述', '任务描述应使用富文本编辑器');
await typeRichText(taskEditor, [
  { text: '目标：' },
  { command: '加粗' },
  { text: '加粗重点' },
  { command: '加粗' },
  { text: ' 结束' },
  { enter: true },
  { command: '无序列表' },
  { text: '条目一' },
  { enter: true },
  { text: '条目二' },
]);
await taskForm.locator('input[type=file]').setInputFiles(taskFile);
await page.getByText('验收说明.txt').waitFor({ timeout: 5000 });
await page.getByRole('button', { name: '创建任务', exact: true }).click();
await page.getByText(/任务已创建并上传 1 个附件|任务已创建/).first().waitFor({ timeout: 15000 });
await waitToastsGone();
await page.waitForTimeout(700);

const taskRow = page.locator('tr.task-row', { hasText: '富文本与附件验收任务' });
await taskRow.waitFor({ timeout: 15000 });
await taskRow.locator('.task-title-link').click();
const detail = page.locator('.modal', { hasText: '富文本与附件验收任务' });
await detail.waitFor({ timeout: 10000 });
await detail.locator('.rich-text-content').waitFor({ timeout: 10000 });
const detailHtml = await detail.locator('.rich-text-content').innerHTML();
assert(/<(b|strong)[ >]/i.test(detailHtml), `任务详情应渲染加粗富文本，实际：${detailHtml}`);
assert((await detail.locator('.rich-text-content li').count()) >= 2, '任务详情应渲染无序列表条目');
const attachmentLink = detail.locator('.attachment-link', { hasText: '验收说明.txt' });
await attachmentLink.waitFor({ timeout: 10000 });
const [download] = await Promise.all([page.waitForEvent('download'), attachmentLink.click()]);
assert(download.suggestedFilename() === '验收说明.txt', '下载文件名应为原文件名');
const downloadedPath = await download.path();
assert(fs.readFileSync(downloadedPath, 'utf8').includes('第六轮任务附件验收内容'), '下载内容应与上传文件一致');
await shot('48-task-rich-attachment.png');
await waitToastsGone();

// 编辑任务：上传追加附件并删除
await detail.getByRole('button', { name: '编辑任务', exact: true }).click();
const editTaskForm = page.locator('#task-form');
await editTaskForm.waitFor({ timeout: 10000 });
await editTaskForm.locator('.attachment-manager input[type=file]').setInputFiles(taskExtraFile);
await page.getByText('已上传 1 个附件').waitFor({ timeout: 10000 });
await editTaskForm.locator('.attachment-link', { hasText: '补充材料.txt' }).waitFor({ timeout: 10000 });
const extraItem = editTaskForm.locator('.attachment-link-item', { hasText: '补充材料.txt' });
await extraItem.locator('.attachment-link-remove').click();
await page.getByRole('dialog').getByRole('button', { name: '确认删除', exact: true }).click();
await page.getByText('附件已删除').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);
assert((await editTaskForm.locator('.attachment-link', { hasText: '补充材料.txt' }).count()) === 0, '删除后附件不应再显示');
await page.getByRole('button', { name: '保存修改', exact: true }).click();
await waitToastsGone();
await page.waitForTimeout(500);
console.log('[ok] 任务富文本创建 / 详情渲染 / 附件上传、下载、删除');

// 4) 会议纪要：富文本 + 待上传附件创建 -> 添加待办（富文本 + 附件）
await page.goto(`${base}/meetings`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: '会议纪要', exact: true }).waitFor();
await page.getByRole('button', { name: '新建会议', exact: true }).first().click();
const meetingForm = page.locator('#meeting-form');
await meetingForm.waitFor({ timeout: 10000 });
await meetingForm.getByPlaceholder('例如：软件开发部周例会').fill('富文本与附件验收会议');
const meetingEditors = meetingForm.locator('.rich-editor-content');
assert((await meetingEditors.count()) === 2, '会议内容与决议应使用富文本编辑器');
await typeRichText(meetingEditors.nth(0), [
  { command: '加粗' },
  { text: '会议要点' },
  { command: '加粗' },
  { text: '：讨论进展与风险' },
]);
await typeRichText(meetingEditors.nth(1), [{ text: '决议：按计划推进' }]);
await meetingForm.locator('input[type=file]').setInputFiles(meetingFile);
await page.getByText('会议材料.txt').waitFor({ timeout: 5000 });
await page.getByRole('button', { name: '创建会议', exact: true }).click();
await page.getByText(/会议纪要已创建并上传 1 个附件|会议纪要已创建/).first().waitFor({ timeout: 15000 });
await waitToastsGone();

// 创建会议后自动打开「添加会议待办」
const todoForm = page.locator('#meeting-todo-create-form');
await todoForm.waitFor({ timeout: 12000 });
await todoForm.getByPlaceholder('例如：整理迭代验收演示脚本').fill('富文本与附件验收待办');
const todoEditor = todoForm.locator('.rich-editor-content').first();
await typeRichText(todoEditor, [{ command: '加粗' }, { text: '待办重点' }, { command: '加粗' }, { text: '：完成验收' }]);
await todoForm.locator('input[type=file]').setInputFiles(todoFile);
await page.getByText('待办清单.md').waitFor({ timeout: 5000 });
await todoForm.locator('.todo-member-option', { hasText: '陈思远' }).first().click();
await page.getByRole('button', { name: '创建待办（1 人）', exact: true }).click();
await page.getByText(/已为 1 名成员创建待办/).first().waitFor({ timeout: 15000 });
await waitToastsGone();
await page.waitForTimeout(900);

const meetingCard = page.locator('.meeting-card', { hasText: '富文本与附件验收会议' });
await meetingCard.waitFor({ timeout: 15000 });
const meetingBodyHtml = await meetingCard.locator('.meeting-card-body').innerHTML();
assert(/<(b|strong)[ >]/i.test(meetingBodyHtml), `会议内容应渲染加粗富文本，实际：${meetingBodyHtml}`);
assert(meetingBodyHtml.includes('按计划推进'), '会议决议应显示');
await meetingCard.locator('.meeting-card-attachments .attachment-link', { hasText: '会议材料.txt' }).waitFor({ timeout: 10000 });
const todoRow = meetingCard.locator('.meeting-todo-row', { hasText: '富文本与附件验收待办' });
await todoRow.waitFor({ timeout: 10000 });
const todoHtml = await todoRow.locator('.rich-text-content').innerHTML();
assert(/<(b|strong)[ >]/i.test(todoHtml), `待办说明应渲染加粗富文本，实际：${todoHtml}`);
const todoAttachment = todoRow.locator('.attachment-link', { hasText: '待办清单.md' });
await todoAttachment.waitFor({ timeout: 10000 });
const [todoDownload] = await Promise.all([page.waitForEvent('download'), todoAttachment.click()]);
assert(todoDownload.suggestedFilename() === '待办清单.md', '待办附件下载文件名应正确');
assert(fs.readFileSync(await todoDownload.path(), 'utf8').includes('第六轮待办附件验收'), '待办附件下载内容应一致');
await meetingCard.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await shot('49-meeting-rich-attachment.png');
await shot('50-todo-attachment.png');
console.log('[ok] 会议纪要与待办富文本创建 / 附件上传、下载');

// 5) 英文界面：确认新增附件 / 版本文案已翻译且不产生控制台错误
await page.locator('.lang-switch').click();
await page.waitForTimeout(500);
assert((await meetingCard.innerText()).includes('Attachments'), '英文界面应显示 Attachments');
await page.locator('.lang-switch').click();
await page.waitForTimeout(300);

assert(errors.length === 0, `浏览器控制台不应有错误：${errors.join(' | ')}`);
await browser.close();
fs.rmSync(tempDir, { recursive: true, force: true });
console.log('round6 e2e passed');
