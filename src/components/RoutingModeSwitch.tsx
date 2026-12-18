import React from 'react';
import { useTranslation } from 'react-i18next';

type RoutingModeSwitchProps = {
  mode: 'custom' | 'smart';
  onChange: (mode: 'custom' | 'smart') => void;
};

export default function RoutingModeSwitch({
  mode,
  onChange,
}: RoutingModeSwitchProps) {
  const { t } = useTranslation();
  return (
    <div className="routing-mode-switch">
      <div className="routing-mode-row">
        <div className="routing-mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'smart'}
            className={`routing-mode-tab${mode === 'smart' ? ' is-active' : ''}`}
            onClick={() => onChange('smart')}
          >
            {t('common.smartRouting')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'custom'}
            className={`routing-mode-tab${mode === 'custom' ? ' is-active' : ''}`}
            onClick={() => onChange('custom')}
          >
            {t('common.customRouting')}
          </button>
        </div>
      </div>
    </div>
  );
}
