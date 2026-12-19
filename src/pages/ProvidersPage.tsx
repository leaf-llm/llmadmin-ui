import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import SortableRoutingItem from '../components/SortableRoutingItem';
import SmartRoutingCard from '../components/SmartRoutingCard';
import RoutingModeSwitch from '../components/RoutingModeSwitch';
import ModelSelect from '../components/ModelSelect';
import {
  ProviderSummary,
  ProviderUpdateRequest,
  upsertProvider,
  listRouting,
  addToRouting,
  removeFromRouting,
  updateRoutingPrimary,
  moveRoutingEntry,
  moveRoutingEntryToIndex,
  RoutingEntry,
  listProviderSummaries,
  getSmartRouting,
  saveSmartRouting,
  getActiveTextPlan,
  setActiveTextPlan,
} from '../lib/configStore';
import { testProviderConnectivity, getProviderModels } from '../api/adminClient';
import CategoryTabs from '../components/CategoryTabs';
import TopNotification from '../components/TopNotification';
import {
  ModelCategory,
  TEXT_PLAN_LABEL_KEYS,
  type TextPlanId,
} from '../types/models';
import {
  MODEL_CATEGORY_MAP,
  getModelsByProvider,
  PROVIDER_API_KEY_URLS,
} from '../config/modelCategories';
import { openExternalUrl } from '../api/config';
import { useFlipReorder } from '../hooks/useFlipReorder';
import { getProviderDisplayName } from '../lib/providerDisplay';

type Draft = ProviderUpdateRequest & { apiKeyMasked?: string; remark?: string };
type RoutingGroupKey = 'primary' | 'secondary';
type AddRoutingDraft = { provider: string; configId: string; model: string };

function providerKey(provider: string, configId?: string): string {
  return `${provider}::${configId ?? ''}`;
}

function emptyAddRoutingDraft(): AddRoutingDraft {
  return { provider: '', configId: '', model: '' };
}

interface ProvidersPageProps {
  onNavigateAllProviders: () => void;
}

