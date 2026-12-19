/** 登录页每日跑马灯寄语：30 条不同的激励文案，按日期确定性地每天切换一条（30 天一轮回）。 */
export const DAILY_QUOTES: string[] = [
  '把今天的进展，摆到桌面上。',
  '每一次专注，都在为明天积蓄力量。',
  '先完成，再完美；先行动，再调整。',
  '把复杂的事情做简单，把简单的事情做扎实。',
  '今天的坚持，是明天从容的底气。',
  '把时间花在重要的事上，让努力看得见。',
  '一步一步走，路会在脚下延伸。',
  '认真对待每一件小事，它们会拼成大事。',
  '与其等待灵感，不如开始行动。',
  '把问题摆出来，答案就有了方向。',
  '好的团队，让每个人的努力都被看见。',
  '每天进步一点点，时间会给你答案。',
  '专注当下，把手头的事做到最好。',
  '困难不是终点，而是成长的起点。',
  '让今天的自己，比昨天更专业一点。',
  '清晰的目标，是高效工作的第一步。',
  '把承诺变成结果，把想法变成行动。',
  '不怕慢，只怕停；持续向前就是进步。',
  '把每一次复盘，变成下一次的捷径。',
  '认真生活，努力工作，保持热爱。',
  '每一次沟通，都让协作更进一步。',
  '相信积累的力量，厚积而薄发。',
  '把挑战当作机会，把压力变成动力。',
  '今天的努力，是未来惊喜的伏笔。',
  '先想清楚，再做到位，最后做出彩。',
  '心中有目标，脚下有方向，行动有力量。',
  '保持好奇，持续学习，不断更新自己。',
  '把细节做好，结果自然不会差。',
  '每一次按时交付，都是信任的积累。',
  '愿你今天的每一分投入，都闪闪发光。',
];

/** 登录页副标题短句：30 条更简短的正能量文字，与主标题同样按日期每天轮换（30 天一轮回）。 */
export const DAILY_SHORT_QUOTES: string[] = [
  '今天也要元气满满。',
  '保持热爱，奔赴山海。',
  '眼里有光，脚下有路。',
  '慢慢来，比较快。',
  '你比想象中更优秀。',
  '每一天都值得全力以赴。',
  '心有热爱，自有光芒。',
  '向前走，别回头。',
  '认真生活的人最酷。',
  '专注当下，未来可期。',
  '相信努力的意义。',
  '你的坚持终将美好。',
  '保持节奏，稳步向前。',
  '把日子过成自己喜欢的模样。',
  '微光成炬，向阳而生。',
  '行动是治愈焦虑的良药。',
  '做难而正确的事。',
  '今天的你也很棒。',
  '心向远方，步履不停。',
  '每一份努力都算数。',
  '保持好奇，保持热爱。',
  '允许一切发生，然后向前。',
  '越努力，越幸运。',
  '把平凡的日子过得滚烫。',
  '别急，好运正在路上。',
  '你只管努力，剩下的交给时间。',
  '点亮自己，也温暖别人。',
  '带着微笑出发。',
  '愿你所求皆如愿。',
  '今天，又是崭新的一天。',
];

/** 根据 YYYY-MM-DD 日期字符串返回当日寄语索引（UTC 日序号取模，同一天所有时区/刷新结果一致）。 */
export function getDailyQuoteIndex(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const utcMs = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : Date.UTC(1970, 0, 1);
  const dayNumber = Math.floor(utcMs / 86_400_000);
  return ((dayNumber % DAILY_QUOTES.length) + DAILY_QUOTES.length) % DAILY_QUOTES.length;
}

export function getDailyQuote(dateStr: string): string {
  return DAILY_QUOTES[getDailyQuoteIndex(dateStr)];
}

export function getDailyShortQuote(dateStr: string): string {
  return DAILY_SHORT_QUOTES[getDailyShortQuoteIndex(dateStr)];
}

export function getDailyShortQuoteIndex(dateStr: string): number {
  return getDailyQuoteIndex(dateStr) % DAILY_SHORT_QUOTES.length;
}
