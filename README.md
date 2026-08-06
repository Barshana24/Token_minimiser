# PromptShrink

A Chrome extension that shrinks your prompt before you send it to an AI assistant. The instructions survive; the padding does not.

Type a prompt in ChatGPT, Claude, Gemini, Perplexity, or any text box on the web, press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>, and the text in the box is replaced with a shorter version that asks for exactly the same thing.

```
Before  Hi there, I was wondering if you could please help me out. In order to
        finish my report, due to the fact that the deadline is tomorrow, I
        really need a summary of the attached notes. Thanks so much!

After   Help me out. To finish my report, because the deadline is tomorrow, I
        need a summary of the attached notes.
```

That example drops roughly 40% of the tokens. Typical real-world prompts land between 15% and 45% depending on how conversationally they were written.

---

## Why bother

Three reasons, in the order most people care about them:

1. **Cost.** If you pay per token through an API or a metered plan, padding is money.
2. **Context room.** A long conversation eventually hits the model's context limit. Every token you don't spend on "I was wondering if you could" is a token left for actual content.
3. **Answer quality.** Models attend better to dense instructions than to instructions buried in pleasantries.

---

## Install

### From source (development)

```bash
git clone <your-repo-url> promptshrink
cd promptshrink
npm test          # optional: 11 unit tests, no dependencies to install
node scripts/build.mjs
```

Then in Chrome:

1. Go to `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `dist/unpacked` folder

### From the Chrome Web Store

See [`docs/PUBLISHING.md`](docs/PUBLISHING.md) for the full submission walkthrough.

---

## How to use it

| Where | How |
|---|---|
| Any text box on any site | Focus the box and press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> (<kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>M</kbd> on Mac) |
| Any text box on any site | Click the small **Shrink** chip that appears above the box |
| Right-click menu | Right-click inside a text box → *Minimize this prompt with PromptShrink* |
| Pages where extensions can't type | Click the toolbar icon, paste the prompt, click **Shrink**, then **Copy** |

After a shrink, a small card shows how many tokens were cut, with an **Undo** button. Undo restores the exact original text.

The chip only appears once the box holds at least 25 characters, so it never interferes with search fields and login forms.

---

## Compression strength

Set this in **Settings** (toolbar icon → Settings), or switch it per-use from the popup.

| Tier | What it does | Risk |
|---|---|---|
| **Light** | Removes greetings, "could you please", "thanks in advance", and trailing sign-offs. | None. Nothing that carries meaning is touched. |
| **Balanced** *(default)* | Everything in Light, plus wordy-phrase rewrites ("in order to" → "to", "due to the fact that" → "because") and removal of sentences you accidentally repeated. | Very low. |
| **Max** | Everything in Balanced, plus hedge words: *very, really, just, basically, actually, literally*. | Low. Your tone gets more clipped. Meaning is preserved. |

### What is never touched

The compressor protects these before it starts and restores them byte-for-byte afterward:

- Fenced code blocks (```` ``` ````) and inline `` `code` ``
- URLs
- Numbers, names, and any concrete requirement
- Line breaks, so numbered and bulleted lists keep their shape
- Deliberate punctuation like `...`, `?!`, and `??`

This matters. A prompt-compressor that quietly edits the code you pasted is worse than no compressor at all, so those spans are extracted, replaced with placeholders, and put back untouched. There are unit tests covering exactly this.

---

## Smart Compress (optional, off by default)

Out of the box PromptShrink is **fully offline**. No network requests, no accounts, no telemetry.

Smart Compress is an opt-in second pass: after the local rules run, the shortened prompt is sent to a model you pay for, which squeezes it further. It typically finds another 10–20% on top of the local result.

To turn it on you must supply your own OpenAI or Anthropic API key. Two things to understand before enabling it:

- **Your prompt text leaves your browser** and goes to the provider you chose. That is the entire point of the feature, but it is a real change in behavior, so it is off until you turn it on.
- **You pay for it.** Calls are billed to your API account. Using a small fast model (the defaults are `gpt-4o-mini` and `claude-haiku-4-5`) keeps this to a fraction of a cent per prompt.

The key is stored in `chrome.storage.local` on this one computer. It is deliberately **not** put in `chrome.storage.sync`, so it never travels through your Google account to your other devices. Chrome only asks for permission to reach the provider's API at the moment you flip the toggle, not at install time.

