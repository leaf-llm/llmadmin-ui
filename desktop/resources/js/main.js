let isWindows = false;
let backendPort = 8700;

Neutralino.init();

Neutralino.events.on('ready', async () => {
  try {
    const kernelInfo = await Neutralino.computer.getKernelInfo();
    isWindows = kernelInfo.variant === 'Windows NT';

    // macOS webview blocks Cmd+C/V/X without a native Edit menu.
    // Intercept keyboard shortcuts and use Neutralino.clipboard API instead.
    if (!isWindows) {
      setupClipboardShortcuts();
    }

    Neutralino.debug.log('Starting backend...', 'INFO');
    await startBackend();
    Neutralino.debug.log('Backend process spawned', 'INFO');
  } catch (err) {
    Neutralino.debug.log('Startup error: ' + err.message, 'ERROR');
    try {
      await Neutralino.os.showMessageBox(
        'Startup Error',
        'Failed to start gateway: ' + (err.message || err),
        'ERROR'
      );
    } catch {
      // showMessageBox may not be available in all modes
    }
  }
});

Neutralino.events.on('windowClose', async () => {
  // Neutralino.app.exit() and execCommand are async IPC — on macOS the WKWebView
  // event loop crashes (objc_exception_rethrow) before they complete.
  // Instead, use a browser-native fetch to tell llm-gateway to kill us.
  // llm-gateway has our PID via --ppid and will SIGTERM us then exit itself.
  try {
    navigator.sendBeacon(`http://127.0.0.1:${backendPort}/shutdown`);
  } catch {
    // Last resort: try normal exit
    Neutralino.app.exit();
  }
});

function setupClipboardShortcuts() {
  document.addEventListener('keydown', async (e) => {
    const isMod = e.metaKey || e.ctrlKey;
    if (!isMod) return;

    const active = document.activeElement;
    const isEditable =
      active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable);
    if (!isEditable) return;

    if (e.key === 'v' || e.key === 'V') {
      e.preventDefault();
      try {
        const text = await Neutralino.clipboard.readText();
        if (text) {
          document.execCommand('insertText', false, text);
        }
      } catch {}
    } else if (e.key === 'c' || e.key === 'C') {
      e.preventDefault();
      try {
        const selected = window.getSelection()?.toString() || '';
        if (selected) {
          await Neutralino.clipboard.writeText(selected);
        }
      } catch {}
    } else if (e.key === 'x' || e.key === 'X') {
      e.preventDefault();
      try {
        const selected = window.getSelection()?.toString() || '';
        if (selected) {
          await Neutralino.clipboard.writeText(selected);
          document.execCommand('delete');
        }
      } catch {}
    } else if (e.key === 'a' || e.key === 'A') {
      e.preventDefault();
      try {
        if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') {
          active.select();
        } else {
          document.execCommand('selectAll');
        }
      } catch {}
    }
  });
}

