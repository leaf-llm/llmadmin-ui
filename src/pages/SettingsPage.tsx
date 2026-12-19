import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as adminClient from '../api/adminClient';

type TokenInfo = {
  configured: boolean;
  source: 'config' | 'env' | 'none';
  masked?: string;
};

type ServerInfo = adminClient.ServerSettings;

export default function SettingsPage() {
  const { t } = useTranslation();

  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const [tokenLoading, setTokenLoading] = useState(true);
  const [token, setToken] = useState('');
  const [savingToken, setSavingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenSuccess, setTokenSuccess] = useState<string | null>(null);

  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [serverLoading, setServerLoading] = useState(true);
  const [portInput, setPortInput] = useState('');
  const [savingPort, setSavingPort] = useState(false);
  const [portError, setPortError] = useState<string | null>(null);
  const [portSuccess, setPortSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setTokenLoading(true);
      setTokenError(null);
      try {
        const res = await adminClient.getAdminTokenSettings();
        if (cancelled) return;
        setTokenInfo({
          configured: res.configured,
          source: res.source,
          masked: res.masked,
        });
      } catch (e: any) {
        if (cancelled) return;
        setTokenError(e?.message ?? String(e));
      } finally {
        if (!cancelled) setTokenLoading(false);
      }
    })();

    (async () => {
      setServerLoading(true);
      setPortError(null);
      try {
        const res = await adminClient.getServerSettings();
        if (cancelled) return;
        setServerInfo(res);
        setPortInput(String(res.port));
      } catch (e: any) {
        if (cancelled) return;
        setPortError(e?.message ?? String(e));
      } finally {
        if (!cancelled) setServerLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextToken = token.trim();
    if (!nextToken) {
      setTokenError(t('common.adminTokenRequired'));
      return;
    }
    setSavingToken(true);
    setTokenError(null);
    setTokenSuccess(null);
    try {
      const res = await adminClient.updateAdminTokenSetting(nextToken);
      adminClient.setAdminToken(nextToken);
      setTokenInfo({
        configured: res.configured,
        source: res.source,
        masked: res.masked,
      });
      setToken('');
      setTokenSuccess(t('common.adminTokenSaved'));
    } catch (e: any) {
      setTokenError(e?.message ?? String(e));
    } finally {
      setSavingToken(false);
    }
  };

  const handlePortSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const port = Number(portInput);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      setPortError(t('common.serverPortInvalid'));
      return;
    }
    setSavingPort(true);
    setPortError(null);
    setPortSuccess(null);
    try {
      const res = await adminClient.updateServerPort(port);
      setServerInfo(res);
      setPortInput(String(res.port));
      setPortSuccess(t('common.serverPortSaved', { port: res.port }));
    } catch (e: any) {
      setPortError(e?.message ?? String(e));
    } finally {
      setSavingPort(false);
    }
  };

  const override = serverInfo?.override;

  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-card__header">
          <div>
            <h2 className="settings-card__title">
              {t('common.adminTokenTitle')}
            </h2>
            <p className="settings-card__desc">
              {t('common.adminTokenDesc')}
            </p>
          </div>
          {!tokenLoading && tokenInfo ? (
            <span
              className={`settings-badge${
                tokenInfo.configured ? ' is-on' : ''
              }`}
            >
              {tokenInfo.configured
                ? t('common.adminTokenBadgeOn')
                : t('common.adminTokenBadgeOff')}
            </span>
          ) : null}
        </div>

        {tokenLoading ? (
          <div className="muted">{t('common.loading')}</div>
        ) : (
          <>
            <div className="settings-status">
              <div>
                {tokenInfo?.configured
                  ? t('common.adminTokenCurrent', {
                      masked: tokenInfo.masked ?? '••••',
                    })
                  : t('common.adminTokenNotConfigured')}
              </div>
              {tokenInfo?.configured ? (
                <div className="settings-status__hint">
                  {tokenInfo.source === 'config'
                    ? t('common.adminTokenSourceConfig')
                    : t('common.adminTokenSourceEnv')}
                </div>
              ) : null}
            </div>

            {tokenError ? (
              <div className="settings-message settings-message--error">
                {tokenError}
              </div>
            ) : null}
            {tokenSuccess ? (
              <div className="settings-message settings-message--success">
                {tokenSuccess}
              </div>
            ) : null}

            <form className="settings-section" onSubmit={handleTokenSubmit}>
              <label className="label" htmlFor="admin-token-input">
                {t('common.adminTokenNewLabel')}
              </label>
              <div className="settings-form-row">
                <input
                  id="admin-token-input"
                  type="password"
                  autoComplete="new-password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={t('common.adminTokenPlaceholder')}
                />
                <button
                  className="primary"
                  type="submit"
                  disabled={savingToken || !token.trim()}
                >
                  {savingToken
                    ? t('common.saving')
                    : t('common.adminTokenSave')}
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <section className="settings-card">
        <div className="settings-card__header">
          <div>
            <h2 className="settings-card__title">
              {t('common.serverPortTitle')}
            </h2>
            <p className="settings-card__desc">
              {t('common.serverPortDesc')}
            </p>
          </div>
          {!serverLoading && serverInfo ? (
            <span className="settings-badge">
              {t('common.serverPortBadge', { port: serverInfo.port })}
            </span>
          ) : null}
        </div>

        {serverLoading ? (
          <div className="muted">{t('common.loading')}</div>
        ) : (
          <>
            <div className="settings-status">
              <div>
                {t('common.serverPortCurrent', {
                  port: serverInfo?.port ?? '-',
                })}
              </div>
              {override ? (
                <div className="settings-warning">
                  {override.source === 'cli'
                    ? t('common.serverPortOverrideCli', {
                        port: override.port,
                      })
                    : t('common.serverPortOverrideEnv', {
                        port: override.port,
                      })}
                </div>
              ) : (
                <div className="settings-status__hint">
                  {t('common.serverPortRestartHint')}
                </div>
              )}
            </div>

            {portError ? (
              <div className="settings-message settings-message--error">
                {portError}
              </div>
            ) : null}
            {portSuccess ? (
              <div className="settings-message settings-message--success">
                {portSuccess}
              </div>
            ) : null}

            <form className="settings-section" onSubmit={handlePortSubmit}>
              <label className="label" htmlFor="server-port-input">
                {t('common.serverPortLabel')}
              </label>
              <div className="settings-form-row">
                <input
                  id="server-port-input"
                  type="number"
                  min={1}
                  max={65535}
                  value={portInput}
                  onChange={(e) => setPortInput(e.target.value)}
                  placeholder={t('common.serverPortPlaceholder')}
                  className="settings-port-input"
                />
                <button
                  className="primary"
                  type="submit"
                  disabled={savingPort || !portInput.trim()}
                >
                  {savingPort
                    ? t('common.saving')
                    : t('common.serverPortSave')}
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
