import type { FeedbackCategory, FeedbackStatus } from '../api/types';
import { translate } from '../i18n';

export const FEEDBACK_CATEGORIES: FeedbackCategory[] = ['issue', 'suggestion', 'other'];
export const FEEDBACK_STATUSES: FeedbackStatus[] = ['pending', 'in_progress', 'resolved'];

export function categoryLabel(category: FeedbackCategory | string | null | undefined): string {
  switch (category) {
    case 'issue':
      return translate('问题反馈');
    case 'suggestion':
      return translate('改进建议');
    case 'other':
      return translate('其他');
    default:
      return translate('其他');
  }
}

export function feedbackStatusLabel(status: FeedbackStatus | string | null | undefined): string {
  switch (status) {
    case 'pending':
      return translate('待处理');
    case 'in_progress':
      return translate('处理中');
    case 'resolved':
      return translate('已解决');
    default:
      return status ?? '';
  }
}
