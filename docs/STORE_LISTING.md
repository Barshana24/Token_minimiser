# Chrome Web Store listing copy

Everything on this page is ready to paste into the developer console. Field limits are noted so nothing gets silently truncated on submission.

---

## Name (45 char limit)

```
PromptShrink — Token Minimizer for AI Chats
```

43 characters.

## Short name (12 char limit)

```
PromptShrink
```

12 characters exactly.

## Summary / description field in manifest (132 char limit)

```
Cut the tokens in every prompt you send, without changing what you asked. Works in ChatGPT, Claude, Gemini and any text box.
```

124 characters. This string must match `description` in `manifest.json`; `scripts/build.mjs` enforces the length.

## Category

**Productivity** → *Workflow & Planning*

## Language

English (United States)

---

## Detailed description (16,000 char limit)

Paste the block below as-is. The store renders plain text, so it uses spacing and simple characters rather than Markdown.

```
Every "could you please", "I was wondering if", and "thanks in advance" you type is tokens you paid for and context you gave away. PromptShrink removes them.

Type your prompt the way you naturally would, press Ctrl+Shift+M, and the text in the box is replaced with a shorter version that asks for exactly the same thing.

BEFORE
Hi there, I was wondering if you could please help me out. In order to finish my report, due to the fact that the deadline is tomorrow, I really need a summary of the attached notes. Thanks so much!

AFTER
Help me out. To finish my report, because the deadline is tomorrow, I need a summary of the attached notes.

That is about 40% fewer tokens for an identical request. Real prompts usually land between 15% and 45%.


WHY IT IS WORTH DOING

Cost. If you pay per token, padding is money.

Context room. Long conversations run into the model's limit. Tokens you don't spend on pleasantries stay available for actual content.

Better answers. Models follow dense instructions more reliably than instructions buried in filler.


WORKS EVERYWHERE

ChatGPT, Claude, Gemini, Perplexity, Copilot, Poe, and any AI tool that launches next month. There is no per-site list to maintain, so it keeps working after redesigns. It also works in ordinary textareas: email, ticket forms, docs, anywhere you write.

Four ways to use it:
  · Ctrl+Shift+M (Cmd+Shift+M on Mac) in any focused text box
  · The small Shrink chip that appears above the box
  · Right-click inside a text box
  · The toolbar popup, for pasting text in from anywhere


IT WILL NOT WRECK YOUR PROMPT

Code blocks, inline code, and URLs are extracted before anything else happens and put back untouched. A prompt compressor that quietly edits pasted code would be worse than no compressor, so this is built into the structure rather than bolted on as exceptions.

Numbers, names, formats, and every concrete requirement are preserved. Undo is one click, and it restores your original text exactly.

Three strength settings:
  · Light — greetings, "could you please", sign-offs. Zero risk.
  · Balanced — also rewrites wordy phrases and drops sentences you repeated. The default.
  · Max — also strips hedge words: very, really, just, basically.


PRIVATE BY DEFAULT

PromptShrink has no server. No account, no sign-up, no analytics, no telemetry, no ads.

Out of the box it never makes a single network request. Your prompts are rewritten in your browser and go nowhere. You can verify that: the shipped source contains exactly one fetch call, in one file, used only by the optional feature below.

Smart Compress (optional, off by default) sends your already-shortened prompt to OpenAI or Anthropic for a further pass, using an API key you supply and pay for. It typically finds another 10 to 20%. Turning it on takes a deliberate toggle plus a separate Chrome permission prompt, and Chrome asks for no network access at install time. Your key is stored on your computer only and is never synced through your Google account.


YOU STAY IN CONTROL

  · Global on/off switch
  · Turn it off on one site with a single click
  · Add banking, health, or work domains to a denylist so it never runs there
  · Hide the floating chip and use only the keyboard shortcut
  · See your running total of tokens saved, and reset it whenever


HONEST LIMITATIONS

Token counts are estimates. A real tokenizer would add hundreds of kilobytes to something that loads on every page, so PromptShrink uses a heuristic that tracks GPT and Claude tokenizers within roughly 10%. Every figure in the interface says "estimated" because it is.

The phrase rules are English. Text in other languages passes through safely but barely shrinks. Smart Compress handles other languages properly.


Free, open source, MIT licensed.
```

---

## Screenshots

The store needs at least one screenshot at **1280×800** or **640×400**. Five is the maximum and more is better for conversion. Take these yourself after loading `dist/unpacked`, since fabricated screenshots are both against store policy and obvious to reviewers.

