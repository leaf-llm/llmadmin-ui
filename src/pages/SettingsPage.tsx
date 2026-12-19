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
      try {
        const res = await adminClient.getAdminTokenSettings();
        if (cancelled) return;
        setTokenInfo({
          configured: res.configured,
          source: res.source,
          masked: res.masked,
        });
      } catch (e: any) {
        if (!cancelled) setTokenError(e?.message ?? String(e));
      } finally {
        if (!cancelled) setTokenLoading(false);
      }
    })();

    (async () => {
      setServerLoading(true);
      try {
        const res = await adminClient.getServerSettings();
        if (cancelled) return;
        setServerInfo(res);
        setPortInput(String(res.port));
      } catch (e: any) {
        if (!cancelled) setPortError(e?.message ?? String(e));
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
  const tokenPlaceholder = tokenInfo?.configured
    ? t('common.adminTokenConfiguredPlaceholder', {
        masked: tokenInfo.masked ?? '••••',
      })
    : t('common.adminTokenPlaceholder');

  return (
    <div className="settings-page">
      <div className="settings-card settings-card--compact">
        <div className="settings-item">
          <form className="settings-row" onSubmit={handleTokenSubmit}>
            <label className="settings-row__label" htmlFor="admin-token-input">
              {t('common.adminTokenTitle')}
            </label>
            <div className="settings-row__control">
              <input
                id="admin-token-input"
                type="password"
                autoComplete="new-password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={tokenPlaceholder}
                disabled={tokenLoading}
              />
              <button
                className="primary"
                type="submit"
                disabled={tokenLoading || savingToken || !token.trim()}
              >
                {savingToken ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
          <div className="settings-help">{t('common.adminTokenHelp')}</div>
          {tokenError ? (
            <div className="settings-row__message settings-row__message--error">
              {tokenError}
            </div>
          ) : null}
          {tokenSuccess ? (
            <div className="settings-row__message settings-row__message--success">
              {tokenSuccess}
            </div>
          ) : null}
        </div>

        <div className="settings-item">
          <form className="settings-row" onSubmit={handlePortSubmit}>
            <label className="settings-row__label" htmlFor="server-port-input">
              {t('common.serverPortTitle')}
            </label>
            <div className="settings-row__control">
              <input
                id="server-port-input"
                type="number"
                min={1}
                max={65535}
                value={portInput}
                onChange={(e) => setPortInput(e.target.value)}
                placeholder={t('common.serverPortPlaceholder')}
                className="settings-port-input"
                disabled={serverLoading}
              />
              <button
                className="primary"
                type="submit"
                disabled={serverLoading || savingPort || !portInput.trim()}
              >
                {savingPort ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
          <div className="settings-help">{t('common.serverPortHelp')}</div>
          {override ? (
            <div className="settings-row__message settings-row__message--warning">
              {override.source === 'cli'
                ? t('common.serverPortOverrideCli', { port: override.port })
                : t('common.serverPortOverrideEnv', { port: override.port })}
            </div>
          ) : null}
          {portError ? (
            <div className="settings-row__message settings-row__message--error">
              {portError}
            </div>
          ) : null}
          {portSuccess ? (
            <div className="settings-row__message settings-row__message--success">
              {portSuccess}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
