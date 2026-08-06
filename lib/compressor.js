/**
 * PromptShrink compression engine.
 *
 * Pure text-in, text-out logic with no DOM/extension API dependencies, so it
 * can be unit-tested under plain Node (see /tests) and reused identically in
 * the content script and the popup.
 *
 * Pipeline:
 *   1. Protect fenced code, inline code, and URLs from every later step.
 *   2. Strip a casual greeting opener and trailing "thanks!" sign-offs.
 *   3. Remove pure politeness/filler phrases (all tiers).
 *   4. (balanced+) Replace wordy phrases with concise equivalents, dedupe
 *      repeated sentences.
 *   5. (aggressive) Strip standalone hedge words (very, really, just, ...).
 *   6. Normalize whitespace/punctuation, fix sentence capitalization.
 *   7. Restore protected spans untouched.
 */
(function (root) {
  'use strict';

  const RULES = (root && root.PM_RULES) ? root.PM_RULES : require('./rules.js');
  const Tokenizer = (root && root.PM_Tokenizer) ? root.PM_Tokenizer : require('./tokenizer.js');

  const PLACEHOLDER_OPEN = '⟦PM';
  const PLACEHOLDER_CLOSE = '⟧';
  const PLACEHOLDER_PATTERN = /⟦PM(\d+)⟧/g;

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Rule phrases are written with straight apostrophes, but macOS, iOS, Word,
  // and most editors substitute the typographic U+2019. Matching both means
  // "hope you're doing well" fires regardless of where the user typed it.
  function apostropheTolerant(escaped) {
    return escaped.replace(/'/g, "['’]");
  }

  function phraseToWordBoundaryRegex(phrase, trailingGreedy) {
    const words = phrase.split(' ').map((word) => apostropheTolerant(escapeRegExp(word)));
    const core = words.join('\\s+');
    return new RegExp('\\b' + core + '\\b' + (trailingGreedy ? '[,]?\\s*' : ''), 'gi');
  }

  function protectSpans(text) {
    const spans = [];

    // Neutralize any token-shaped text the user typed themselves, otherwise
    // their literal "⟦PM0⟧" would be replaced with an unrelated code span on
    // restore. The zero-width space is stripped again in restoreSpans.
    let working = text.replace(PLACEHOLDER_PATTERN, (m) => m.replace('PM', 'PM​'));

    const patterns = [
      /```[\s\S]*?```/g,
      /`[^`\n]+`/g,
      // The bracket characters are excluded so a URL running straight into an
      // already-protected span cannot swallow that span's placeholder.
      /\bhttps?:\/\/[^\s<>"')\]⟦⟧]+/gi
    ];

    for (const pattern of patterns) {
      working = working.replace(pattern, (match) => {
        const token = PLACEHOLDER_OPEN + spans.length + PLACEHOLDER_CLOSE;
        spans.push(match);
        return token;
      });
    }
    return { text: working, spans };
  }

  /**
   * Expands placeholders until the text stops changing. A span captured by a
   * later pattern can contain a placeholder minted by an earlier one (inline
   * code wrapping a fence, for example), so one pass would leave the inner
   * token unexpanded and write it into the user's prompt.
   *
   * Looping is safe against forged tokens: anything the user typed themselves
   * carries a zero-width space and never matches PLACEHOLDER_PATTERN. The bound
   * is spans.length because a span can only ever contain tokens minted before
   * it, so nesting cannot be deeper than the number of spans.
   */
  function restoreSpans(text, spans) {
    let result = text;
    for (let depth = 0; depth <= spans.length; depth++) {
      const next = result.replace(PLACEHOLDER_PATTERN, (match, index) => {
        const span = spans[Number(index)];
        return span === undefined ? match : span;
      });
      if (next === result) break;
      result = next;
    }
    return result.replace(/⟦PM​(\d+)⟧/g, '⟦PM$1⟧');
  }

  function stripGreetingOpener(text) {
    const leadingMatch = text.match(/^\s*/);
    const leading = leadingMatch ? leadingMatch[0] : '';
    const rest = text.slice(leading.length);
    for (const greet of RULES.GREETING_OPENERS) {
      const pattern = new RegExp('^' + escapeRegExp(greet) + '[,!]?\\s+', 'i');
      const m = rest.match(pattern);
      if (m && rest.slice(m[0].length).trim().length > 0) {
        return leading + rest.slice(m[0].length);
      }
    }
    return text;
  }

  function stripTrailingSignoffs(text) {
    let result = text;
    let changed = true;
    let iterations = 0;
    while (changed && iterations < 4) {
      changed = false;
      iterations++;
      for (const re of RULES.TRAILING_SIGNOFFS) {
        const next = result.replace(re, '');
        if (next !== result) {
          result = next;
          changed = true;
        }
      }
    }
    return result;
  }

  function removeWordsOrPhrases(text, list) {
    let result = text;
    let count = 0;
    for (const phrase of list) {
      const pattern = phraseToWordBoundaryRegex(phrase, true);
      result = result.replace(pattern, () => {
        count++;
        return '';
      });
    }
    return { text: result, count };
  }

  function replaceWordyPhrases(text, pairs) {
    let result = text;
    let count = 0;
    for (const [from, to] of pairs) {
      const pattern = phraseToWordBoundaryRegex(from, false);
      result = result.replace(pattern, (m) => {
        count++;
        if (!to) return '';
        return /^[A-Z]/.test(m) ? to.charAt(0).toUpperCase() + to.slice(1) : to;
      });
    }
    return { text: result, count };
  }

  function dedupeSentences(text) {
    const seen = new Set();
    let removedCount = 0;

    // Split on sentence boundaries but KEEP the whitespace that separated them,
    // so line breaks survive. Without this, a numbered or bulleted prompt gets
    // flattened onto one line, which mangles the user's formatting.
    const parts = text.split(/((?<=[.!?])\s+)/);
    const out = [];

    for (let i = 0; i < parts.length; i += 2) {
      const sentence = parts[i];
      const separator = parts[i + 1] === undefined ? '' : parts[i + 1];
      const norm = sentence.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

      // Short fragments ("Yes.", "OK", list markers) repeat legitimately, so
      // they are never treated as duplicates.
      if (!norm || norm.length < 8 || !seen.has(norm)) {
        if (norm && norm.length >= 8) seen.add(norm);
        out.push(sentence, separator);
        continue;
      }

      removedCount++;
      // Drop the sentence. Its separator's line break is only needed if the
      // preceding separator did not already supply one, otherwise removing a
      // line from a list would leave a blank line in its place.
      const previousSeparator = out.length ? out[out.length - 1] : '';
      if (/\n/.test(separator) && !/\n/.test(previousSeparator)) out.push('', '\n');
    }

    return { text: out.join(''), count: removedCount };
  }

  // Order in here is deliberate. Removing a phrase leaves debris like ", ." or
  // ". ." and the steps must run in the sequence that resolves it without also
  // damaging punctuation the user actually typed.
  function cleanupPunctuationAndWhitespace(text) {
    let result = text;

    result = result.replace(/[ \t]{2,}/g, ' ');
    result = result.replace(/,\s*,/g, ',');
    result = result.replace(/,[ \t]*([.!?])/g, '$1');

    // Two sentence terminators separated by whitespace can only be debris from
    // a deleted phrase. Requiring the whitespace is what keeps a user's real
    // "..." intact, so this must run before spaces-before-punctuation are cut.
    result = result.replace(/([.!?])[ \t]+(?=[.!?])/g, '');

    result = result.replace(/[ \t]+([,.;:!?])/g, '$1');
    result = result.replace(/^[ \t]+/gm, '');
    result = result.replace(/[ \t]+$/gm, '');
    result = result.replace(/\n{3,}/g, '\n\n');

    // A stripped opener ("Hope you're doing well!") can leave its punctuation
    // stranded at the very front.
    result = result.replace(/^[\s]*[,;:.!]+[ \t]*/, '');

    return result.trim();
  }

  // Capitalize after a sentence terminator, at the very start, and after a
  // paragraph break. The paragraph-break case matters because a removed phrase
  // often sat at the start of a line following a code block.
  function capitalizeSentences(text) {
    return text.replace(
      /(^\s*|[.!?]["')\]]?\s+|\n[ \t]*\n[ \t]*)([a-z])/g,
      (m, prefix, letter) => prefix + letter.toUpperCase()
    );
  }

  function compress(text, options) {
    const opts = Object.assign({ aggressiveness: 'balanced' }, options || {});
    const tier = opts.aggressiveness;

    if (!text || !String(text).trim()) {
      return {
        original: text || '',
        text: text || '',
        originalTokens: 0,
        compressedTokens: 0,
        savedTokens: 0,
        savedPercent: 0,
        stats: { politenessRemoved: 0, wordyReplaced: 0, fillerRemoved: 0, sentencesDeduped: 0 }
      };
    }

    const originalTokens = Tokenizer.estimateTokens(text);
    const protectedResult = protectSpans(text);
    let working = protectedResult.text;

    const stats = { politenessRemoved: 0, wordyReplaced: 0, fillerRemoved: 0, sentencesDeduped: 0 };

    working = stripGreetingOpener(working);
    working = stripTrailingSignoffs(working);

    const politeness = removeWordsOrPhrases(working, RULES.POLITENESS_PHRASES);
    working = politeness.text;
    stats.politenessRemoved = politeness.count;

    if (tier === 'balanced' || tier === 'aggressive') {
      const wordy = replaceWordyPhrases(working, RULES.WORDY_PHRASES);
      working = wordy.text;
      stats.wordyReplaced = wordy.count;

      const deduped = dedupeSentences(working);
      working = deduped.text;
      stats.sentencesDeduped = deduped.count;
    }

    if (tier === 'aggressive') {
      const filler = removeWordsOrPhrases(working, RULES.FILLER_WORDS);
      working = filler.text;
      stats.fillerRemoved = filler.count;
    }

    working = cleanupPunctuationAndWhitespace(working);
    working = capitalizeSentences(working);
    working = restoreSpans(working, protectedResult.spans);
    working = working.trim();

    // If a pathological input compressed away to nothing, fall back to the
    // original rather than handing the caller an empty prompt.
    const finalText = working || text.trim();
    const compressedTokens = Tokenizer.estimateTokens(finalText);
    const savedTokens = Math.max(0, originalTokens - compressedTokens);
    const savedPercent = Tokenizer.percentSaved(originalTokens, compressedTokens);

    return {
      original: text,
      text: finalText,
      originalTokens,
      compressedTokens,
      savedTokens,
      savedPercent,
      stats
    };
  }

  const API = { compress };

  if (root) root.PM_Compressor = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