| # | Shot | Why it earns its place |
|---|---|---|
| 1 | A padded prompt in ChatGPT with the Shrink chip visible above the box | Shows the product in a context every viewer recognises, in one glance |
| 2 | Immediately after shrinking, with the "−N tokens" card and Undo showing | Proves the benefit is real and that it is reversible |
| 3 | The options page, showing the three strength tiers and the live preview | Answers "how much control do I have" |
| 4 | The options page Smart Compress card, toggle off | Pre-empts the privacy objection by showing the default state |
| 5 | The popup with a lifetime savings figure | The retention hook |

Practical notes: use a real prompt with visible padding so the before/after is legible at thumbnail size. Shoot at exactly 1280×800. Avoid capturing any personal content, account names, or real API keys, since reviewers will look.

---

## Promotional images

Generated by `python scripts/make-icons.py`:

| Asset | Size | File | Required? |
|---|---|---|---|
| Small promo tile | 440×280 | `icons/promo-small-440x280.png` | Required to be featured |
| Marquee promo tile | 1400×560 | `icons/promo-marquee-1400x560.png` | Optional, needed for front-page features |
| Store icon | 128×128 | `icons/icon128.png` | Required |

These are not included in the uploaded zip. Upload them separately in the *Store listing* tab.

---

## Permission justifications

The review form asks for a justification per permission. Vague answers here are the most common cause of a rejection or a review delay, so these are written to be specific and checkable against the source.

**`storage`**
```
Stores the user's own settings locally: on/off state, compression strength, the list of sites where the extension should not run, and a running count of tokens saved. No prompt content and no personal data is stored. Nothing is sent to a server; the extension has no server.
```

**`activeTab`**
```
The extension's single function is to read the text the user has typed in the text box they are working in and replace it with a shorter version. This requires access to the active tab at the moment the user invokes the extension via the keyboard shortcut, the on-page button, or the context menu.
```

**`scripting`**
```
Used by one feature: the popup's "Send to page field" button, which places the shortened prompt into the text box on the current page. This is needed for pages where the content script cannot run, so the user is not forced to copy and paste manually.
```

**`contextMenus`**
```
Adds a single right-click menu item, "Minimize this prompt with PromptShrink", shown only when the user right-clicks inside an editable text field.
```

**Host permission `<all_urls>` (content script)**
```
Prompt text boxes exist on every website, and new AI tools appear continuously. A fixed list of approved sites would leave users unable to use the extension on any tool not on the list, and would break whenever a site changed domain.

The content script's behaviour is narrow and verifiable in the source: on load it attaches event listeners and does nothing else. It reads a text field's contents only when the user explicitly invokes compression. It does not scrape page content, does not act on its own initiative, does not run in background tabs, and makes no network requests. Users can disable it globally or per-site.
```

**Optional host permissions `api.openai.com`, `api.anthropic.com`**
```
Used only by the optional Smart Compress feature, which sends the user's shortened prompt to OpenAI or Anthropic for further compression using an API key the user supplies and pays for. These are declared as optional host permissions and requested at runtime only when the user turns the feature on, so no network permission is granted at install time. The feature is off by default.
```

**Remote code use**
```
No. The extension contains no remotely hosted code, loads no external scripts, stylesheets, or fonts, and uses no eval. All executable code is contained in the uploaded package. The build script fails if any HTML file references a remote resource or contains an inline script.
```

**Single purpose statement**
```
PromptShrink reduces the number of tokens in a user's prompt before they send it to an AI assistant, by rewriting the text in the field to say the same thing in fewer words.
```

---

## Data-use declarations

Tick these in the *Privacy* tab. Full reasoning is in `docs/PRIVACY_POLICY.md`.

| Data type | Collected? |
|---|---|
| Personally identifiable information | No |
| Health information | No |
| Financial and payment information | No |
| Authentication information | No |
| Personal communications | No |
| Location | No |
| Web history | No |
| User activity | No |
| Website content | No |

Certifications, all three required:

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

On "Website content": the extension reads field text transiently, in memory, on explicit user invocation, and never transmits it to the developer. It is not collected. If Smart Compress is enabled by the user, that text goes to the user's own chosen AI provider under their own account, which is disclosed prominently in the listing, in the options page, and in the privacy policy.

---

## Privacy policy URL

Required, because the extension handles user-typed content. Host `docs/PRIVACY_POLICY.md` publicly and paste the URL.

Fastest route: push the repo to GitHub, enable Pages, and use the rendered file's URL. Replace the two `TODO` placeholders in the policy first.

---

## Support and homepage URLs

Both optional, both worth filling in. A listing with no support link converts worse and looks abandoned.

- Homepage: your repository URL
- Support: the repository's issues page

---

## Suggested search terms

The store does not expose a keyword field, so these need to appear naturally in the description. Confirm each is present before submitting:

`token`, `tokens`, `prompt`, `prompt optimizer`, `reduce tokens`, `save tokens`, `ChatGPT`, `Claude`, `Gemini`, `AI cost`, `context window`, `prompt compression`
