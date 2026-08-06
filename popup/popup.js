'use strict';

/**
 * Popup controller. Provides the paste-and-shrink path (works even on pages
 * where a content script cannot run, e.g. chrome:// or the Web Store) plus the
 * global on/off switch and lifetime savings readout.
 */
(function () {
  const Compressor = window.PM_Compressor;
  const Tokenizer = window.PM_Tokenizer;
  const Storage = window.PM_Storage;

  const el = {
    enabled: document.getElementById('enabled'),
    enabledLabel: document.getElementById('enabledLabel'),
    statSaved: document.getElementById('statSaved'),
    statSub: document.getElementById('statSub'),
    input: document.getElementById('input'),
    inputCount: document.getElementById('inputCount'),
    shrink: document.getElementById('shrink'),
    result: document.getElementById('result'),
    resultDelta: document.getElementById('resultDelta'),
    resultMeta: document.getElementById('resultMeta'),
    resultWarn: document.getElementById('resultWarn'),
    output: document.getElementById('output'),
    copy: document.getElementById('copy'),
    replace: document.getElementById('replace'),
    openOptions: document.getElementById('openOptions'),
    disableSite: document.getElementById('disableSite'),
    status: document.getElementById('status'),
    segButtons: Array.from(document.querySelectorAll('.seg-btn'))
  };

  let settings = null;
  let currentTab = null;
  let statusTimer = 0;

  function setStatus(message, isWarning) {
    el.status.textContent = message || '';
    el.status.style.color = isWarning ? 'var(--warn)' : 'var(--accent-bright)';
    clearTimeout(statusTimer);
    if (message) statusTimer = setTimeout(() => { el.status.textContent = ''; }, 3200);
  }

  function sendMessage(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(payload, (response) => {
        void chrome.runtime.lastError;
        resolve(response);
      });
    });
  }

  function renderStats() {
    const stats = settings.stats || {};
    const saved = Math.max(0, (stats.totalOriginalTokens || 0) - (stats.totalCompressedTokens || 0));
    el.statSaved.textContent = saved.toLocaleString();

    if (!stats.totalRuns) {
      el.statSub.textContent = 'No prompts shrunk yet.';
      return;
    }
    const avg = stats.totalOriginalTokens
      ? Math.round((saved / stats.totalOriginalTokens) * 100)
      : 0;
    const runs = stats.totalRuns.toLocaleString();
    el.statSub.textContent = `${runs} prompt${stats.totalRuns === 1 ? '' : 's'} shrunk · ${avg}% average reduction`;
  }

  function renderTier() {
    for (const btn of el.segButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.tier === settings.aggressiveness));
    }
  }

  function renderEnabled() {
    el.enabled.checked = settings.enabled;
    el.enabledLabel.textContent = settings.enabled ? 'On' : 'Off';
  }

  function renderInputCount() {
    const tokens = Tokenizer.estimateTokens(el.input.value);
    el.inputCount.textContent = tokens === 1 ? '1 token' : `${tokens} tokens`;
    el.shrink.disabled = !el.input.value.trim();
  }

  async function runShrink() {
    const text = el.input.value;
    if (!text.trim()) return;

    el.shrink.disabled = true;
    el.shrink.textContent = 'Shrinking…';

    const response = await sendMessage({
      type: 'PM_COMPRESS',
      text,
      aggressiveness: settings.aggressiveness
    });

    el.shrink.textContent = 'Shrink';
    el.shrink.disabled = false;

    // If the worker is unreachable for any reason, compress locally right here
    // so the popup is never a dead end.
    const result = (response && response.ok && response.result)
      ? response.result
      : Compressor.compress(text, { aggressiveness: settings.aggressiveness });
    const mode = (response && response.mode) || 'local';
    const warning = (response && response.warning) || '';

    el.output.value = result.text;
    el.resultDelta.textContent = result.savedTokens > 0
      ? `−${result.savedTokens} tokens (${result.savedPercent}%)`
      : 'No safe cuts found';
    el.resultMeta.textContent = `${result.originalTokens} → ${result.compressedTokens} est.`
      + (mode === 'smart' ? ' · Smart' : '');

    if (warning) {
      el.resultWarn.textContent = warning;
      el.resultWarn.hidden = false;
    } else {
      el.resultWarn.hidden = true;
    }

    el.result.hidden = false;

    if (result.savedTokens > 0) {
      await sendMessage({
        type: 'PM_RECORD_USAGE',
        originalTokens: result.originalTokens,
        compressedTokens: result.compressedTokens
      });
      settings = await Storage.getSettings();
      renderStats();
    }
  }

  async function copyOutput() {
    if (!el.output.value) return;
    try {
      await navigator.clipboard.writeText(el.output.value);
      setStatus('Copied to clipboard.');
    } catch (_) {
      el.output.select();
      setStatus('Press Ctrl+C to copy.', true);
    }
  }

  async function replaceInPage() {
    if (!el.output.value || !currentTab) return;
    const text = el.output.value;

    try {
      const injection = await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        args: [text],
        func: (newText) => {
          function isEditable(node) {
            if (!node || node.nodeType !== 1) return false;
            if (node.isContentEditable) return true;
            if (node.tagName === 'TEXTAREA') return !node.disabled && !node.readOnly;
            if (node.tagName === 'INPUT') {
              const type = (node.getAttribute('type') || 'text').toLowerCase();
              return ['text', 'search', 'url', 'email', 'tel', ''].includes(type) && !node.disabled && !node.readOnly;
            }
            return false;
          }

          const candidates = Array.from(
            document.querySelectorAll('textarea, input, [contenteditable="true"], [contenteditable=""]')
          ).filter((node) => {
            if (!isEditable(node)) return false;
            const rect = node.getBoundingClientRect();
            return rect.width > 40 && rect.height > 12;
          });

          if (!candidates.length) return { ok: false, error: 'no-field' };
          candidates.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return (rb.width * rb.height) - (ra.width * ra.height);
          });

          const target = candidates[0];
          target.focus();

          if (target.isContentEditable) {
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(target);
            selection.removeAllRanges();
            selection.addRange(range);
            let ok = false;
            try { ok = document.execCommand('insertText', false, newText); } catch (_) { ok = false; }
            if (!ok) {
              target.textContent = newText;
              target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: newText }));
            }
            return { ok: true };
          }

          const proto = target.tagName === 'TEXTAREA'
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
          const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
          if (descriptor && descriptor.set) descriptor.set.call(target, newText);
          else target.value = newText;
          target.dispatchEvent(new Event('input', { bubbles: true }));
          target.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true };
        }
      });

      const outcome = injection && injection[0] && injection[0].result;
      if (outcome && outcome.ok) {
        setStatus('Placed in the page’s text box.');
        setTimeout(() => window.close(), 700);
      } else {
        setStatus('No text box found on that page. Copy instead.', true);
      }
    } catch (_) {
      setStatus('This page does not allow extensions to type into it.', true);
    }
  }

  async function toggleSiteDisabled() {
    if (!currentTab || !currentTab.url) return;
    let hostname = '';
    try { hostname = new URL(currentTab.url).hostname; } catch (_) { /* not a normal page */ }
    if (!hostname) {
      setStatus('Nothing to turn off on this page.', true);
      return;
    }

    const host = hostname.toLowerCase();
    const list = Array.isArray(settings.siteDenylist) ? settings.siteDenylist.slice() : [];

    // Match the same way isSiteDenied does, including the parent-domain rule.
    // Matching only exact entries made this a one-way switch: on app.example.com
    // with example.com listed, the button read "turn back on" but each click
    // appended another entry instead of removing the one in effect.
    const covering = list.filter((entry) => {
      const needle = String(entry).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
      return needle && (host === needle || host.endsWith('.' + needle));
    });

    if (covering.length) {
      const remaining = list.filter((entry) => !covering.includes(entry));
      settings = await Storage.setSettings({ siteDenylist: remaining });
      el.disableSite.textContent = 'Turn off on this site';
      const removed = covering.join(', ');
      setStatus(`Turned back on (removed ${removed}). Reload the tab.`);
    } else {
      list.push(host);
      settings = await Storage.setSettings({ siteDenylist: list });
      el.disableSite.textContent = 'Turn back on for this site';
      setStatus(`Turned off for ${host}. Reload the tab.`);
    }
  }

  async function init() {
    settings = await Storage.getSettings();
    renderEnabled();
    renderStats();
    renderTier();
    renderInputCount();

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tabs && tabs[0];
    if (currentTab && currentTab.url) {
      try {
        const hostname = new URL(currentTab.url).hostname;
        if (Storage.isSiteDenied(hostname, settings)) {
          el.disableSite.textContent = 'Turn back on for this site';
        }
      } catch (_) { /* chrome:// and friends have no useful hostname */ }
    }

    el.enabled.addEventListener('change', async () => {
      settings = await Storage.setSettings({ enabled: el.enabled.checked });
      renderEnabled();
      setStatus(settings.enabled ? 'PromptShrink is on.' : 'PromptShrink is off.');
    });

    for (const btn of el.segButtons) {
      btn.addEventListener('click', async () => {
        settings = await Storage.setSettings({ aggressiveness: btn.dataset.tier });
        renderTier();
        if (el.input.value.trim() && !el.result.hidden) runShrink();
      });
    }

    el.input.addEventListener('input', renderInputCount);
    el.input.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runShrink();
      }
    });

    el.shrink.addEventListener('click', runShrink);
    el.copy.addEventListener('click', copyOutput);
    el.replace.addEventListener('click', replaceInPage);
    el.disableSite.addEventListener('click', toggleSiteDisabled);
    el.openOptions.addEventListener('click', () => chrome.runtime.openOptionsPage());

    // Prefill from the clipboard is intentionally NOT done: reading the
    // clipboard without an explicit user gesture is a privacy smell and would
    // widen the permission set for no real gain.
    el.input.focus();
  }

  init();
})();