export default function ProvidersPage({
  onNavigateAllProviders,
}: ProvidersPageProps) {
  const { t } = useTranslation();
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [routing, setRouting] = useState<RoutingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingProvider, setSavingProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [expandedProviders, setExpandedProviders] = useState<Set<string>>(
    new Set()
  );
  const activeCategory: ModelCategory = 'text';
  const [activePlan, setActivePlan] = useState<TextPlanId>('1');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [routingMode, setRoutingMode] = useState<'custom' | 'smart'>('smart');
  const [smartActive, setSmartActive] = useState(false);
  const [configInfo, setConfigInfo] = useState<
    Map<string, { remark?: string; apiKeyMasked?: string; baseUrl?: string }>
  >(new Map());

  const [addModelDrafts, setAddModelDrafts] = useState<
    Record<RoutingGroupKey, AddRoutingDraft>
  >({
    primary: emptyAddRoutingDraft(),
    secondary: emptyAddRoutingDraft(),
  });
  const [customModelOptions, setCustomModelOptions] = useState<
    Record<string, string[]>
  >({});
  const [customFetchingKey, setCustomFetchingKey] = useState<string | null>(
    null
  );
  const [addingRoutingGroup, setAddingRoutingGroup] =
    useState<RoutingGroupKey | null>(null);
  const [expandedAddGroup, setExpandedAddGroup] =
    useState<RoutingGroupKey | null>(null);
  const [notification, setNotification] = useState<{
    message: string;
    type: 'error' | 'notice';
  } | null>(null);

  const {
    containerRef: routingListRef,
    capturePositions: captureRoutingPositions,
    skipNextFlip,
  } = useFlipReorder(routing);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [providersRes, routingRes, planId, smart] = await Promise.all([
          listProviderSummaries(activeCategory),
          listRouting(activeCategory),
          getActiveTextPlan(),
          getSmartRouting('text'),
        ]);
        if (cancelled) return;
        setActivePlan(planId);
        setProviders(providersRes.providers);
        setRouting(routingRes.routing);
        setRoutingMode(smart?.enabled === false ? 'custom' : 'smart');
        setSmartActive(smart?.enabled === true);
        setAddModelDrafts({
          primary: emptyAddRoutingDraft(),
          secondary: emptyAddRoutingDraft(),
        });
        setExpandedAddGroup(null);
        const configMap = new Map<
          string,
          { remark?: string; apiKeyMasked?: string; baseUrl?: string }
        >();
        for (const p of providersRes.providers) {
          if (p.configId) {
            configMap.set(p.configId, {
              remark: p.remark,
              apiKeyMasked: p.apiKeyMasked,
              baseUrl: p.baseUrl,
            });
          }
        }
        setConfigInfo(configMap);
        const nextDrafts: Record<string, Draft> = {};
        for (const p of providersRes.providers) {
          nextDrafts[p.provider] = {
            apiKey: undefined,
            baseUrl: p.baseUrl ?? '',
            apiKeyMasked: p.apiKeyMasked,
            remark: p.remark,
          };
        }
        setDrafts(nextDrafts);
      } catch (e: any) {
        if (cancelled) return;
        setError(e?.message ?? String(e));
      } finally {
        if (cancelled) return;
        setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [activeCategory, reloadVersion]);

  const canSave = useMemo(() => {
    if (!savingProvider) return true;
    return false;
  }, [savingProvider]);

  const toggleExpanded = (provider: string) => {
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      if (next.has(provider)) {
        next.delete(provider);
      } else {
        next.add(provider);
      }
      return next;
    });
  };

  const loadCustomModels = async (provider: string, configId?: string) => {
    const key = providerKey(provider, configId);
    if (customModelOptions[key] || customFetchingKey === key) return;
    setCustomFetchingKey(key);
    try {
      const result = await getProviderModels(provider as any, configId ?? '');
      const ids = (result.data || [])
        .map((m: any) =>
          String(m.id || m.name || '').replace(/^models\//, '')
        )
        .filter(Boolean);
      setCustomModelOptions((prev) => ({ ...prev, [key]: ids }));
    } catch {
      setCustomModelOptions((prev) => ({ ...prev, [key]: [] }));
    } finally {
      setCustomFetchingKey((current) => (current === key ? null : current));
    }
  };

  const updateAddModelDraft = (
    group: RoutingGroupKey,
    patch: Partial<AddRoutingDraft>
  ) => {
    setAddModelDrafts((prev) => ({
      ...prev,
      [group]: { ...prev[group], ...patch },
    }));
  };

  const handleAddProviderChange = (group: RoutingGroupKey, key: string) => {
    if (!key) {
      updateAddModelDraft(group, {
        provider: '',
        configId: '',
        model: '',
      });
      return;
    }
    const selected = providers.find(
      (p) =>
        p.status === 'connected' &&
        providerKey(p.provider, p.configId ?? p.provider) === key
    );
    if (!selected) return;
    updateAddModelDraft(group, {
      provider: selected.provider,
      configId: selected.configId ?? selected.provider,
      model: '',
    });
    void loadCustomModels(selected.provider, selected.configId);
  };

  const handleAddCustomModel = async (group: RoutingGroupKey) => {
    const draft = addModelDrafts[group];
    if (!draft.provider || !draft.model.trim()) return;
    setAddingRoutingGroup(group);
    try {
      await addToRouting(
        activeCategory,
        draft.provider as any,
        draft.model.trim(),
        draft.configId,
        group === 'primary'
      );
      const [routingRes, providersRes] = await Promise.all([
        listRouting(activeCategory),
        listProviderSummaries(activeCategory),
      ]);
      setRouting(routingRes.routing);
      setProviders(providersRes.providers);
      updateAddModelDraft(group, { model: '' });
      setExpandedAddGroup(null);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setAddingRoutingGroup(null);
    }
  };

  const handleRemoveFromRouting = async (
    provider: string,
    model: string,
    configId: string
  ) => {
    try {
      await removeFromRouting(activeCategory, provider as any, model, configId);
      const routingRes = await listRouting(activeCategory);
      setRouting(routingRes.routing);
      const providersRes = await listProviderSummaries(activeCategory);
      setProviders(providersRes.providers);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  };

  const handleTogglePrimary = async (
    provider: string,
    model: string,
    configId: string,
    currentIsPrimary: boolean
  ) => {
    try {
      await updateRoutingPrimary(
        activeCategory,
        provider as any,
        model,
        configId,
        !currentIsPrimary
      );
      const routingRes = await listRouting(activeCategory);
      setRouting(routingRes.routing);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  };

  const handleMove = async (entry: RoutingEntry, direction: 'up' | 'down') => {
    try {
      captureRoutingPositions();
      const res = await moveRoutingEntry(
        activeCategory,
        entry.provider,
        entry.model,
        entry.configId,
        direction
      );
      setRouting(res.routing);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  };

  const entryKey = (entry: RoutingEntry) =>
    `${entry.provider}:${entry.model}:${entry.configId}`;

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const fromIndex = routing.findIndex((r) => entryKey(r) === active.id);
    const toIndex = routing.findIndex((r) => entryKey(r) === over.id);
    if (fromIndex === -1 || toIndex === -1) return;

    // Capture current DOM positions after dnd-kit cleaned up transforms
    captureRoutingPositions();

    // Optimistically reorder locally so FLIP animates the DOM reorder
    const newRouting = [...routing];
    const [moved] = newRouting.splice(fromIndex, 1);
    newRouting.splice(toIndex, 0, moved);
    setRouting(newRouting);

    // Sync with server in the background
    try {
      await moveRoutingEntryToIndex(activeCategory, fromIndex, toIndex);
      const routingRes = await listRouting(activeCategory);
      skipNextFlip();
      setRouting(routingRes.routing);
    } catch (e: any) {
      setError(e?.message ?? String(e));
      const routingRes = await listRouting(activeCategory);
      setRouting(routingRes.routing);
    }
  };

  const handlePlanChange = async (plan: TextPlanId) => {
    if (plan === activePlan) return;
    setError(null);
    try {
      await setActiveTextPlan(plan);
      setActivePlan(plan);
      setReloadVersion((version) => version + 1);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  };

  const handleRoutingModeChange = async (mode: 'custom' | 'smart') => {
    if (mode === routingMode) return;
    setError(null);
    try {
      const smart = await getSmartRouting('text');
      if (mode === 'custom') {
        await saveSmartRouting('text', {
          ...(smart ?? {}),
          enabled: false,
        });
        setRoutingMode('custom');
        setSmartActive(false);
        return;
      }

      const roleRefs = (role: any) => {
        if (!role) return [];
        return Array.isArray(role) ? role : [role];
      };
      const hasRoles = ['design', 'implement'].every((roleName) => {
        const refs = roleRefs((smart?.roles as any)?.[roleName]);
        return (
          refs.length > 0 &&
          refs.every(
            (ref: any) =>
              Boolean(ref?.provider) && Boolean(ref?.model)
          )
        );
      });
      if (hasRoles) {
        await saveSmartRouting('text', {
          ...smart,
          enabled: true,
          defaultMode: 'smart',
        });
        setRoutingMode('smart');
        setSmartActive(true);
      } else {
        setRoutingMode('smart');
        setSmartActive(false);
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  };

  const renderCustomRoutingAddRow = (group: RoutingGroupKey) => {
    if (expandedAddGroup !== group) {
      return (
        <button
          type="button"
          className="routing-add-trigger"
          onClick={() => setExpandedAddGroup(group)}
        >
          {group === 'primary'
            ? t('common.customRoutingAddPrimaryModel')
            : t('common.customRoutingAddSecondaryModel')}
        </button>
      );
    }

    const draft = addModelDrafts[group];
    const connectedProviders = providers.filter(
      (p) => p.status === 'connected'
    );
    const key = draft.provider
      ? providerKey(draft.provider, draft.configId || draft.provider)
      : '';
    const options = key ? customModelOptions[key] ?? [] : [];

    return (
      <div className="routing-item routing-item--add">
        <select
          className="input routing-add-select"
          value={key}
          onChange={(e) => handleAddProviderChange(group, e.target.value)}
        >
          <option value="">{t('common.smartRoutingSelectProvider')}</option>
          {connectedProviders.map((p) => {
            const value = providerKey(p.provider, p.configId ?? p.provider);
            return (
              <option key={value} value={value}>
                {getProviderDisplayName(p.provider, t)}
                {p.remark ? ` (${p.remark})` : ''}
              </option>
            );
          })}
        </select>
        <ModelSelect
          value={draft.model}
          options={options}
          disabled={!draft.provider}
          placeholder={
            customFetchingKey === key
              ? t('common.loading')
              : t('common.smartRoutingModelPlaceholder')
          }
          onChange={(model) => updateAddModelDraft(group, { model })}
          className="routing-add-input"
        />
        <div className="routing-add-actions">
          <button
            type="button"
            className="primary small"
            disabled={
              !draft.provider ||
              !draft.model.trim() ||
              addingRoutingGroup === group
            }
            onClick={() => void handleAddCustomModel(group)}
          >
            {addingRoutingGroup === group
              ? t('common.adding')
              : t('common.customRoutingAddConfirm')}
          </button>
          <button
            type="button"
            className="secondary small"
            onClick={() => setExpandedAddGroup(null)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </div>
    );
  };

  const renderSaveButton = (p: ProviderSummary) => (
    <button
      className="primary"
      disabled={!canSave || savingProvider === p.provider}
      onClick={async () => {
        const draft = drafts[p.provider];
        if (!p.apiKeyMasked && (!draft?.apiKey || draft.apiKey.trim() === '')) {
          setNotification({
            message: t('common.apiKeyRequired'),
            type: 'error',
          });
          return;
        }
        setSavingProvider(p.provider);
        try {
          const draft = drafts[p.provider];
          const req: ProviderUpdateRequest = {
            apiKey: draft?.apiKey ? draft.apiKey : undefined,
            baseUrl: draft?.baseUrl || undefined,
            remark: draft?.remark || undefined,
          };
          await upsertProvider(activeCategory, p.provider as any, req);
          const refreshed = await listProviderSummaries(activeCategory);
          setProviders(refreshed.providers);
          const nextDrafts: Record<string, Draft> = {};
          for (const pp of refreshed.providers) {
            nextDrafts[pp.provider] = {
              apiKey: undefined,
              baseUrl: pp.baseUrl ?? '',
              apiKeyMasked: pp.apiKeyMasked,
              remark: pp.remark,
            };
          }
          setDrafts(nextDrafts);
        } catch (e: any) {
          setError(e?.message ?? String(e));
        } finally {
          setSavingProvider(null);
        }
      }}
    >
      {savingProvider === p.provider ? t('common.saving') : t('common.save')}
    </button>
  );

  const renderProviderForm = (p: ProviderSummary) => {
    const d = drafts[p.provider] ?? {};
    return (
      <div className="grid" style={{ gap: 10 }}>
        <div className="field">
          <div className="label">
            {t('common.apiKeyRequiredLabel')}
            {PROVIDER_API_KEY_URLS[p.provider.toLowerCase()] && (
              <button
                type="button"
                className="api-key-link"
                onClick={async (e) => {
                  e.stopPropagation();
                  const url = PROVIDER_API_KEY_URLS[p.provider.toLowerCase()];
                  if (!url) return;
                  await openExternalUrl(url);
                }}
              >
                {t('common.getApiKey')}
              </button>
            )}
          </div>
          <input
            placeholder={
              p.apiKeyMasked
                ? t('common.currentValue', { value: p.apiKeyMasked })
                : t('common.pasteNewApiKey')
            }
            value={d.apiKey ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              setDrafts((prev) => ({
                ...prev,
                [p.provider]: {
                  ...(prev[p.provider] ?? {}),
                  apiKey: val || undefined,
                  apiKeyMasked: p.apiKeyMasked,
                  remark: prev[p.provider]?.remark,
                },
              }));
            }}
          />
        </div>

        <div className="field">
          <div className="label">{t('common.baseUrlLabel')}</div>
          <input
            value={d.baseUrl ?? p.baseUrl ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              setDrafts((prev) => ({
                ...prev,
                [p.provider]: {
                  ...(prev[p.provider] ?? {}),
                  baseUrl: val,
                },
              }));
            }}
          />
        </div>

        <div className="field">
          <div className="label">{t('common.remarkLabel')}</div>
          <input
            value={d.remark ?? ''}
            placeholder={p.remark ?? t('common.autoGenerated')}
            onChange={(e) => {
              const val = e.target.value;
              setDrafts((prev) => ({
                ...prev,
                [p.provider]: {
                  ...(prev[p.provider] ?? {}),
                  remark: val || undefined,
                },
              }));
            }}
          />
        </div>

        <div className="row">
          {renderSaveButton(p)}
          <div className="muted">
            {p.lastSyncedAt
              ? t('common.lastSync', { time: p.lastSyncedAt })
              : ''}
          </div>
        </div>
      </div>
    );
  };

  const activeProviders = providers.filter((p) => p.status === 'connected');
  const routedProviderModels = new Map<string, string[]>();
  for (const entry of routing) {
    const key = `${entry.provider}:${entry.configId}`;
    const existing = routedProviderModels.get(key) ?? [];
    existing.push(entry.model);
    routedProviderModels.set(key, existing);
  }
  const activePlanLabel = t(
    `common.${TEXT_PLAN_LABEL_KEYS[activePlan]}`
  );
  const routingModeSummary =
    routingMode === 'smart'
      ? t('common.routingPlanSmartMode', {
          status: smartActive
            ? t('common.smartRoutingStatusActive')
            : t('common.smartRoutingStatusInactive'),
        })
      : t('common.routingPlanCustomMode', {
          detail:
            routing.length > 0
              ? t('common.routingPlanRouteCount', {
                  count: routing.length,
                })
              : t('common.routingPlanNoRoutes'),
        });

  return (
    <div>
      {notification && (
        <TopNotification
          message={notification.message}
          type={notification.type}
          onDismiss={() => setNotification(null)}
        />
      )}
      <div className="category-content-wrapper">
        <CategoryTabs
          activePlan={activePlan}
          onPlanChange={handlePlanChange}
        />

        <div className="category-content">
          <div className="routing-plan-toolbar">
            <div className="routing-plan-toolbar__mode">
              <span className="routing-plan-toolbar__label">
                {t('common.routingModeLabel')}
              </span>
              <RoutingModeSwitch
                mode={routingMode}
                onChange={handleRoutingModeChange}
              />
            </div>
            <div
              className={`routing-plan-status${
                routingMode === 'smart' && smartActive ? ' is-active' : ''
              }`}
            >
              {t('common.routingPlanCurrent', {
                plan: activePlanLabel,
                mode: routingModeSummary,
              })}
            </div>
          </div>
          {error ? <div className="error">{error}</div> : null}
          {loading ? <div className="muted">{t('common.loading')}</div> : null}

          {!loading && providers.length === 0 && !error ? (
            <div className="notice">{t('common.noProvidersConfigured')}</div>
          ) : null}

          {(() => {
            return (
              <>
                {routingMode === 'custom' ? (
                <div className="routing-section">
                  {routing.length === 0 && activeProviders.length === 0 ? (
                    <div className="notice">
                      {t('common.noRoutingConfigured')}
                    </div>
                  ) : (
                    <div className="routing-groups" ref={routingListRef}>
                      {(() => {
                        const primaryEntries = routing.filter(
                          (e) => e.isPrimary
                        );
                        const lbEntries = routing.filter((e) => !e.isPrimary);
                        return (
                          <>
                            <div className="routing-group routing-group--primary">
                              <div className="routing-group-header">
                                <span className="routing-group-icon">★</span>
                                <span className="routing-group-label">
                                  {t('common.primaryFallback')}
                                </span>
                                <span className="routing-group-desc">
                                  {t('common.primaryFallbackDesc')}
                                </span>
                              </div>
                              {primaryEntries.length > 0 && (
                                <DndContext
                                  sensors={sensors}
                                  collisionDetection={closestCenter}
                                  onDragEnd={handleDragEnd}
                                >
                                  <SortableContext
                                    items={primaryEntries.map((e) =>
                                      entryKey(e)
                                    )}
                                    strategy={verticalListSortingStrategy}
                                  >
                                    <div className="routing-list">
                                      {primaryEntries.map((entry, idx) => (
                                        <SortableRoutingItem
                                          key={entryKey(entry)}
                                          entry={entry}
                                          index={idx}
                                          totalInGroup={primaryEntries.length}
                                          isPrimary={true}
                                          configInfo={configInfo}
                                          onMove={handleMove}
                                          onTogglePrimary={handleTogglePrimary}
                                          onRemove={handleRemoveFromRouting}
                                          t={t}
                                        />
                                      ))}
                                    </div>
                                  </SortableContext>
                                </DndContext>
                              )}
                              {renderCustomRoutingAddRow('primary')}
                            </div>
                            <div className="routing-group routing-group--lb">
                              <div className="routing-group-header">
                                <span className="routing-group-icon">⟳</span>
                                <span className="routing-group-label">
                                  {primaryEntries.length === 0
                                    ? t('common.randomAccess')
                                    : t('common.loadBalancing')}
                                </span>
                                <span className="routing-group-desc">
                                  {t('common.loadBalancingDesc')}
                                </span>
                              </div>
                              {lbEntries.length > 0 && (
                                <DndContext
                                  sensors={sensors}
                                  collisionDetection={closestCenter}
                                  onDragEnd={handleDragEnd}
                                >
                                  <SortableContext
                                    items={lbEntries.map((e) => entryKey(e))}
                                    strategy={verticalListSortingStrategy}
                                  >
                                    <div className="routing-list">
                                      {lbEntries.map((entry, idx) => (
                                        <SortableRoutingItem
                                          key={entryKey(entry)}
                                          entry={entry}
                                          index={idx}
                                          totalInGroup={lbEntries.length}
                                          isPrimary={false}
                                          configInfo={configInfo}
                                          onMove={handleMove}
                                          onTogglePrimary={handleTogglePrimary}
                                          onRemove={handleRemoveFromRouting}
                                          t={t}
                                        />
                                      ))}
                                    </div>
                                  </SortableContext>
                                </DndContext>
                              )}
                              {renderCustomRoutingAddRow('secondary')}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
                ) : (
                  <SmartRoutingCard
                    key={activePlan}
                    providers={providers}
                    onNotify={setNotification}
                    onSaved={(config) =>
                      setSmartActive(config.enabled === true)
                    }
                  />
                )}
              </>
            );
          })()}
        </div>
      </div>

      <div className="category-content-wrapper providers-card">
        <div className="providers-section providers-section--card">
                  <div className="section-title-row">
                    <h2 className="section-title">
                      {t('common.activeProviders')}
                    </h2>
                    <button
                      className="primary small"
                      onClick={onNavigateAllProviders}
                    >
                      {t('common.addProvider')}
                    </button>
                  </div>
                  {activeProviders.length === 0 ? (
                    <div className="notice">
                      {t('common.noActiveProviders')}
                    </div>
                  ) : (
                    <div className="provider-list">
                      {activeProviders.map((p) => {
                        const isExpanded = expandedProviders.has(p.provider);
                        const routedModels =
                          routedProviderModels.get(
                            `${p.provider}:${p.configId}`
                          ) ?? [];
                        return (
                          <div className="provider-list-item" key={p.configId}>
                            <div className="provider-list-row">
                              <div className="provider-info">
                                <span className="provider-name">
                                  {getProviderDisplayName(p.provider, t)}
                                </span>
                                {p.remark && (
                                  <span className="provider-remark">
                                    {' '}
                                    ({p.remark})
                                  </span>
                                )}
                                {routedModels.length > 0 && (
                                  <span className="routed-badge">
                                    {t('common.modelCountInRouting', {
                                      count: routedModels.length,
                                      plural:
                                        routedModels.length > 1 ? 's' : '',
                                    })}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isExpanded && (
                              <div className="provider-expand-content">
                                {renderProviderForm(p)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
        </div>

    </div>
  );
}