function toNativePath(path) {
  return isWindows ? String(path).replace(/\//g, '\\') : String(path);
}

function getNeutralinoRuntime() {
  return typeof Neutralino !== 'undefined' ? Neutralino : getNeutralino();
}

async function resolvePath(path) {
  const Neut = getNeutralinoRuntime();
  try {
    if (Neut?.filesystem?.getAbsolutePath) {
      const resolved = await Neut.filesystem.getAbsolutePath(path);
      if (typeof resolved === 'string' && resolved.trim()) {
        return toNativePath(resolved.trim());
      }
    }
  } catch {
    // Fall through to the shell resolver.
  }
  try {
    const result = await Neut?.os?.execCommand(
      isWindows ? `for %I in ("${path}") do @echo %~fI` : `realpath "${path}"`
    );
    const resolved = (result?.stdOut || result?.stdout || '').trim();
    return toNativePath(resolved || path);
  } catch {
    return toNativePath(path);
  }
}

function buildBackendCandidates(binaryName) {
  const candidates = [];
  const add = (value) => {
    if (!value) return;
    const normalized = toNativePath(value);
    if (!candidates.includes(normalized)) candidates.push(normalized);
  };

  const rawPath =
    typeof window !== 'undefined' && typeof window.NL_PATH === 'string'
      ? window.NL_PATH.trim()
      : '';
  if (rawPath) {
    const sep = isWindows ? '\\' : '/';
    const normalizedRaw = toNativePath(rawPath);
    // NL_PATH is documented as the application directory. On Windows it has
    // no trailing separator (e.g. C:\Program Files\App), while other
    // platforms/builds may point at a file or include a trailing slash.
    // Search both the directory itself and its parent so no layout is missed.
    const asDir = /[\\/]$/.test(normalizedRaw)
      ? normalizedRaw
      : normalizedRaw + sep;
    const asFileParent = normalizedRaw.replace(/[^/\\]*$/, '');
    const bases = [asDir];
    if (asFileParent && asFileParent !== asDir) bases.push(asFileParent);

    if (!isWindows) {
      for (const base of [...bases]) {
        if (base.includes('.app/Contents/') && !base.endsWith('MacOS/')) {
          const macBase = base + 'MacOS/';
          if (!bases.includes(macBase)) bases.push(macBase);
        }
      }
    }

    for (const base of bases) {
      add(`${base}${binaryName}`);
      add(`${base}..${sep}${binaryName}`);
      add(`${base}..${sep}..${sep}${binaryName}`);
    }
  }

  // `neu run` serves from desktop/resources while `neu build` puts the app in
  // dist/llm-admin; keep relative fallbacks for dev and unusual launch CWDs.
  add(`./${binaryName}`);
  add(`../${binaryName}`);
  add(`./dist/llm-admin/${binaryName}`);
  return candidates;
}

async function findBackendBinary(candidates) {
  const Neut = getNeutralinoRuntime();
  for (const candidate of candidates) {
    try {
      if (Neut?.filesystem?.getStats) {
        const stats = await Neut.filesystem.getStats(candidate);
        if (stats?.isFile) return candidate;
      }
    } catch {
      // continue to next candidate
    }

    try {
      const check = isWindows
        ? `if exist "${candidate}" echo FOUND`
        : `test -f "${candidate}" && echo FOUND || echo MISSING`;
      const result = await Neut?.os?.execCommand(check);
      const output = (result?.stdOut || result?.stdout || '').trim();
      if (output === 'FOUND') return candidate;
    } catch {
      // continue to next candidate
    }
  }
  return null;
}

async function startBackend() {
  const binaryName = isWindows ? 'llm-gateway.exe' : 'llm-gateway';

  const candidates = buildBackendCandidates(binaryName);
  const backendBinary = await findBackendBinary(candidates);

  if (!backendBinary) {
    throw new Error(
      `Cannot find ${binaryName}. Tried: ${candidates.join(', ')}`
    );
  }

  // Resolve to absolute path so spawnProcess doesn't depend on CWD
  const absPath = await resolvePath(backendBinary);
  Neutralino.debug.log(
    'Backend binary: ' + backendBinary + ' -> ' + absPath,
    'INFO'
  );

  // Desktop app uses ~/.llm-admin/conf.json for unified config.
  // The home dir + path joining helpers come from the Vite-bundled frontend
  // (src/lib/neutralinoHomeDir.ts) — single source of truth, so the desktop
  // launcher and the React UI can never disagree on the path.
  if (typeof window.__getNeutralinoHomeDir !== 'function') {
    throw new Error(
      'Shared home-dir helper not loaded. The Vite bundle must be built before main.js can start the backend.'
    );
  }
  const homeDir = await window.__getNeutralinoHomeDir();
  const configPath = window.__joinPath(homeDir, '.llm-admin', 'conf.json');

  // Ensure the config file exists with default unified format before starting backend
  await ensureConfigExists(configPath);

  try {
    const rawConfig = await Neutralino.filesystem.readFile(configPath);
    const parsedConfig = JSON.parse(rawConfig);
    const configuredPort = Number(parsedConfig?.server?.port);
    if (
      Number.isInteger(configuredPort) &&
      configuredPort >= 1 &&
      configuredPort <= 65535
    ) {
      backendPort = configuredPort;
    }
  } catch {
    // Keep the default port when the config cannot be read.
  }
  window.__LLMADMIN_BACKEND_PORT__ = backendPort;

  const ppidFlag = isWindows ? '' : ` --ppid=${window.NL_PID}`;
  // Plugin code is statically bundled into the binary, so the gateway can
  // run from any CWD. No `cd` needed. Port comes from the config file.
  // `--desktop` disables admin-token auth for the trusted local desktop app.
  const cmd = `"${absPath}" --desktop --headless --quiet-log --config="${configPath}"${ppidFlag}`;
  Neutralino.debug.log('Spawning: ' + cmd, 'INFO');

  const result = await Neutralino.os.spawnProcess(cmd);
  Neutralino.debug.log('Spawn result PID: ' + result.pid, 'INFO');
}

function getNeutralino() {
  return typeof window !== 'undefined' ? window.Neutralino : null;
}

async function ensureConfigExists(configPath) {
  const Neutralino = getNeutralino();
  if (!Neutralino?.filesystem?.getStats) {
    Neutralino?.debug?.log('Neutralino filesystem API not available', 'WARN');
    return;
  }

  // Use Neutralino.filesystem API directly — much faster than execCommand
  // (no PowerShell / sh cold-start), and cross-platform by design.
  const dirPath = configPath.substring(
    0,
    Math.max(configPath.lastIndexOf('/'), configPath.lastIndexOf('\\'))
  );

  // Check if file already exists
  try {
    await Neutralino.filesystem.getStats(configPath);
    Neutralino.debug.log('Config already exists at ' + configPath, 'INFO');
    return;
  } catch {
    // Missing — fall through and create
  }

  // File doesn't exist — create dir and write default.
  try {
    const defaultConfig = {
      settings: {
        plugins_enabled: ['default'],
        credentials: {},
        cache: false,
        integrations: [],
      },
      gateway: {
        providers: {},
        text: {
          activePlan: '1',
          plans: {
            '1': { routing: [], userConfig: null },
            '2': { routing: [], userConfig: null },
            '3': { routing: [], userConfig: null },
          },
        },
      },
      server: { port: 8700, headless: false },
    };
    const jsonStr = JSON.stringify(defaultConfig, null, 2);

    try {
      await Neutralino.filesystem.createDirectory(dirPath);
    } catch (e) {
      // Ignore "already exists" — mkdir is idempotent
      const msg = String(e?.message || e || '').toLowerCase();
      if (!(e?.code === 'NE_FS_DIRCRER' || msg.includes('exists') || msg.includes('eexist'))) {
        throw e;
      }
    }

    await Neutralino.filesystem.writeFile(configPath, jsonStr);
    Neutralino.debug.log('Created default config at ' + configPath, 'INFO');
  } catch (createErr) {
    Neutralino.debug.log('Failed to create config: ' + (createErr?.message || createErr), 'ERROR');
  }
}
