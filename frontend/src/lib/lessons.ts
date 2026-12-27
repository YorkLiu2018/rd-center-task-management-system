/** 经验教训：分类配色、标签选择与输入校验辅助（与后端 LessonService 的限制保持一致）。 */

export const LESSON_KNOWLEDGE = 'knowledge';
export const LESSON_EXPERIENCE = 'experience';
export const MAX_LESSON_TAGS = 10;
export const MAX_LESSON_TAG_LENGTH = 24;

export type LessonTypeTone = 'knowledge' | 'experience' | 'custom';

const CUSTOM_TYPE_COLORS = ['#2563a6', '#7c3a8d', '#9a6b16', '#2f6f4f', '#a33b5c', '#5f7480'];

export const LESSON_TYPE_COLORS: Record<string, string> = {
  [LESSON_KNOWLEDGE]: '#1b6b63',
  [LESSON_EXPERIENCE]: '#b45309',
};

export const LESSON_DOMAIN_COLORS = ['#1f6f78', '#b45309', '#375a9e', '#7a3f8f', '#4d7c0f', '#a33b5c', '#5f7480'];

export function lessonTypeTone(code: string): LessonTypeTone {
  if (code === LESSON_KNOWLEDGE) return 'knowledge';
  if (code === LESSON_EXPERIENCE) return 'experience';
  return 'custom';
}

/** 按内容分类编码固定取色：知识分享 / 经验教训使用品牌语义色，自定义分类按编码稳定映射到备用色板。 */
export function lessonTypeColor(code: string): string {
  const fixed = LESSON_TYPE_COLORS[code];
  if (fixed) return fixed;
  let hash = 0;
  for (let i = 0; i < code.length; i += 1) hash = (hash * 31 + code.charCodeAt(i)) % 9973;
  return CUSTOM_TYPE_COLORS[hash % CUSTOM_TYPE_COLORS.length];
}

export function lessonDomainColor(index: number): string {
  return LESSON_DOMAIN_COLORS[index % LESSON_DOMAIN_COLORS.length];
}

export function normalizeLessonTag(raw: string): string {
  // 去除控制字符并裁剪首尾空白
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

export type AppendLessonTagError = 'empty' | 'too_long' | 'duplicate' | 'limit';

/** 追加个性标签：空标签、过长、重复（忽略大小写）与数量上限均返回错误码且不改变原数组。 */
export function appendLessonTag(
  current: string[],
  raw: string,
): { tags: string[]; error: AppendLessonTagError | null } {
  const cleaned = normalizeLessonTag(raw);
  if (!cleaned) return { tags: current, error: 'empty' };
  if (cleaned.length > MAX_LESSON_TAG_LENGTH) return { tags: current, error: 'too_long' };
  if (current.some((tag) => tag.toLowerCase() === cleaned.toLowerCase())) {
    return { tags: current, error: 'duplicate' };
  }
  if (current.length >= MAX_LESSON_TAGS) return { tags: current, error: 'limit' };
  return { tags: [...current, cleaned], error: null };
}

/** 点选 / 取消常用标签；已达上限时忽略新增。 */
export function toggleLessonTag(current: string[], tag: string): string[] {
  const lower = tag.trim().toLowerCase();
  if (!lower) return current;
  if (current.some((item) => item.toLowerCase() === lower)) {
    return current.filter((item) => item.toLowerCase() !== lower);
  }
  if (current.length >= MAX_LESSON_TAGS) return current;
  return [...current, tag.trim()];
}

export function removeLessonTag(current: string[], tag: string): string[] {
  const lower = tag.toLowerCase();
  return current.filter((item) => item.toLowerCase() !== lower);
}
