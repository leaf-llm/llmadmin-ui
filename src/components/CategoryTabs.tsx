import { useTranslation } from 'react-i18next';
import {
  TEXT_PLAN_IDS,
  TEXT_PLAN_LABEL_KEYS,
  type TextPlanId,
} from '../types/models';

interface CategoryTabsProps {
  activePlan: TextPlanId;
  onPlanChange: (plan: TextPlanId) => void;
}

export default function CategoryTabs({
  activePlan,
  onPlanChange,
}: CategoryTabsProps) {
  const { t } = useTranslation();
  return (
    <div className="category-tabs" role="tablist">
      {TEXT_PLAN_IDS.map((plan) => (
        <button
          key={plan}
          type="button"
          role="tab"
          aria-selected={activePlan === plan}
          className={`category-tab ${activePlan === plan ? 'active' : ''}`}
          onClick={() => onPlanChange(plan)}
        >
          {t(`common.${TEXT_PLAN_LABEL_KEYS[plan]}`)}
        </button>
      ))}
    </div>
  );
}
