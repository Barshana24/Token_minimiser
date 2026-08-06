'use strict';

/**
 * Options page controller.
 *
 * Notable behaviour: turning Smart Compress on requests the provider's host
 * permission at that moment, from the user's click. Requesting it lazily rather
 * than up front keeps the install-time permission prompt minimal, which matters
 * both for Web Store review and for user trust.
 */
(function () {
  const Compressor = window.PM_Compressor;
  const Storage = window.PM_Storage;
  const DEFAULT_MODELS = { openai: 'gpt-4o-mini', anthropic: 'claude-haiku-4-5-20251001' };
  const PROVIDER_ORIGINS = {
    openai: 'https://api.openai.com/*',
    anthropic: 'https://api.anthropic.com/*'
  };
  const KEY_HINTS = {
    openai: 'Create one at platform.openai.com under API keys. Stored locally on this computer only, never synced.',
    anthropic: 'Create one at console.anthropic.com under API keys. Stored locally on this computer only, never synced.'
  };

  const el = {
    welcome: document.getElementById('welcome'),
    enabled: document.getElementById('enabled'),
    showFloatingButton: document.getElementById('showFloatingButton'),
    tiers: Array.from(document.querySelectorAll('input[name="tier"]')),
    preview: document.getElementById('preview'),
    previewMeta: document.getElementById('previewMeta'),
    previewText: document.getElementById('previewText'),
    smartEnabled: document.getElementById('smartEnabled'),
    smartBody: document.getElementById('smartBody'),
    provider: document.getElementById('provider'),
    apiKey: document.getElementById('apiKey'),
    toggleKey: document.getElementById('toggleKey'),
    keyHint: document.getElementById('keyHint'),
    model: document.getElementById('model'),
    testKey: document.getElementById('testKey'),
    testResult: document.getElementById('testResult'),
    denylist: document.getElementById('denylist'),
    stats: document.getElementById('stats'),
    resetStats: document.getElementById('resetStats'),
    saveState: document.getElementById('saveState'),
    version: document.getElementById('version')
  };

  let settings = null;
  let savedFlashTimer = 0;
  // One timer per field. A single shared timer meant typing in a second field
  // within the debounce window cancelled the first field's pending write.
  const saveTimers = Object.create(null);

  function flashSaved(message) {
    el.saveState.textContent = message || 'Saved';
    clearTimeout(savedFlashTimer);
    savedFlashTimer = setTimeout(() => { el.saveState.textContent = ''; }, 1800);
  }

  async function save(patch, message) {
    settings = await Storage.setSettings(patch);
    flashSaved(message);
  }

  function debouncedSave(field, patch, message) {
    clearTimeout(saveTimers[field]);
    saveTimers[field] = setTimeout(() => save(patch, message), 400);
  }

  function sendMessage(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(payload, (response) => {
        void chrome.runtime.lastError;
        resolve(response);
      });
    });
  }

  /* ----------------------------------------------------------- rendering    */

  function renderPreview() {
    const tier = (el.tiers.find((t) => t.checked) || {}).value || 'balanced';
    const result = Compressor.compress(el.preview.value, { aggressiveness: tier });
    el.previewText.textContent = result.text || '—';
    el.previewMeta.textContent = result.savedTokens > 0
      ? `−${result.savedTokens} tokens · ${result.savedPercent}% smaller · ${result.originalTokens} → ${result.compressedTokens} estimated`
      : 'Nothing to cut in this text.';
  }

  function renderSmartBody() {
    el.smartBody.setAttribute('data-disabled', el.smartEnabled.checked ? '0' : '1');
    const provider = el.provider.value;
    el.keyHint.textContent = KEY_HINTS[provider] || '';
    el.model.placeholder = DEFAULT_MODELS[provider] || '';
    el.apiKey.placeholder = provider === 'anthropic' ? 'sk-ant-…' : 'sk-…';
  }

  function renderStats() {
    const stats = settings.stats || {};
    const original = stats.totalOriginalTokens || 0;
    const compressed = stats.totalCompressedTokens || 0;
    const saved = Math.max(0, original - compressed);
    const percent = original ? Math.round((saved / original) * 100) : 0;

    const cards = [
      { value: saved.toLocaleString(), label: 'tokens saved (estimated)', good: true },
      { value: (stats.totalRuns || 0).toLocaleString(), label: 'prompts shrunk' },
      { value: percent + '%', label: 'average reduction', good: percent > 0 },
      {
        value: stats.since ? new Date(stats.since).toLocaleDateString() : '—',
        label: 'counting since'
      }
    ];

    el.stats.replaceChildren();
    for (const card of cards) {
      const wrap = document.createElement('div');
      wrap.className = 'stat';
      const value = document.createElement('div');
      value.className = 'stat-value' + (card.good ? ' good' : '');
      value.textContent = card.value;
      const label = document.createElement('div');
      label.className = 'stat-label';
      label.textContent = card.label;
      wrap.append(value, label);
      el.stats.appendChild(wrap);
    }
  }

  function renderAll() {
    el.enabled.checked = settings.enabled;
    el.showFloatingButton.checked = settings.showFloatingButton;
    for (const radio of el.tiers) radio.checked = radio.value === settings.aggressiveness;
    el.smartEnabled.checked = Boolean(settings.smartCompress.enabled);
    el.provider.value = settings.smartCompress.provider || 'openai';
    el.apiKey.value = settings.smartCompress.apiKey || '';
    el.model.value = settings.smartCompress.model || '';
    el.denylist.value = (settings.siteDenylist || []).join('\n');
    renderSmartBody();
    renderPreview();
    renderStats();
  }

  /* --------------------------------------------------- permissions & test   */

  /**
   * Resolves { granted, error }. The error is kept rather than swallowed so a
   * genuine failure ("must be called during a user gesture", which a <select>
   * change can hit once transient activation expires) is not reported to the
   * user as though they had declined the prompt.
   */
  function requestProviderPermission(provider) {
    const origin = PROVIDER_ORIGINS[provider];
    return new Promise((resolve) => {
      chrome.permissions.request({ origins: [origin] }, (granted) => {
        const lastError = chrome.runtime.lastError;
        resolve({ granted: Boolean(granted), error: lastError ? lastError.message : '' });
      });
    });
  }

  async function onSmartToggle() {
    if (!el.smartEnabled.checked) {
      await save({ smartCompress: { enabled: false } }, 'Smart Compress off');
      renderSmartBody();
      return;
    }

    const provider = el.provider.value;
    const { granted, error } = await requestProviderPermission(provider);
    if (!granted) {
      el.smartEnabled.checked = false;
      renderSmartBody();
      setTestResult('error', error
        ? 'Chrome could not show the permission prompt: ' + error + ' Try clicking the toggle again.'
        : 'Smart Compress needs permission to reach the provider’s API. It stays off until you allow it.');
      return;
    }
    await save({ smartCompress: { enabled: true, provider } }, 'Smart Compress on');
    renderSmartBody();
  }

  /**
   * Switching provider while Smart Compress is on needs the NEW origin granted.
   * Without this the toggle keeps reading "on" while every run silently falls
   * back to local, and toggling off and on again is the only way out.
   */
  async function onProviderChange() {
    const provider = el.provider.value;
    renderSmartBody();
    setTestResult('pending', '');

    if (!el.smartEnabled.checked) {
      await save({ smartCompress: { provider } });
      return;
    }

    const { granted, error } = await requestProviderPermission(provider);
    if (!granted) {
      el.provider.value = settings.smartCompress.provider || 'openai';
      renderSmartBody();
      setTestResult('error', error
        ? 'Chrome could not show the permission prompt: ' + error + ' The provider was left unchanged; try again.'
        : 'Permission for that provider was declined, so the provider was left unchanged.');
      return;
    }
    await save({ smartCompress: { provider } });
  }

  function setTestResult(state, message, sample) {
    el.testResult.setAttribute('data-state', state);
    el.testResult.replaceChildren();
    const line = document.createElement('div');
    line.textContent = message;
    el.testResult.appendChild(line);
    if (sample) {
      const code = document.createElement('code');
      code.textContent = sample;
      el.testResult.appendChild(code);
    }
  }

  async function onTestKey() {
    const apiKey = el.apiKey.value.trim();
    if (!apiKey) {
      setTestResult('error', 'Enter an API key first.');
      return;
    }
    const provider = el.provider.value;
    const { granted, error } = await requestProviderPermission(provider);
    if (!granted) {
      setTestResult('error', error
        ? 'Chrome could not show the permission prompt: ' + error
        : 'Permission to reach the provider’s API was declined.');
      return;
    }

    el.testKey.disabled = true;
    setTestResult('pending', 'Sending one short test prompt…');

    const response = await sendMessage({
      type: 'PM_TEST_KEY',
      provider,
      apiKey,
      model: el.model.value.trim()
    });

    el.testKey.disabled = false;
    if (response && response.ok) {
      setTestResult('ok', 'Working. The model compressed the test prompt to:', response.sample);
    } else {
      setTestResult('error', (response && response.error) || 'The request failed. Check the key, the model name, and your billing status.');
    }
  }

  /* -------------------------------------------------------------- wiring    */

  function parseDenylist(raw) {
    return raw
      .split(/[\n,]+/)
      .map((line) => line.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
      .filter(Boolean)
      .filter((value, index, all) => all.indexOf(value) === index);
  }

  async function init() {
    settings = await Storage.getSettings();
    renderAll();

    const manifest = chrome.runtime.getManifest();
    el.version.textContent = 'Version ' + manifest.version;

    if (new URLSearchParams(location.search).get('welcome') === '1') {
      el.welcome.hidden = false;
    }

    el.enabled.addEventListener('change', () => save({ enabled: el.enabled.checked }));
    el.showFloatingButton.addEventListener('change', () => save({ showFloatingButton: el.showFloatingButton.checked }));

    for (const radio of el.tiers) {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        save({ aggressiveness: radio.value });
        renderPreview();
      });
    }

    el.preview.addEventListener('input', renderPreview);

    el.smartEnabled.addEventListener('change', onSmartToggle);

    el.provider.addEventListener('change', onProviderChange);

    el.apiKey.addEventListener('input', () => {
      debouncedSave('apiKey', { smartCompress: { apiKey: el.apiKey.value.trim() } }, 'API key saved locally');
    });

    el.toggleKey.addEventListener('click', () => {
      const showing = el.apiKey.type === 'text';
      el.apiKey.type = showing ? 'password' : 'text';
      el.toggleKey.textContent = showing ? 'Show' : 'Hide';
    });

    el.model.addEventListener('input', () => {
      debouncedSave('model', { smartCompress: { model: el.model.value.trim() } });
    });

    el.testKey.addEventListener('click', onTestKey);

    el.denylist.addEventListener('input', () => {
      debouncedSave('denylist', { siteDenylist: parseDenylist(el.denylist.value) }, 'Site list saved');
    });

    el.resetStats.addEventListener('click', async () => {
      settings = await Storage.resetStats();
      renderStats();
      await sendMessage({ type: 'PM_REFRESH_BADGE' });
      flashSaved('Counter reset');
    });
  }

  init();
})();
