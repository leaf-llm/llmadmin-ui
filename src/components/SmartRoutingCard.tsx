import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getProviderModels } from '../api/adminClient';
import {
  getSmartRouting,
  saveSmartRouting,
  type ProviderSummary,
  type SmartRoutingConfig,
  type SmartRoutingModelRef,
  type SmartRoutingRole,
} from '../lib/configStore';
import { getProviderDisplayName } from '../lib/providerDisplay';
import RoutingModeSwitch from './RoutingModeSwitch';
import InfoIcon from './InfoIcon';
import ModelSelect from './ModelSelect';

type RoleName = 'design' | 'implement';

type SmartRoutingCardProps = {
  providers: ProviderSummary[];
  routingMode: 'custom' | 'smart';
  onRoutingModeChange: (mode: 'custom' | 'smart') => void;
  onNotify?: (notification: {
    message: string;
    type: 'error' | 'notice';
  }) => void;
};

function providerKey(provider: string, configId?: string): string {
  return `${provider}::${configId ?? ''}`;
}

function toRoleRefs(
  value: SmartRoutingRole | undefined
): SmartRoutingModelRef[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((ref) => ({ ...ref }));
}

function emptyModelRef(): SmartRoutingModelRef {
  return { provider: '', configId: '', model: '' };
}

function normalizeRoleRefsForEditing(
  value: SmartRoutingRole | undefined
): SmartRoutingModelRef[] {
  const refs = toRoleRefs(value);
  return refs.length > 0 ? refs : [emptyModelRef()];
}

function getRoleRefs(
  config: SmartRoutingConfig,
  role: RoleName
): SmartRoutingModelRef[] {
  const refs = toRoleRefs(config.roles?.[role]);
  return refs.length > 0 ? refs : [emptyModelRef()];
}

function getClassifierRef(config: SmartRoutingConfig): SmartRoutingModelRef {
  const refs = toRoleRefs(config.roles?.classifier);
  return refs[0] ?? emptyModelRef();
}

