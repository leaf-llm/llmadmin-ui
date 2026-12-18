export type ModelCategory = 'text';

export const TEXT_PLAN_IDS = ['1', '2', '3'] as const;

export type TextPlanId = (typeof TEXT_PLAN_IDS)[number];

export const MODEL_CATEGORIES: ModelCategory[] = ['text'];

export const VISIBLE_CATEGORIES: ModelCategory[] = ['text'];

export const CATEGORY_LABELS: Record<ModelCategory, string> = {
  text: '文本',
};
