/**
 * PromptShrink rule data.
 * Every rule is plain data (no regex flags beyond case-insensitive) so it stays
 * auditable and easy to extend. Rules are grouped by aggressiveness tier:
 *   light      -> safe in all cases, near-zero risk of meaning drift
 *   balanced   -> default tier, still very safe, broader phrase coverage
 *   aggressive -> also strips hedge/filler words; small risk of tone drift
 *
 * Exposed as globalThis.PM_RULES in the browser and module.exports in Node
 * (for the unit tests in /tests).
 */
(function (root) {
  'use strict';

  // Phrases removed outright (openers, softeners, sign-offs). Order matters:
  // longer/more specific phrases are listed before shorter ones they contain.
  const POLITENESS_PHRASES = [
    "i was wondering if you could",
    "i was hoping you could",
    "i would really appreciate it if you could",
    "would you be able to",
    "would you mind",
    "if it's not too much trouble",
    "if it is not too much trouble",
    "if you could",
    "if possible",
    "could you please",
    "can you please",
    "could you kindly",
    "could you",
    "can you",
    "i would like you to",
    "i would like to",
    "i want you to",
    "i need you to",
    "sorry to bother you",
    "sorry for the long message",
    "sorry if this is a silly question",
    "just to let you know",
    "just so you know",
    "just fyi",
    "as a quick note",
    "hope you're doing well",
    "hope you are doing well",
    "hope this makes sense",
    "let me know if that makes sense",
    "thanks in advance",
    "thank you so much in advance",
    "thank you in advance",
    "thanks so much",
    "thank you so much",
    "i really appreciate your help",
    "i appreciate it",
    "kindly",
    "please"
  ];

  // Casual greeting openers, stripped only when they appear at the very start.
  // Order matters: multi-word greetings must be tried before the single words
  // they contain (e.g. "hi there" before "hi").
  const GREETING_OPENERS = [
    "hi there", "hello there", "hey there", "good morning", "good afternoon",
    "good evening", "hello", "hey", "hi"
  ];

  // Wordy phrase -> concise replacement. "" means delete entirely.
  const WORDY_PHRASES = [
    ["in order to", "to"],
    ["due to the fact that", "because"],
    ["owing to the fact that", "because"],
    ["in light of the fact that", "because"],
    ["for the purpose of", "to"],
    ["for the reason that", "because"],
    ["in the event that", "if"],
    ["in the case that", "if"],
    ["on the condition that", "if"],
    ["with regard to", "about"],
    ["with regards to", "about"],
    ["in regard to", "about"],
    ["as regards", "about"],
    ["with respect to", "about"],
    ["in relation to", "about"],
    ["at this point in time", "now"],
    ["at the present time", "now"],
    ["in today's day and age", "today"],
    ["prior to", "before"],
    ["subsequent to", "after"],
    ["in the process of", ""],
    ["with the exception of", "except"],
    ["in most cases", "usually"],
    ["at all times", "always"],
    ["whether or not", "whether"],
    ["it goes without saying that", ""],
    ["as a general rule", "generally"],
    ["by means of", "by"],
    ["a large number of", "many"],
    ["a large amount of", "much"],
    ["a great deal of", "much"],
    ["the vast majority of", "most"],
    ["a majority of", "most"],
    ["a number of", "some"],
    ["in the near future", "soon"],
    ["take into consideration", "consider"],
    ["take into account", "consider"],
    ["make an adjustment to", "adjust"],
    ["make a decision", "decide"],
    ["make use of", "use"],
    ["is able to", "can"],
    ["are able to", "can"],
    ["has the ability to", "can"],
    ["have the ability to", "can"],
    ["has the capacity to", "can"],
    ["in a timely manner", "promptly"],
    ["on a regular basis", "regularly"],
    ["on a daily basis", "daily"],
    ["on a weekly basis", "weekly"],
    ["on a monthly basis", "monthly"],
    ["despite the fact that", "although"],
    ["in spite of the fact that", "although"],
    ["regardless of the fact that", "although"],
    ["it is important to note that", ""],
    ["it should be noted that", ""],
    ["it is worth mentioning that", ""],
    ["it is worth noting that", ""],
    ["please note that", ""],
    ["keep in mind that", ""],
    ["needless to say", ""],
    ["as a matter of fact", ""],
    ["for all intents and purposes", ""],
    ["at the end of the day", ""],
    ["when all is said and done", ""],
    ["each and every", "each"],
    ["first and foremost", "first"],
    ["basic and fundamental", "basic"],
    ["full and complete", "complete"],
    ["final and conclusive", "final"],
    ["new and innovative", "innovative"],
    ["honest truth", "truth"],
    ["true facts", "facts"],
    ["unexpected surprise", "surprise"],
    ["past history", "history"],
    ["future plans", "plans"],
    ["end result", "result"],
    ["final outcome", "outcome"],
    ["absolutely essential", "essential"],
    ["completely finished", "finished"],
    ["totally unique", "unique"],
    ["very unique", "unique"],
    ["close proximity", "proximity"],
    ["exact same", "same"],
    ["still remains", "remains"],
    ["revert back", "revert"],
    ["return back", "return"],
    ["repeat again", "repeat"],
    ["join together", "join"],
    ["merge together", "merge"],
    ["combine together", "combine"],
    ["connect together", "connect"],
    ["cancel out", "cancel"],
    ["continue on", "continue"],
    ["going forward", ""],
    ["as previously mentioned", ""],
    ["as mentioned before", ""],
    ["as stated above", ""]
  ];

  // Standalone hedge/filler adverbs, aggressive tier only. Matched with word
  // boundaries so "just" doesn't strip out of "justify" etc.
  const FILLER_WORDS = [
    "very", "really", "actually", "basically", "simply", "just", "quite",
    "totally", "definitely", "certainly", "essentially", "literally",
    "kind of", "sort of", "in general", "generally speaking"
  ];

  // Trailing sign-off / gratitude lines stripped from the very end of the text.
  const TRAILING_SIGNOFFS = [
    /\s*thanks(?:\s+(?:a lot|so much|again|in advance))?[.!\s]*$/i,
    /\s*thank you(?:\s+(?:so much|again|in advance))?[.!\s]*$/i,
    /\s*much appreciated[.!\s]*$/i,
    /\s*cheers[.!\s]*$/i
  ];

  const RULES = {
    POLITENESS_PHRASES,
    GREETING_OPENERS,
    WORDY_PHRASES,
    FILLER_WORDS,
    TRAILING_SIGNOFFS
  };

  root.PM_RULES = RULES;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RULES;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
