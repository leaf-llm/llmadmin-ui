import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as adminClient from '../api/adminClient';
import { isDesktopMode } from '../api/config';

type TokenInfo = {
  configured: boolean;
  source: 'config' | 'env' | 'none';
  masked?: string;
};

type GatewayKeyInfo = TokenInfo;

type ServerInfo = adminClient.ServerSettings;

export default function SettingsPage() {
  const { t } = useTranslation();
  const desktopMode = isDesktopMode();

  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const [tokenLoading, setTokenLoading] = useState(!desktopMode);
  const [token, setToken] = useState('');
  const [initialToken, setInitialToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [gatewayKeyInfo, setGatewayKeyInfo] = useState<GatewayKeyInfo | null>(
    null
  );
  const [gatewayKeyLoading, setGatewayKeyLoading] = useState(!desktopMode);
  const [gatewayKey, setGatewayKey] = useState('');
  const [initialGatewayKey, setInitialGatewayKey] = useState('');
  const [showGatewayKey, setShowGatewayKey] = useState(false);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [serverLoading, setServerLoading] = useState(true);
  const [portInput, setPortInput] = useState('');
  const [initialPort, setInitialPort] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!desktopMode) {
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
          setToken(res.token ?? '');
          setInitialToken((res.token ?? '').trim());
        } catch (e: any) {
          if (!cancelled) setError(e?.message ?? String(e));
        } finally {
          if (!cancelled) setTokenLoading(false);
        }
      })();

      (async () => {
        setGatewayKeyLoading(true);
        try {
          const res = await adminClient.getGatewayKeySettings();
          if (cancelled) return;
          setGatewayKeyInfo({
            configured: res.configured,
            source: res.source,
            masked: res.masked,
          });
          setGatewayKey(res.token ?? '');
          setInitialGatewayKey((res.token ?? '').trim());
        } catch (e: any) {
          if (!cancelled) setError(e?.message ?? String(e));
        } finally {
          if (!cancelled) setGatewayKeyLoading(false);
        }
      })();
    }

    (async () => {
      setServerLoading(true);
      try {
        const res = await adminClient.getServerSettings();
        if (cancelled) return;
        setServerInfo(res);
        setPortInput(String(res.port));
        setInitialPort(String(res.port));
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? String(e));
      } finally {
        if (!cancelled) setServerLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const tokenChanged =
    !tokenLoading && token.trim() !== initialToken;
  const gatewayKeyChanged =
    !gatewayKeyLoading && gatewayKey.trim() !== initialGatewayKey;
  const portChanged =
    !serverLoading && portInput.trim() !== initialPort;
  const hasChanges = tokenChanged || gatewayKeyChanged || portChanged;

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const nextToken = token.trim();
    if (tokenChanged && !nextToken) {
      setError(t('common.adminTokenRequired'));
      return;
    }
    const nextGatewayKey = gatewayKey.trim();
    if (gatewayKeyChanged && !nextGatewayKey) {
      setError(t('common.gatewayKeyRequired'));
      return;
    }
    const nextPort = Number(portInput);
    if (
      portChanged &&
      (!Number.isInteger(nextPort) || nextPort < 1 || nextPort > 65535)
    ) {
      setError(t('common.serverPortInvalid'));
      return;
    }

    setSaving(true);
    try {
      let tokenSaved = false;
      let gatewayKeySaved = false;
      let portSaved: number | null = null;

      if (tokenChanged) {
        const res = await adminClient.updateAdminTokenSetting(nextToken);
        adminClient.setAdminToken(nextToken);
        setTokenInfo({
          configured: res.configured,
          source: res.source,
          masked: res.masked,
        });
        setToken(res.token ?? nextToken);
        setInitialToken((res.token ?? nextToken).trim());
        tokenSaved = true;
      }

      if (gatewayKeyChanged) {
        const res = await adminClient.updateGatewayKeySetting(nextGatewayKey);
        setGatewayKeyInfo({
          configured: res.configured,
          source: res.source,
          masked: res.masked,
        });
        setGatewayKey(res.token ?? nextGatewayKey);
        setInitialGatewayKey((res.token ?? nextGatewayKey).trim());
        gatewayKeySaved = true;
      }

      if (portChanged) {
        const res = await adminClient.updateServerPort(nextPort);
        setServerInfo(res);
        setPortInput(String(res.port));
        setInitialPort(String(res.port));
        portSaved = res.port;
      }

      if (portSaved !== null) {
        setSuccess(t('common.serverPortSaved', { port: portSaved }));
      } else if (tokenSaved || gatewayKeySaved) {
        setSuccess(t('common.settingsSaved'));
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const override = serverInfo?.override;

  return (
    <form
      className="settings-page settings-card settings-card--compact"
      onSubmit={handleSaveAll}
    >
      {!desktopMode ? (
        <div className="settings-item">
          <div className="settings-row">
            <label className="settings-row__label" htmlFor="admin-token-input">
              {t('common.adminTokenTitle')}
            </label>
            <div className="settings-row__control">
              <div className="settings-input-wrap">
                <input
                  id="admin-token-input"
                  type={showToken ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={t('common.adminTokenPlaceholder')}
                  disabled={tokenLoading}
                />
                <button
                  type="button"
                  className="settings-eye"
                  onClick={() => setShowToken((visible) => !visible)}
                  aria-label={
                    showToken
                      ? t('common.adminTokenHide')
                      : t('common.adminTokenShow')
                  }
                  title={
                    showToken
                      ? t('common.adminTokenHide')
                      : t('common.adminTokenShow')
                  }
                  disabled={tokenLoading}
                >
                  {showToken ? (
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>
          <div className="settings-help">{t('common.adminTokenHelp')}</div>
        </div>
      ) : null}

      {!desktopMode ? (
        <div className="settings-item">
          <div className="settings-row">
            <label className="settings-row__label" htmlFor="gateway-key-input">
              {t('common.gatewayKeyTitle')}
            </label>
            <div className="settings-row__control">
              <div className="settings-input-wrap">
                <input
                  id="gateway-key-input"
                  type={showGatewayKey ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={gatewayKey}
                  onChange={(e) => setGatewayKey(e.target.value)}
                  placeholder={t('common.gatewayKeyPlaceholder')}
                  disabled={gatewayKeyLoading}
                />
                <button
                  type="button"
                  className="settings-eye"
                  onClick={() => setShowGatewayKey((visible) => !visible)}
                  aria-label={
                    showGatewayKey
                      ? t('common.gatewayKeyHide')
                      : t('common.gatewayKeyShow')
                  }
                  title={
                    showGatewayKey
                      ? t('common.gatewayKeyHide')
                      : t('common.gatewayKeyShow')
                  }
                  disabled={gatewayKeyLoading}
                >
                  {showGatewayKey ? (
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>
          <div className="settings-help">{t('common.gatewayKeyHelp')}</div>
        </div>
      ) : null}

      {!override ? (
      <div className="settings-item">
        <div className="settings-row">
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
          </div>
        </div>
        <div className="settings-help">{t('common.serverPortHelp')}</div>
      </div>
      ) : null}

      {error ? (
        <div className="settings-row__message settings-row__message--error">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="settings-row__message settings-row__message--success">
          {success}
        </div>
      ) : null}

      <div className="settings-actions">
        <button
          className="primary"
          type="submit"
          disabled={
            saving ||
            tokenLoading ||
            gatewayKeyLoading ||
            serverLoading ||
            !hasChanges
          }
        >
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </div>
    </form>
  );
}
