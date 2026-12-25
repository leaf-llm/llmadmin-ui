import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as adminClient from '../api/adminClient';
import { isDesktopMode, openExternalUrl } from '../api/config';
import packageJson from '../../package.json';

const APP_VERSION = packageJson.version;
const PUBLISHER = 'LLM Admin';
const COPYRIGHT_YEAR = new Date().getFullYear();
const GITHUB_URL = 'https://github.com/leaf-llm/llmadmin-ui';
const FEEDBACK_URL = 'https://github.com/leaf-llm/llmadmin-ui/issues';
const LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/leaf-llm/llmadmin-ui/releases/latest';
const RELEASES_URL = 'https://github.com/leaf-llm/llmadmin-ui/releases/latest';

type UpdateStatus = 'idle' | 'checking' | 'latest' | 'available' | 'error';

type LatestRelease = {
  version: string;
  url: string;
};

function versionParts(value: string): number[] {
  return value
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((part) => {
      const parsed = Number(part);
      return Number.isFinite(parsed) ? parsed : 0;
    });
}

function isNewerVersion(latest: string, current: string): boolean {
  const latestParts = versionParts(latest);
  const currentParts = versionParts(current);
  const length = Math.max(latestParts.length, currentParts.length, 3);
  for (let i = 0; i < length; i += 1) {
    const diff = (latestParts[i] ?? 0) - (currentParts[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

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
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle');
  const [latestRelease, setLatestRelease] = useState<LatestRelease | null>(
    null
  );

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

  const handleCheckForUpdates = async () => {
    setUpdateStatus('checking');
    setLatestRelease(null);
    try {
      const res = await fetch(LATEST_RELEASE_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as {
        tag_name?: unknown;
        html_url?: unknown;
      };
      const version =
        typeof body.tag_name === 'string'
          ? body.tag_name.trim().replace(/^v/i, '')
          : '';
      if (!version) throw new Error('Missing release tag');
      if (isNewerVersion(version, APP_VERSION)) {
        setLatestRelease({
          version,
          url:
            typeof body.html_url === 'string' && body.html_url
              ? body.html_url
              : RELEASES_URL,
        });
        setUpdateStatus('available');
      } else {
        setUpdateStatus('latest');
      }
    } catch {
      setUpdateStatus('error');
    }
  };

  const override = serverInfo?.override;

  return (
    <div className="settings-page">
      <form
        className="settings-card settings-card--compact"
        onSubmit={handleSaveAll}
      >
        {!desktopMode ? (
          <div className="settings-item">
            <div className="settings-row">
              <label
                className="settings-row__label"
                htmlFor="admin-token-input"
              >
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
              <label
                className="settings-row__label"
                htmlFor="gateway-key-input"
              >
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
              <label
                className="settings-row__label"
                htmlFor="server-port-input"
              >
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

      <section
        className="settings-card settings-about"
        aria-labelledby="settings-about-title"
      >
        <div className="settings-about__content">
          <h2 id="settings-about-title" className="settings-about__title">
            {t('common.aboutTitle')}
          </h2>
          <div className="settings-about__meta settings-about__version">
            <span>
              {t('common.aboutVersion')} {APP_VERSION}
            </span>
            {desktopMode ? (
              <>
                <button
                  type="button"
                  className="settings-about__check"
                  onClick={() => void handleCheckForUpdates()}
                  disabled={updateStatus === 'checking'}
                >
                  {updateStatus === 'checking'
                    ? t('common.aboutCheckingUpdate')
                    : t('common.aboutCheckUpdate')}
                </button>
                {updateStatus === 'latest' ? (
                  <span className="settings-about__update">
                    {t('common.aboutUpToDate')}
                  </span>
                ) : null}
                {updateStatus === 'available' && latestRelease ? (
                  <a
                    className="settings-about__update settings-about__update--available"
                    href={latestRelease.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      void openExternalUrl(latestRelease.url);
                    }}
                  >
                    {t('common.aboutUpdateAvailable', {
                      version: latestRelease.version,
                    })}
                  </a>
                ) : null}
                {updateStatus === 'error' ? (
                  <span className="settings-about__update settings-about__update--error">
                    {t('common.aboutUpdateFailed')}
                  </span>
                ) : null}
              </>
            ) : null}
          </div>
          <div className="settings-about__meta">
            {t('common.aboutLicense')}
          </div>
          <div className="settings-about__meta">
            {t('common.aboutCopyright', {
              year: COPYRIGHT_YEAR,
              publisher: PUBLISHER,
            })}
          </div>
          <div className="settings-about__footer">
            <a
              className="settings-about__feedback"
              href={FEEDBACK_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                void openExternalUrl(FEEDBACK_URL);
              }}
            >
              {t('common.aboutFeedback')}
            </a>
            <a
              className="settings-about__link"
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('common.aboutGithub')}
              title={t('common.aboutGithub')}
              onClick={(e) => {
                e.preventDefault();
                void openExternalUrl(GITHUB_URL);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
