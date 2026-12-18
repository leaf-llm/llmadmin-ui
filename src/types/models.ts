export type ModelCategory = 'text';

export const TEXT_PLAN_IDS = ['1', '2', '3'] as const;

export type TextPlanId = (typeof TEXT_PLAN_IDS)[number];

export const TEXT_PLAN_LABEL_KEYS: Record<TextPlanId, string> = {
  '1': 'routingPlan1',
  '2': 'routingPlan2',
  '3': 'routingPlan3',
};

export const MODEL_CATEGORIES: ModelCategory[] = ['text'];

export const VISIBLE_CATEGORIES: ModelCategory[] = ['text'];

export const CATEGORY_LABELS: Record<ModelCategory, string> = {
  text: '文本',
};
