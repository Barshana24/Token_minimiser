/**
 * Lightweight token estimator.
 *
 * We deliberately do NOT ship a full BPE tokenizer (tiktoken etc.) — it would
 * add hundreds of KB to a content script that runs on every page. Instead we
 * use a blended heuristic (chars/4 blended with word/punctuation counts) that
 * tracks GPT-style and Claude-style tokenizers within roughly +/-10% for
 * normal prose and code. It is labelled "estimated" everywhere in the UI.
 */
(function (root) {
  'use strict';

  function estimateTokens(text) {
    if (!text) return 0;
    const trimmed = text.trim();
    if (!trimmed) return 0;

    const charCount = trimmed.length;
    const words = trimmed.split(/\s+/).filter(Boolean);
    const wordCount = words.length;
    const punctuationCount = (trimmed.match(/[.,!?;:"'`(){}\[\]<>\/\\|+=_~%^&*-]/g) || []).length;
    const codeFenceCount = (trimmed.match(/```/g) || []).length;

    const tokensByChars = charCount / 4;
    const tokensByWords = wordCount * 1.35 + punctuationCount * 0.3;

    let estimate = tokensByChars * 0.45 + tokensByWords * 0.55;

    // Code tends to pack more tokens per character (symbols, identifiers).
    if (codeFenceCount > 0) {
      estimate *= 1.12;
    }

    return Math.max(1, Math.round(estimate));
  }

  function formatTokenCount(n) {
    if (n < 1000) return String(n);
    if (n < 10000) return (n / 1000).toFixed(1) + 'k';
    return Math.round(n / 1000) + 'k';
  }

  function percentSaved(before, after) {
    if (!before) return 0;
    const diff = before - after;
    if (diff <= 0) return 0;
    return Math.round((diff / before) * 100);
  }

  const API = { estimateTokens, formatTokenCount, percentSaved };

  root.PM_Tokenizer = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
