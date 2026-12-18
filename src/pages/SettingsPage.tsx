import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as adminClient from '../api/adminClient';

type TokenInfo = {
  configured: boolean;
  source: 'config' | 'env' | 'none';
  masked?: string;
};

export default function SettingsPage() {
  const { t } = useTranslation();
  const [info, setInfo] = useState<TokenInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminClient.getAdminTokenSettings();
        if (cancelled) return;
        setInfo({
          configured: res.configured,
          source: res.source,
          masked: res.masked,
        });
      } catch (e: any) {
        if (cancelled) return;
        setError(e?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextToken = token.trim();
    if (!nextToken) {
      setError(t('common.adminTokenRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await adminClient.updateAdminTokenSetting(nextToken);
      // Keep the current browser session authenticated with the new token.
      adminClient.setAdminToken(nextToken);
      setInfo({
        configured: res.configured,
        source: res.source,
        masked: res.masked,
      });
      setToken('');
      setSuccess(t('common.adminTokenSaved'));
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="card">
        <div className="card__title">{t('common.adminTokenTitle')}</div>
        <p className="muted" style={{ marginTop: 0 }}>
          {t('common.adminTokenDesc')}
        </p>

        {loading ? <div className="muted">{t('common.loading')}</div> : null}
        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="success">{success}</div> : null}

        {!loading && info ? (
          <div className="admin-token-status">
            <div>
              {info.configured
                ? t('common.adminTokenCurrent', {
                    masked: info.masked ?? '••••',
                  })
                : t('common.adminTokenNotConfigured')}
            </div>
            {info.configured ? (
              <div className="admin-token-status__source">
                {info.source === 'config'
                  ? t('common.adminTokenSourceConfig')
                  : t('common.adminTokenSourceEnv')}
              </div>
            ) : null}
          </div>
        ) : null}

        <form
          className="field"
          style={{ marginTop: 12 }}
          onSubmit={handleSubmit}
        >
          <label className="label" htmlFor="admin-token-input">
            {t('common.adminTokenNewLabel')}
          </label>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <input
              id="admin-token-input"
              type="password"
              autoComplete="new-password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t('common.adminTokenPlaceholder')}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button
              className="primary"
              type="submit"
              disabled={saving || !token.trim()}
            >
              {saving ? t('common.saving') : t('common.adminTokenSave')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