If a Smart Compress call fails, times out, or comes back longer than the local result, PromptShrink silently keeps the local result and tells you why. It never blocks your send.

---

## Turning it off somewhere

Three levels, coarse to fine:

- **Everywhere:** the On/Off switch in the popup.
- **One site:** popup → *Turn off on this site*. Adds the domain to a denylist, subdomains included.
- **Just the chip:** Settings → uncheck *Show the floating Shrink chip*. The keyboard shortcut and popup keep working.

Add banking, healthcare, or internal work domains to the denylist in Settings if you would rather the content script never run there at all.

---

## Project layout

```
manifest.json              Manifest V3 declaration
lib/
  rules.js                 All phrase data. Edit this to tune compression.
  tokenizer.js             Token estimator (heuristic, no 300KB BPE table)
  compressor.js            The compression pipeline. Pure functions.
  storage.js               chrome.storage.local wrapper + defaults
  ai-rewrite.js            Optional LLM pass. Background worker only.
background/
  service-worker.js        Keyboard command, context menu, network egress, badge
content/
  content-script.js        Field detection, shadow-DOM chip, text write-back
popup/                     Paste-and-shrink, lifetime savings, on/off
options/                   Strength, Smart Compress, site denylist, live preview
icons/                     Generated. Run scripts/make-icons.py to rebuild.
scripts/
  make-icons.py            Icon + store promo generator (Pillow)
  build.mjs                Validates everything, then writes dist/*.zip
tests/
  compressor.test.js       11 tests, node:test, zero dependencies
docs/                      Architecture, privacy policy, store listing, publishing
```

Further reading:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the pieces fit, and why the tricky parts are written the way they are
- [`docs/PRIVACY_POLICY.md`](docs/PRIVACY_POLICY.md) — the policy you must host publicly before submitting
- [`docs/STORE_LISTING.md`](docs/STORE_LISTING.md) — ready-to-paste listing copy and the permission justifications the review form asks for
- [`docs/PUBLISHING.md`](docs/PUBLISHING.md) — submission walkthrough and post-launch checklist

---

## Development

```bash
npm test                        # run the unit tests
node scripts/build.mjs          # validate + package into dist/
python scripts/make-icons.py    # regenerate icons and store art (needs Pillow)
```

Node 20.12 or newer is required for the build script, which uses `zlib.crc32` to write the zip.

`build.mjs` is a real gate, not a formality. It refuses to package if the manifest is malformed, if any referenced file is missing, if an HTML page has an inline script or handler that MV3's CSP would block, if a page tries to load a remote resource, or if the store description exceeds 132 characters. It caught a too-long description on the first run of this project.

### Tuning compression

Almost all tuning happens in [`lib/rules.js`](lib/rules.js). It is plain data:

```js
const WORDY_PHRASES = [
  ["in order to", "to"],
  ["due to the fact that", "because"],
  // add yours here
];
```

Two things to watch when you add rules:

- Put longer phrases **before** shorter phrases they contain. `"could you please"` has to come before `"please"`, or the shorter rule fires first and leaves `"could you"` stranded.
- Add a test. `tests/compressor.test.js` runs in well under a second and the assertion style is copy-paste obvious.

### Testing the field write-back

This is the part most likely to break as sites change. Modern chat UIs use controlled React inputs, ProseMirror, or Lexical, and all of them ignore a plain `element.value = x` assignment. `replaceFieldText()` in the content script handles the three cases; if a site regresses, that function is where to look. `docs/ARCHITECTURE.md` explains the mechanism.

Manual smoke test after any change to that function: ChatGPT, Claude.ai, Gemini, and a plain `<textarea>`. Type a padded prompt, shrink, confirm the text is replaced and the site's send button becomes enabled, then confirm Undo restores the original exactly.

---

## Known limits

- **Token counts are estimates.** Shipping a real BPE tokenizer would add hundreds of kilobytes to a script that runs on every page. The heuristic tracks GPT and Claude tokenizers within roughly ±10% on prose. Every number in the UI is labelled estimated.
- **English only.** The phrase rules are English. Non-English text passes through the whitespace and duplicate-sentence cleanup and is otherwise left alone, which is the correct failure mode. Smart Compress handles other languages properly and is told to keep the original language.
- **`document.execCommand` is deprecated.** It remains the only reliable way to push text through a rich-text editor's own input pipeline so the editor's internal model updates too. There is a fallback path for when it fails.

---

## License

MIT. See [`LICENSE`](LICENSE).
