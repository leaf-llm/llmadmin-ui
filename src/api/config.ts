const DEFAULT_BACKEND_PORT = 8700;

export function isDesktopMode(): boolean {
  return typeof window !== 'undefined' && !!(window as any).NL_PORT;
}

export function getBackendPort(): number {
  if (typeof window !== 'undefined') {
    const injected = Number((window as any).__LLMADMIN_BACKEND_PORT__);
    if (Number.isInteger(injected) && injected >= 1 && injected <= 65535) {
      return injected;
    }
  }
  return DEFAULT_BACKEND_PORT;
}

export function getApiBaseUrl(): string {
  if (isDesktopMode()) {
    return `http://127.0.0.1:${getBackendPort()}`;
  }
  return '';
}

export async function openExternalUrl(url: string) {
  if (isDesktopMode()) {
    try {
      const Neutralino = (window as any).Neutralino;
      if (Neutralino?.os?.open) {
        await Neutralino.os.open(url);
      }
    } catch {
      window.open(url, '_blank');
    }
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