export default function SmartRoutingCard({
  providers,
  routingMode,
  onRoutingModeChange,
  onNotify,
}: SmartRoutingCardProps) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<SmartRoutingConfig>({
    enabled: false,
    roles: {
      design: [emptyModelRef()],
      implement: [emptyModelRef()],
    },
    guidance: { lazyPlan: true, injectPlan: true },
    defaultMode: 'legacy',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [modelOptions, setModelOptions] = useState<Record<string, string[]>>(
    {}
  );
  const [fetchingKey, setFetchingKey] = useState<string | null>(null);

  const connectedProviders = useMemo(
    () => providers.filter((p) => p.status === 'connected'),
    [providers]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const smart = await getSmartRouting('text');
        if (cancelled) return;
        if (smart) {
          setConfig({
            enabled: smart.enabled === true,
            roles: {
              ...(smart.roles ?? {}),
              design: normalizeRoleRefsForEditing(smart.roles?.design),
              implement: normalizeRoleRefsForEditing(smart.roles?.implement),
            },
            virtualModels: smart.virtualModels,
            defaultMode: smart.defaultMode ?? 'legacy',
            guidance: {
              lazyPlan: smart.guidance?.lazyPlan ?? true,
              injectPlan: smart.guidance?.injectPlan ?? true,
              maxPlanTokens: smart.guidance?.maxPlanTokens,
              maxDesignCallsPerSession:
                smart.guidance?.maxDesignCallsPerSession ?? 5,
              maxDesignCallsPerRequest:
                smart.guidance?.maxDesignCallsPerRequest,
              escalateAfterFailures:
                smart.guidance?.escalateAfterFailures ?? 2,
              failurePatterns: smart.guidance?.failurePatterns,
            },
            session: smart.session,
            budget: smart.budget,
            modelPricing: smart.modelPricing,
          });
        }
      } catch (e: any) {
        onNotify?.({
          message: e?.message ?? String(e),
          type: 'error',
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onNotify]);

  const loadModels = async (provider: string, configId?: string) => {
    const key = providerKey(provider, configId);
    if (modelOptions[key] || fetchingKey === key) return;
    setFetchingKey(key);
    try {
      const result = await getProviderModels(provider as any, configId ?? '');
      const ids = (result.data || [])
        .map((m: any) => String(m.id || m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
      setModelOptions((prev) => ({ ...prev, [key]: ids }));
    } catch {
      setModelOptions((prev) => ({ ...prev, [key]: [] }));
    } finally {
      setFetchingKey((current) => (current === key ? null : current));
    }
  };

  useEffect(() => {
    const refs = [
      ...getRoleRefs(config, 'design'),
      ...getRoleRefs(config, 'implement'),
      ...toRoleRefs(config.roles?.classifier),
    ];
    for (const ref of refs) {
      if (ref.provider) {
        void loadModels(ref.provider, ref.configId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.roles]);

  const updateRoleRefs = (
    role: RoleName,
    refs: SmartRoutingModelRef[]
  ) => {
    setConfig((prev) => ({
      ...prev,
      roles: {
        ...(prev.roles ?? {}),
        [role]: refs,
      },
    }));
  };

  const updateRoleRef = (
    role: RoleName,
    index: number,
    patch: Partial<SmartRoutingModelRef>
  ) => {
    const current = getRoleRefs(config, role);
    const refs =
      current.length > 0 ? current : [emptyModelRef()];
    updateRoleRefs(
      role,
      refs.map((ref, i) => (i === index ? { ...ref, ...patch } : ref))
    );
  };

  const handleProviderChange = (
    role: RoleName,
    index: number,
    key: string
  ) => {
    const selected = connectedProviders.find(
      (p) => providerKey(p.provider, p.configId ?? p.provider) === key
    );
    if (!selected) {
      updateRoleRef(role, index, { provider: '', configId: '', model: '' });
      return;
    }
    updateRoleRef(role, index, {
      provider: selected.provider,
      configId: selected.configId,
      model: '',
    });
    void loadModels(selected.provider, selected.configId);
  };

  const addRoleRef = (role: RoleName) => {
    const refs = getRoleRefs(config, role);
    updateRoleRefs(role, [...refs, emptyModelRef()]);
  };

  const removeRoleRef = (role: RoleName, index: number) => {
    const refs = getRoleRefs(config, role).filter((_, i) => i !== index);
    updateRoleRefs(role, refs);
  };

  const designRefs = getRoleRefs(config, 'design');
  const implementRefs = getRoleRefs(config, 'implement');
  const designRef = designRefs[0];
  const implementRef = implementRefs[0];
  const classifierRef = getClassifierRef(config);
  const classifierKey = classifierRef.provider
    ? providerKey(classifierRef.provider, classifierRef.configId ?? classifierRef.provider)
    : '';
  const classifierOptions = classifierKey
    ? modelOptions[classifierKey] ?? []
    : [];

  const updateClassifier = (patch: Partial<SmartRoutingModelRef>) => {
    setConfig((prev) => {
      const current = getClassifierRef(prev);
      const next = { ...current, ...patch };
      return {
        ...prev,
        roles: {
          ...(prev.roles ?? {}),
          classifier:
            next.provider || next.model ? next : (undefined as any),
        },
      };
    });
  };

  const handleClassifierProviderChange = (key: string) => {
    const selected = connectedProviders.find(
      (p) => providerKey(p.provider, p.configId ?? p.provider) === key
    );
    if (!selected) {
      updateClassifier({ provider: '', configId: '', model: '' });
      return;
    }
    updateClassifier({
      provider: selected.provider,
      configId: selected.configId,
      model: '',
    });
    void loadModels(selected.provider, selected.configId);
  };

  const sameModelWarning = useMemo(() => {
    if (!designRef?.model || !implementRef?.model) return false;
    return (
      designRef.provider === implementRef.provider &&
      (designRef.configId ?? '') === (implementRef.configId ?? '') &&
      designRef.model === implementRef.model
    );
  }, [designRef, implementRef]);

  const hasInvalidRefs = (refs: SmartRoutingModelRef[]) =>
    refs.length === 0 || refs.some((ref) => !ref.provider || !ref.model);

  const handleSave = async () => {
    if (
      hasInvalidRefs(designRefs) ||
      hasInvalidRefs(implementRefs)
    ) {
      onNotify?.({
        message: t('common.smartRoutingRequired'),
        type: 'error',
      });
      return;
    }

    setSaving(true);
    try {
      const nextConfig: SmartRoutingConfig = {
        ...config,
        enabled: true,
        defaultMode: 'smart',
        roles: {
          ...(config.roles ?? {}),
          // Keep a single-model role as the legacy object shape; use an
          // ordered array only when fallback models are actually configured.
          design: designRefs.length === 1 ? designRefs[0] : designRefs,
          implement:
            implementRefs.length === 1 ? implementRefs[0] : implementRefs,
          classifier:
            classifierRef.provider && classifierRef.model.trim()
              ? {
                  provider: classifierRef.provider,
                  configId: classifierRef.configId,
                  model: classifierRef.model.trim(),
                }
              : undefined,
        },
        guidance: {
          ...(config.guidance ?? {}),
          lazyPlan: config.guidance?.lazyPlan ?? true,
          injectPlan: config.guidance?.injectPlan ?? true,
          maxDesignCallsPerSession:
            config.guidance?.maxDesignCallsPerSession ?? 5,
          escalateAfterFailures:
            config.guidance?.escalateAfterFailures ?? 2,
        },
      };

      await saveSmartRouting('text', nextConfig);
      setConfig(nextConfig);
      onNotify?.({
        message: t('common.smartRoutingSaved'),
        type: 'notice',
      });
    } catch (e: any) {
      onNotify?.({
        message: e?.message ?? String(e),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const renderRolePicker = (role: RoleName) => {
    const refs = getRoleRefs(config, role);
    const label =
      role === 'design'
        ? t('common.smartRoutingDesignModel')
        : t('common.smartRoutingImplementModel');

    return (
      <div className={`smart-routing-role smart-routing-role--${role}`}>
        <label className="smart-routing-label">{label}</label>
        {refs.map((ref, index) => {
          const providerValue = ref.provider
            ? providerKey(ref.provider, ref.configId ?? ref.provider)
            : '';
          const key = ref.provider
            ? providerKey(ref.provider, ref.configId ?? ref.provider)
            : '';
          const options = key ? modelOptions[key] ?? [] : [];
          return (
            <div className="smart-routing-role-row" key={index}>
              <div className="smart-routing-role-inputs">
                <select
                  className="input"
                  value={providerValue}
                  onChange={(e) =>
                    handleProviderChange(role, index, e.target.value)
                  }
                >
                  <option value="">
                    {t('common.smartRoutingSelectProvider')}
                  </option>
                  {connectedProviders.map((p) => {
                    const value = providerKey(
                      p.provider,
                      p.configId ?? p.provider
                    );
                    return (
                      <option key={value} value={value}>
                        {getProviderDisplayName(p.provider, t)}
                        {p.remark ? ` (${p.remark})` : ''}
                      </option>
                    );
                  })}
                </select>
                <ModelSelect
                  value={ref.model}
                  options={options}
                  disabled={!ref.provider}
                  placeholder={
                    fetchingKey === key
                      ? t('common.loading')
                      : t('common.smartRoutingModelPlaceholder')
                  }
                  onChange={(model) => {
                    if (!ref.provider) return;
                    updateRoleRef(role, index, { model });
                  }}
                />
              </div>
              {refs.length > 1 ? (
                <button
                  type="button"
                  className="secondary small smart-routing-remove"
                  onClick={() => removeRoleRef(role, index)}
                >
                  {t('common.smartRoutingRemoveModel')}
                </button>
              ) : null}
            </div>
          );
        })}
        <button
          type="button"
          className="routing-add-trigger smart-routing-add-model"
          onClick={() => addRoleRef(role)}
        >
          {refs.length === 0
            ? t('common.smartRoutingAddModel')
            : t('common.smartRoutingAddFallback')}
        </button>
      </div>
    );
  };

  const updateGuidance = (patch: Partial<NonNullable<SmartRoutingConfig['guidance']>>) => {
    setConfig((prev) => ({
      ...prev,
      guidance: {
        ...(prev.guidance ?? {}),
        ...patch,
      },
    }));
  };

  return (
    <div className="smart-routing-card">
      <RoutingModeSwitch
        mode={routingMode}
        onChange={onRoutingModeChange}
      />
      <div className="smart-routing-header">
        <p className="smart-routing-desc">{t('common.smartRoutingDesc')}</p>
        <span
          className={`smart-routing-status${
            config.enabled ? ' is-active' : ''
          }`}
        >
          {config.enabled
            ? t('common.smartRoutingStatusActive')
            : t('common.smartRoutingStatusInactive')}
        </span>
      </div>

      {loading ? (
        <div className="muted">{t('common.loading')}</div>
      ) : (
        <>
          {connectedProviders.length === 0 ? (
            <div className="notice">{t('common.smartRoutingNoProviders')}</div>
          ) : null}

          <div className="smart-routing-roles">
            {renderRolePicker('design')}
            {renderRolePicker('implement')}
          </div>

          {sameModelWarning ? (
            <div className="notice-warning">
              {t('common.smartRoutingSameModelWarn')}
            </div>
          ) : null}
          <button
            className="secondary small smart-routing-advanced-toggle"
            onClick={() => setShowAdvanced((prev) => !prev)}
          >
            {showAdvanced ? '▾' : '▸'} {t('common.smartRoutingAdvanced')}
          </button>

          {showAdvanced ? (
            <div className="smart-routing-advanced">
              <div className="smart-routing-role smart-routing-role--classifier">
                <label className="smart-routing-label">
                  {t('common.smartRoutingClassifierModel')}
                </label>
                <div className="smart-routing-role-row">
                  <div className="smart-routing-role-inputs">
                    <select
                      className="input"
                      value={classifierKey}
                      onChange={(e) =>
                        handleClassifierProviderChange(e.target.value)
                      }
                    >
                      <option value="">
                        {t('common.smartRoutingSelectProvider')}
                      </option>
                      {connectedProviders.map((p) => {
                        const value = providerKey(
                          p.provider,
                          p.configId ?? p.provider
                        );
                        return (
                          <option key={value} value={value}>
                            {getProviderDisplayName(p.provider, t)}
                            {p.remark ? ` (${p.remark})` : ''}
                          </option>
                        );
                      })}
                    </select>
                    <ModelSelect
                      value={classifierRef.model}
                      options={classifierOptions}
                      disabled={!classifierRef.provider}
                      placeholder={
                        fetchingKey === classifierKey
                          ? t('common.loading')
                          : t('common.smartRoutingModelPlaceholder')
                      }
                      onChange={(model) => updateClassifier({ model })}
                    />
                  </div>
                </div>
                <div className="smart-routing-classifier-hint">
                  {t('common.smartRoutingClassifierHint')}
                </div>
              </div>

              <label className="smart-routing-checkbox">
                <input
                  type="checkbox"
                  checked={config.guidance?.lazyPlan !== false}
                  onChange={(e) =>
                    updateGuidance({ lazyPlan: e.target.checked })
                  }
                />
                <span>
                  {t('common.smartRoutingLazyPlanBefore')}
                  <InfoIcon tip={t('common.smartRoutingLazyPlanTooltip')} />
                  {t('common.smartRoutingLazyPlanAfter')}
                </span>
              </label>

              <label className="smart-routing-checkbox">
                <input
                  type="checkbox"
                  checked={config.guidance?.injectPlan !== false}
                  onChange={(e) =>
                    updateGuidance({ injectPlan: e.target.checked })
                  }
                />
                <span>{t('common.smartRoutingInjectPlan')}</span>
              </label>

              <div className="smart-routing-number-grid">
                <label className="smart-routing-field">
                  <span>{t('common.smartRoutingMaxDesignCalls')}</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={config.guidance?.maxDesignCallsPerSession ?? 5}
                    onChange={(e) => {
                      const value = parseInt(e.target.value, 10);
                      updateGuidance({
                        maxDesignCallsPerSession: Number.isFinite(value)
                          ? Math.max(0, value)
                          : 0,
                      });
                    }}
                  />
                </label>
                <label className="smart-routing-field">
                  <span>{t('common.smartRoutingEscalateAfter')}</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={config.guidance?.escalateAfterFailures ?? 2}
                    onChange={(e) => {
                      const value = parseInt(e.target.value, 10);
                      updateGuidance({
                        escalateAfterFailures: Number.isFinite(value)
                          ? Math.max(1, value)
                          : 1,
                      });
                    }}
                  />
                </label>
              </div>
            </div>
          ) : null}

          <div className="smart-routing-actions">
            <button
              className="primary small"
              onClick={handleSave}
              disabled={saving || loading}
            >
              {saving ? t('common.loading') : t('common.smartRoutingSave')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
