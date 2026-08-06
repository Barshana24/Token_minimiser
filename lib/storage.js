/**
 * Thin wrapper around chrome.storage.local. Used identically from the
 * background worker, the content script, the popup, and the options page —
 * chrome.storage.local is directly available in all four contexts, so no
 * message-passing indirection is needed just to read/write settings.
 *
 * Everything lives in storage.local (never storage.sync) on purpose: the
 * Smart Compress API key must never leave this one browser installation via
 * Chrome's account sync. See docs/PRIVACY_POLICY.md.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'pm_settings';

  const DEFAULTS = {
    enabled: true,
    aggressiveness: 'balanced', // 'light' | 'balanced' | 'aggressive'
    showFloatingButton: true,
    siteDenylist: [],
    smartCompress: {
      enabled: false,
      provider: 'openai', // 'openai' | 'anthropic'
      apiKey: '',
      model: ''
    },
    stats: {
      totalRuns: 0,
      totalOriginalTokens: 0,
      totalCompressedTokens: 0,
      since: null
    }
  };

  function deepMerge(base, patch) {
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
      return patch === undefined ? base : patch;
    }
    const result = Object.assign({}, base);
    for (const key of Object.keys(patch)) {
      if (
        typeof base[key] === 'object' && base[key] !== null && !Array.isArray(base[key]) &&
        typeof patch[key] === 'object' && patch[key] !== null && !Array.isArray(patch[key])
      ) {
        result[key] = deepMerge(base[key], patch[key]);
      } else {
        result[key] = patch[key];
      }
    }
    return result;
  }

  function getSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (data) => {
        const stored = (data && data[STORAGE_KEY]) || {};
        resolve(deepMerge(DEFAULTS, stored));
      });
    });
  }

  // Every write is a read-modify-write, so concurrent callers would clobber each
  // other: two tabs shrinking at once, or the popup recording usage while a
  // content script does the same, would lose one of the increments. Serializing
  // through a single chain makes each write see the previous one's result.
  let writeQueue = Promise.resolve();

  function enqueue(task) {
    // Run on both settle paths, so one failed write never stalls the queue.
    const result = writeQueue.then(task, task);
    writeQueue = result.catch(() => {});
    return result;
  }

  function applyPatch(patch) {
    return getSettings().then((current) => {
      const next = deepMerge(current, patch);
      return new Promise((resolve) => {
        chrome.storage.local.set({ [STORAGE_KEY]: next }, () => resolve(next));
      });
    });
  }

  function setSettings(patch) {
    return enqueue(() => applyPatch(patch));
  }

  /**
   * For writes whose new value depends on the current one (counters). The read
   * has to happen inside the queue, otherwise concurrent callers all read the
   * same starting value and each increment overwrites the last.
   */
  function updateSettings(computePatch) {
    return enqueue(() => getSettings().then((current) => applyPatch(computePatch(current))));
  }

  function onSettingsChanged(callback) {
    const listener = (changes, areaName) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
      callback(deepMerge(DEFAULTS, changes[STORAGE_KEY].newValue || {}));
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  function recordUsage(originalTokens, compressedTokens) {
    return updateSettings((settings) => {
      const stats = settings.stats || DEFAULTS.stats;
      return {
        stats: {
          totalRuns: (stats.totalRuns || 0) + 1,
          totalOriginalTokens: (stats.totalOriginalTokens || 0) + originalTokens,
          totalCompressedTokens: (stats.totalCompressedTokens || 0) + compressedTokens,
          since: stats.since || new Date().toISOString()
        }
      };
    });
  }

  function resetStats() {
    return setSettings({ stats: Object.assign({}, DEFAULTS.stats, { since: new Date().toISOString() }) });
  }

  function isSiteDenied(hostname, settings) {
    if (!hostname || !settings || !Array.isArray(settings.siteDenylist)) return false;
    return settings.siteDenylist.some((entry) => {
      const needle = String(entry).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
      if (!needle) return false;
      return hostname === needle || hostname.endsWith('.' + needle);
    });
  }

  const API = { DEFAULTS, getSettings, setSettings, onSettingsChanged, recordUsage, resetStats, isSiteDenied };

  root.PM_Storage = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
