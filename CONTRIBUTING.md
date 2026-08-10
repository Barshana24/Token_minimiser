# Contributing to PromptShrink

Thanks for considering it. This is a small, personal project, so the process is deliberately light.

## Setup

```
git clone https://github.com/Barshana24/Token_minimiser.git
cd Token_minimiser
npm test
```

11 tests, no dependencies to install, runs in under a second.

## Adding a rule

Most contributions belong in lib/rules.js. It's plain data, no logic.

• Add your phrase to the right array (POLITENESS_PHRASES, WORDY_PHRASES, or FILLER_WORDS).

• If it's a WORDY_PHRASES entry, put longer/more specific phrases before shorter ones they contain, otherwise the shorter rule fires first and leaves a fragment behind.

• Add a test in tests/compressor.test.js that checks the phrase is removed or replaced. Follow the style of the existing tests.

## What's especially welcome

• Non-English phrase rules. The compressor is English-only right now by design, see the "Known limits" section of the README. A rules file for another language, structured the same way as rules.js, would be genuinely useful.

• Fixes to replaceFieldText() in content-script.js for chat UIs that don't behave like ChatGPT, Claude, or Gemini.

## Pull requests

Keep them small and focused. Run npm test before opening one. Explain what you changed and why, a one-line summary is fine.
