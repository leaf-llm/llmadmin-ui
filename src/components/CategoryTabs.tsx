import { useTranslation } from 'react-i18next';
import { TEXT_PLAN_IDS, type TextPlanId } from '../types/models';

const PLAN_KEYS: Record<TextPlanId, string> = {
  '1': 'routingPlan1',
  '2': 'routingPlan2',
  '3': 'routingPlan3',
};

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
          {t(`common.${PLAN_KEYS[plan]}`)}
        </button>
      ))}
    </div>
  );
}
