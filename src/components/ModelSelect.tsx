import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

type ModelSelectProps = {
  value: string;
  options: string[];
  disabled?: boolean;
  placeholder: string;
  onChange: (value: string) => void;
  className?: string;
};

const CUSTOM_VALUE = '__custom_model__';

/**
 * Native select for provider models so it looks and behaves consistently with
 * the provider select. Users can still enter a custom model via the last
 * option when the provider's /models list is unavailable or incomplete.
 */
export default function ModelSelect({
  value,
  options,
  disabled,
  placeholder,
  onChange,
  className,
}: ModelSelectProps) {
  const { t } = useTranslation();
  const [manual, setManual] = useState(false);

  const modelOptions = useMemo(() => {
    const list = [...options];
    if (value && !list.includes(value)) list.unshift(value);
    return list;
  }, [options, value]);

  if (manual) {
    return (
      <input
        className={`input${className ? ` ${className}` : ''}`}
        autoFocus
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (!value.trim()) setManual(false);
        }}
      />
    );
  }

  return (
    <select
      className={`input${className ? ` ${className}` : ''}`}
      value={modelOptions.includes(value) ? value : ''}
      disabled={disabled}
      onChange={(e) => {
        if (e.target.value === CUSTOM_VALUE) {
          setManual(true);
          if (value) onChange('');
          return;
        }
        onChange(e.target.value);
      }}
    >
      <option value="">{placeholder}</option>
      {modelOptions.map((model) => (
        <option key={model} value={model}>
          {model}
        </option>
      ))}
      {!disabled ? (
        <option value={CUSTOM_VALUE}>
          {t('common.smartRoutingCustomModel')}
        </option>
      ) : null}
    </select>
  );
}
