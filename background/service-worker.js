/**
 * PromptShrink background service worker.
 *
 * Responsibilities:
 *   - Own the only network egress in the extension (Smart Compress). Content
 *     scripts never call an API directly, so the page's own CSP and any page
 *     script cannot observe or interfere with the request.
 *   - Route the keyboard command and context-menu action to the active tab.
 *   - Maintain the aggregate savings counter and the toolbar badge.
 */

importScripts(
  '../lib/rules.js',
  '../lib/tokenizer.js',
  '../lib/compressor.js',
  '../lib/storage.js',
  '../lib/ai-rewrite.js'
);

const Storage = self.PM_Storage;
const Compressor = self.PM_Compressor;
const Tokenizer = self.PM_Tokenizer;
const AIRewrite = self.PM_AIRewrite;

const CONTEXT_MENU_ID = 'promptshrink-minimize-selection';

/* ---------------------------------------------------------------- lifecycle */

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: 'Minimize this prompt with PromptShrink',
    contexts: ['editable']
  }, () => void chrome.runtime.lastError);

  if (details.reason === 'install') {
    Storage.setSettings({ stats: { since: new Date().toISOString() } });
    chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html?welcome=1') });
  }
  refreshBadge();
});

chrome.runtime.onStartup.addListener(refreshBadge);

/* ------------------------------------------------------------------- badge  */

async function refreshBadge() {
  const settings = await Storage.getSettings();
  const saved = Math.max(
    0,
    (settings.stats.totalOriginalTokens || 0) - (settings.stats.totalCompressedTokens || 0)
  );
  const label = saved > 0 ? Tokenizer.formatTokenCount(saved) : '';
  chrome.action.setBadgeBackgroundColor({ color: '#1f9d61' });
  chrome.action.setBadgeText({ text: label });
  chrome.action.setTitle({
    title: saved > 0
      ? `PromptShrink — ~${saved.toLocaleString()} tokens saved so far`
      : 'PromptShrink — Minimize this prompt'
  });
}

/* ------------------------------------------------------- command / menu     */

function tellTabToMinimize(tabId) {
  if (typeof tabId !== 'number') return;
  chrome.tabs.sendMessage(tabId, { type: 'PM_MINIMIZE_FOCUSED' }, () => {
    // A tab with no content script (chrome:// page, PDF viewer, store page)
    // rejects the message. Swallow it — nothing to do there.
    void chrome.runtime.lastError;
  });
}

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'minimize-focused-field') return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs && tabs[0]) tellTabToMinimize(tabs[0].id);
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !tab) return;
  tellTabToMinimize(tab.id);
});

/* ---------------------------------------------------------- message router  */

async function handleCompress(payload) {
  const settings = await Storage.getSettings();
  const tier = payload.aggressiveness || settings.aggressiveness;
  const local = Compressor.compress(payload.text || '', { aggressiveness: tier });

  const wantsSmart = payload.smart === true
    || (payload.smart !== false && settings.smartCompress.enabled === true);

  if (!wantsSmart || !settings.smartCompress.apiKey) {
    return { ok: true, mode: 'local', result: local };
  }

  const granted = await ensureHostPermission(settings.smartCompress.provider);
  if (!granted) {
    return {
      ok: true,
      mode: 'local',
      result: local,
      warning: 'Smart Compress needs network access for that provider. Re-enable it in Options to grant permission.'
    };
  }

  const ai = await AIRewrite.smartCompress(local.text, settings.smartCompress);
  if (!ai.ok) {
    return { ok: true, mode: 'local', result: local, warning: 'Smart Compress failed: ' + ai.error };
  }

  const aiTokens = Tokenizer.estimateTokens(ai.text);
  // Trust whichever pass actually produced fewer tokens.
  if (aiTokens >= local.compressedTokens) {
    return { ok: true, mode: 'local', result: local, warning: 'Smart Compress could not beat the local result.' };
  }

  return {
    ok: true,
    mode: 'smart',
    result: {
      original: local.original,
      text: ai.text,
      originalTokens: local.originalTokens,
      compressedTokens: aiTokens,
      savedTokens: Math.max(0, local.originalTokens - aiTokens),
      savedPercent: Tokenizer.percentSaved(local.originalTokens, aiTokens),
      stats: local.stats
    }
  };
}

function ensureHostPermission(provider) {
  const origin = provider === 'anthropic'
    ? 'https://api.anthropic.com/*'
    : 'https://api.openai.com/*';
  return new Promise((resolve) => {
    chrome.permissions.contains({ origins: [origin] }, (has) => resolve(Boolean(has)));
  });
}

async function handleRecordUsage(payload) {
  await Storage.recordUsage(payload.originalTokens || 0, payload.compressedTokens || 0);
  await refreshBadge();
  return { ok: true };
}

async function handleTestKey(payload) {
  const probe = await AIRewrite.smartCompress(
    'Could you please tell me, in order to be clear, what the capital of France is? Thanks!',
    { provider: payload.provider, apiKey: payload.apiKey, model: payload.model }
  );
  return probe.ok
    ? { ok: true, sample: probe.text }
    : { ok: false, error: probe.error };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  switch (message.type) {
    case 'PM_COMPRESS':
      handleCompress(message)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
      return true;

    case 'PM_RECORD_USAGE':
      handleRecordUsage(message)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
      return true;

    case 'PM_TEST_KEY':
      handleTestKey(message)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
      return true;

    case 'PM_REFRESH_BADGE':
      refreshBadge().then(() => sendResponse({ ok: true }));
      return true;

    case 'PM_OPEN_OPTIONS':
      chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
      return false;

    default:
      return false;
  }
});
