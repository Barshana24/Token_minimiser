/**
 * PromptShrink content script — universal editable-field integration.
 *
 * Runs on every page. Everything it renders lives inside a closed shadow root
 * attached to a single host element, so no page stylesheet can affect our UI
 * and our styles can never affect the page.
 *
 * The hard part of this file is WRITING text back into a field. Modern AI chat
 * UIs use controlled React inputs (ChatGPT), ProseMirror/Lexical contenteditable
 * (Claude, Gemini), or plain textareas. Assigning `.value` directly is silently
 * reverted by React, so we go through the native property setter plus a bubbling
 * input event, and use execCommand for contenteditable so the editor's own model
 * stays in sync. See replaceFieldText().
 */
(function () {
  'use strict';

  if (window.__promptShrinkLoaded) return;
  window.__promptShrinkLoaded = true;

  const Compressor = window.PM_Compressor;
  const Tokenizer = window.PM_Tokenizer;
  const Storage = window.PM_Storage;

  const MIN_CHARS_TO_OFFER = 25;
  const BUTTON_OFFSET = 8;

  let settings = null;
  let activeField = null;
  let host = null;
  let shadow = null;
  let buttonEl = null;
  let toastEl = null;
  let lastUndo = null; // { field, previousText }
  let busy = false;
  let repositionRaf = 0;
  let lastRunAt = 0;

  // chrome.commands and our in-page keydown fallback can both fire for the same
  // keystroke. Collapse them so a single press never compresses twice.
  const DUPLICATE_TRIGGER_WINDOW_MS = 700;

  /* ------------------------------------------------------------ field utils */

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 12) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  }

  function isEditableField(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return !el.disabled && !el.readOnly;
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      const textLike = ['text', 'search', 'url', 'email', 'tel', ''];
      return textLike.includes(type) && !el.disabled && !el.readOnly;
    }
    return false;
  }

  function readFieldText(el) {
    if (!el) return '';
    if (el.isContentEditable) return el.innerText || '';
    return el.value || '';
  }

  /**
   * Write text into a field in a way that framework-controlled editors accept.
   */
  function replaceFieldText(el, text) {
    if (!el) return false;

    if (el.isContentEditable) {
      el.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);

      // execCommand is deprecated but remains the only reliable way to feed
      // text through a rich-text editor's own input pipeline (ProseMirror,
      // Lexical, Quill) so its internal document model updates too.
      let inserted = false;
      try {
        inserted = document.execCommand('insertText', false, text);
      } catch (_) {
        inserted = false;
      }
      if (!inserted) {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: text, inputType: 'insertText' }));
      }
      placeCaretAtEnd(el);
      return true;
    }

    const prototype = el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');

    el.focus();
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    try {
      el.setSelectionRange(text.length, text.length);
    } catch (_) { /* selection unsupported on some input types */ }
    return true;
  }

  function placeCaretAtEnd(el) {
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (_) { /* non-fatal */ }
  }

  /* --------------------------------------------------------------- shadow UI */

  const STYLES = `
    :host { all: initial; }
    .pm-btn {
      position: fixed;
      z-index: 2147483000;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      font: 600 11px/1.2 ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif;
      letter-spacing: 0.01em;
      color: #ffffff;
      background: #14161a;
      border: 1px solid rgba(255,255,255,0.14);
      border-radius: 7px;
      cursor: pointer;
      box-shadow: 0 3px 10px rgba(0,0,0,0.26);
      opacity: 0;
      transform: translateY(3px);
      transition: opacity .13s ease, transform .13s ease, background .13s ease;
      pointer-events: none;
      user-select: none;
      white-space: nowrap;
    }
    .pm-btn[data-visible="1"] { opacity: 0.94; transform: translateY(0); pointer-events: auto; }
    .pm-btn[data-visible="1"]:hover { opacity: 1; background: #23262c; }
    .pm-btn[data-busy="1"] { cursor: progress; opacity: 0.7; }
    .pm-btn .pm-dot {
      width: 6px; height: 6px; border-radius: 50%;
      background: #1f9d61; flex: 0 0 auto;
    }
    .pm-btn .pm-count {
      font-weight: 500;
      color: rgba(255,255,255,0.62);
      font-variant-numeric: tabular-nums;
    }
    .pm-btn kbd {
      font: 500 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      color: rgba(255,255,255,0.5);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 3px;
      padding: 1px 3px;
    }
    .pm-toast {
      position: fixed;
      z-index: 2147483001;
      max-width: 320px;
      padding: 10px 12px;
      font: 500 12px/1.45 ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #f4f5f7;
      background: #14161a;
      border: 1px solid rgba(255,255,255,0.14);
      border-radius: 9px;
      box-shadow: 0 8px 26px rgba(0,0,0,0.34);
      opacity: 0;
      transform: translateY(6px);
      transition: opacity .16s ease, transform .16s ease;
      pointer-events: none;
    }
    .pm-toast[data-visible="1"] { opacity: 1; transform: translateY(0); pointer-events: auto; }
    .pm-toast .pm-headline { display: flex; align-items: baseline; gap: 6px; }
    .pm-toast .pm-saved { font-weight: 700; color: #4ade80; font-variant-numeric: tabular-nums; }
    .pm-toast .pm-sub { color: rgba(255,255,255,0.58); font-weight: 400; font-size: 11px; }
    .pm-toast .pm-warn { margin-top: 6px; color: #fbbf24; font-size: 11px; font-weight: 400; }
    .pm-toast .pm-actions { margin-top: 8px; display: flex; gap: 8px; }
    .pm-toast button {
      font: 600 11px/1 ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #f4f5f7;
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 6px;
      padding: 5px 9px;
      cursor: pointer;
    }
    .pm-toast button:hover { background: rgba(255,255,255,0.16); }
    @media (prefers-color-scheme: light) {
      .pm-btn, .pm-toast { background: #1b1e23; }
    }
  `;

  function ensureShadow() {
    if (shadow) return shadow;

    host = document.createElement('div');
    host.id = 'promptshrink-root';
    host.style.cssText = 'all: initial; position: static;';
    shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = STYLES;
    shadow.appendChild(style);

    buttonEl = document.createElement('button');
    buttonEl.className = 'pm-btn';
    buttonEl.type = 'button';
    buttonEl.setAttribute('aria-label', 'Minimize this prompt with PromptShrink');
    buttonEl.addEventListener('mousedown', (e) => {
      // Keep the page's field focused so frameworks don't tear down the editor.
      e.preventDefault();
      e.stopPropagation();
    });
    buttonEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      runMinimize(activeField);
    });
    shadow.appendChild(buttonEl);

    toastEl = document.createElement('div');
    toastEl.className = 'pm-toast';
    toastEl.setAttribute('role', 'status');
    shadow.appendChild(toastEl);

    (document.body || document.documentElement).appendChild(host);
    return shadow;
  }

  function renderButtonLabel(tokenCount) {
    const shortcutHint = navigator.platform.toLowerCase().includes('mac') ? '⌘⇧M' : 'Ctrl+⇧M';
    buttonEl.replaceChildren();

    const dot = document.createElement('span');
    dot.className = 'pm-dot';
    buttonEl.appendChild(dot);

    const label = document.createElement('span');
    label.textContent = busy ? 'Shrinking…' : 'Shrink';
    buttonEl.appendChild(label);

    if (!busy && tokenCount > 0) {
      const count = document.createElement('span');
      count.className = 'pm-count';
      count.textContent = '~' + Tokenizer.formatTokenCount(tokenCount) + ' tok';
      buttonEl.appendChild(count);
    }

    if (!busy) {
      const kbd = document.createElement('kbd');
      kbd.textContent = shortcutHint;
      buttonEl.appendChild(kbd);
    }
  }

  function positionButton(field) {
    if (!field || !buttonEl) return;
    const rect = field.getBoundingClientRect();
    ensureShadow();
    renderButtonLabel(Tokenizer.estimateTokens(readFieldText(field)));

    // Measure after content is set so width is accurate.
    buttonEl.style.visibility = 'hidden';
    buttonEl.setAttribute('data-visible', '1');
    const btnRect = buttonEl.getBoundingClientRect();
    buttonEl.style.visibility = '';

    let top = rect.top - btnRect.height - BUTTON_OFFSET;
    if (top < 4) top = rect.bottom + BUTTON_OFFSET;
    if (top + btnRect.height > window.innerHeight - 4) {
      top = Math.max(4, rect.top + BUTTON_OFFSET);
    }

    let left = rect.right - btnRect.width;
    if (left < 4) left = 4;
    if (left + btnRect.width > window.innerWidth - 4) {
      left = Math.max(4, window.innerWidth - btnRect.width - 4);
    }

    buttonEl.style.top = Math.round(top) + 'px';
    buttonEl.style.left = Math.round(left) + 'px';
  }

  function showButtonFor(field) {
    if (!settings || !settings.enabled || !settings.showFloatingButton) return hideButton();
    if (!field || !isVisible(field)) return hideButton();
    if (readFieldText(field).trim().length < MIN_CHARS_TO_OFFER) return hideButton();
    ensureShadow();
    positionButton(field);
    buttonEl.setAttribute('data-visible', '1');
  }

  function hideButton() {
    if (buttonEl) buttonEl.removeAttribute('data-visible');
  }

  function scheduleReposition() {
    if (repositionRaf) return;
    repositionRaf = requestAnimationFrame(() => {
      repositionRaf = 0;
      if (buttonEl && buttonEl.getAttribute('data-visible') === '1') showButtonFor(activeField);
    });
  }

  /* ------------------------------------------------------------------- toast */

  let toastTimer = 0;

  function showToast(result, mode, warning) {
    ensureShadow();
    toastEl.replaceChildren();

    const headline = document.createElement('div');
    headline.className = 'pm-headline';

    const saved = document.createElement('span');
    saved.className = 'pm-saved';
    saved.textContent = '−' + result.savedTokens + ' tokens';
    headline.appendChild(saved);

    const sub = document.createElement('span');
    sub.className = 'pm-sub';
    sub.textContent = `${result.savedPercent}% smaller · ${result.originalTokens} → ${result.compressedTokens} est.`
      + (mode === 'smart' ? ' · Smart' : '');
    headline.appendChild(sub);

    toastEl.appendChild(headline);

    if (warning) {
      const warn = document.createElement('div');
      warn.className = 'pm-warn';
      warn.textContent = warning;
      toastEl.appendChild(warn);
    }

    const actions = document.createElement('div');
    actions.className = 'pm-actions';

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.textContent = 'Undo';
    undoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      undoLast();
    });
    actions.appendChild(undoBtn);

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideToast();
    });
    actions.appendChild(dismissBtn);

    toastEl.appendChild(actions);

    // Anchor near the field, fall back to bottom-right of the viewport.
    const rect = activeField && isVisible(activeField) ? activeField.getBoundingClientRect() : null;
    toastEl.setAttribute('data-visible', '1');
    const tRect = toastEl.getBoundingClientRect();
    let top = rect ? rect.top - tRect.height - 12 : window.innerHeight - tRect.height - 20;
    let left = rect ? Math.min(rect.left, window.innerWidth - tRect.width - 12) : window.innerWidth - tRect.width - 20;
    if (top < 8) top = rect ? rect.bottom + 12 : 8;
    if (left < 8) left = 8;
    toastEl.style.top = Math.round(top) + 'px';
    toastEl.style.left = Math.round(left) + 'px';

    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 7000);
  }

  function showErrorToast(message) {
    ensureShadow();
    toastEl.replaceChildren();
    const warn = document.createElement('div');
    warn.className = 'pm-warn';
    warn.textContent = message;
    toastEl.appendChild(warn);
    toastEl.setAttribute('data-visible', '1');
    const tRect = toastEl.getBoundingClientRect();
    toastEl.style.top = Math.round(window.innerHeight - tRect.height - 20) + 'px';
    toastEl.style.left = Math.round(window.innerWidth - tRect.width - 20) + 'px';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 5000);
  }

  function hideToast() {
    if (toastEl) toastEl.removeAttribute('data-visible');
  }

  function undoLast() {
    if (!lastUndo || !lastUndo.field) return hideToast();
    replaceFieldText(lastUndo.field, lastUndo.previousText);
    lastUndo = null;
    hideToast();
  }

  /* ------------------------------------------------------------ main action  */

  function isActiveHere() {
    return Boolean(settings)
      && settings.enabled
      && !Storage.isSiteDenied(location.hostname, settings);
  }

  async function runMinimize(field) {
    // Checked here rather than only at each call site, because the in-page
    // keydown fallback and the worker message are separate entry points and the
    // user may have switched PromptShrink off after this tab loaded.
    if (!isActiveHere()) return;

    const now = Date.now();
    if (now - lastRunAt < DUPLICATE_TRIGGER_WINDOW_MS) return;
    lastRunAt = now;

    const target = field && isEditableField(field) ? field : findBestField();
    if (!target) {
      showErrorToast('PromptShrink could not find a text box to shrink on this page.');
      return;
    }
    const original = readFieldText(target);
    if (!original.trim()) {
      showErrorToast('That text box is empty.');
      return;
    }
    if (busy) return;

    activeField = target;
    busy = true;
    // The shadow root may not exist yet: with the chip disabled, showButtonFor()
    // never builds it, and this path is still reachable via the shortcut.
    ensureShadow();
    renderButtonLabel(0);
    buttonEl.setAttribute('data-busy', '1');

    // Always compute a local result immediately so the user is never left
    // waiting on the network for the baseline behaviour.
    const localResult = Compressor.compress(original, { aggressiveness: settings.aggressiveness });
    const useSmart = Boolean(settings.smartCompress && settings.smartCompress.enabled && settings.smartCompress.apiKey);

    let finalResult = localResult;
    let mode = 'local';
    let warning = '';

    if (useSmart) {
      const response = await sendMessage({ type: 'PM_COMPRESS', text: original, aggressiveness: settings.aggressiveness });
      if (response && response.ok && response.result) {
        finalResult = response.result;
        mode = response.mode;
        warning = response.warning || '';
      } else if (response && response.error) {
        warning = 'Smart Compress unavailable: ' + response.error;
      }
    }

    busy = false;
    buttonEl.removeAttribute('data-busy');

    if (finalResult.savedTokens <= 0) {
      showErrorToast('Already about as small as it gets — nothing worth cutting.');
      showButtonFor(target);
      return;
    }

    lastUndo = { field: target, previousText: original };
    replaceFieldText(target, finalResult.text);
    showToast(finalResult, mode, warning);
    showButtonFor(target);

    sendMessage({
      type: 'PM_RECORD_USAGE',
      originalTokens: finalResult.originalTokens,
      compressedTokens: finalResult.compressedTokens
    });
  }

  function findBestField() {
    const focused = deepActiveElement();
    if (isEditableField(focused) && readFieldText(focused).trim()) return focused;
    if (activeField && isEditableField(activeField) && readFieldText(activeField).trim()) return activeField;

    // Fall back to the largest visible non-empty editable field on the page,
    // which on every mainstream chat UI is the composer.
    const candidates = Array.from(
      document.querySelectorAll('textarea, input, [contenteditable="true"], [contenteditable=""]')
    ).filter((el) => isEditableField(el) && isVisible(el) && readFieldText(el).trim().length > 0);

    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return (rb.width * rb.height) - (ra.width * ra.height);
    });
    return candidates[0];
  }

  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  function sendMessage(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (response) => {
          void chrome.runtime.lastError;
          resolve(response);
        });
      } catch (_) {
        // Extension context invalidated (reload/update mid-session).
        resolve(null);
      }
    });
  }

  /* ------------------------------------------------------------- event wiring */

  function onFocusIn(event) {
    const el = event.target;
    if (!isEditableField(el)) return;
    activeField = el;
    showButtonFor(el);
  }

  function onFocusOut() {
    // Let a click on our own button land before hiding.
    setTimeout(() => {
      const focused = deepActiveElement();
      if (!isEditableField(focused)) hideButton();
    }, 180);
  }

  function onInput(event) {
    if (event.target !== activeField) return;
    if (buttonEl && buttonEl.getAttribute('data-visible') === '1') {
      renderButtonLabel(Tokenizer.estimateTokens(readFieldText(activeField)));
      positionButton(activeField);
    } else {
      showButtonFor(activeField);
    }
  }

  function onKeyDown(event) {
    // Fallback shortcut path: chrome.commands is authoritative, but if the user
    // has a conflicting global binding this still works while a field is focused.
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.shiftKey && (event.key === 'M' || event.key === 'm')) {
      const focused = deepActiveElement();
      if (isEditableField(focused)) {
        event.preventDefault();
        event.stopPropagation();
        runMinimize(focused);
      }
      return;
    }
    if (event.key === 'Escape') hideToast();
  }

  async function init() {
    settings = await Storage.getSettings();
    if (Storage.isSiteDenied(location.hostname, settings)) return;

    Storage.onSettingsChanged((next) => {
      settings = next;
      if (!settings.enabled || Storage.isSiteDenied(location.hostname, settings)) {
        hideButton();
        hideToast();
      }
    });

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', scheduleReposition, true);
    window.addEventListener('resize', scheduleReposition, true);

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || message.type !== 'PM_MINIMIZE_FOCUSED') return false;
      if (!isActiveHere()) {
        sendResponse({ ok: false, error: 'PromptShrink is turned off for this site.' });
        return false;
      }
      runMinimize(deepActiveElement());
      sendResponse({ ok: true });
      return false;
    });

    const focused = deepActiveElement();
    if (isEditableField(focused)) {
      activeField = focused;
      showButtonFor(focused);
    }
  }

  init();
})();
