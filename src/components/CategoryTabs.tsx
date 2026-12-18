import { TEXT_PLAN_IDS, type TextPlanId } from '../types/models';

interface CategoryTabsProps {
  activePlan: TextPlanId;
  onPlanChange: (plan: TextPlanId) => void;
}

export default function CategoryTabs({
  activePlan,
  onPlanChange,
}: CategoryTabsProps) {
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
          {plan}
        </button>
      ))}
    </div>
  );
}
