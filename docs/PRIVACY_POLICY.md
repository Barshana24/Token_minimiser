# PromptShrink Privacy Policy

**Last updated:** 26 July 2026
**Applies to:** PromptShrink Chrome extension, version 1.0.0 and later

> **Before you submit to the Chrome Web Store you must host this text at a public URL** (a GitHub Pages page, a Notion page set to public, or your own site all qualify) and paste that URL into the *Privacy* tab of the developer console. Replace the two placeholder items marked `TODO` below with your real details.
>
> - `TODO:CONTACT_EMAIL` — a working contact address
> - `TODO:PUBLISHER_NAME` — the name you publish under

---

## The short version

PromptShrink runs entirely on your computer. It does not have a server. There is no account, no analytics, no telemetry, and no advertising.

Your prompt text stays in your browser unless you personally turn on the optional Smart Compress feature and enter your own API key. That feature is off when you install the extension, and turning it on takes a deliberate action plus a separate Chrome permission prompt.

Nothing PromptShrink stores is ever sold, rented, or shared with anyone.

---

## What the extension can access

To do its job, PromptShrink reads the text in the text box you are working in, on the page you are looking at, at the moment you ask it to shrink something.

That is the whole of it. It does not read other tabs, browsing history, cookies, passwords, or anything outside the text field you invoked it on.

---

## What is processed, and where

### Local processing (always, and the default)

When you press the shortcut or click the Shrink chip:

1. The extension reads the text in the focused field.
2. It rewrites that text in memory using the rule set bundled in the extension.
3. It writes the shorter text back into the same field.

All three steps happen inside your browser. The text is not transmitted anywhere, and it is not written to disk. It exists in memory only for the moment the operation takes, plus one copy kept so the **Undo** button can restore your original. That copy is discarded when you navigate away, close the tab, or undo.

### Smart Compress (optional, off by default)

Smart Compress is an extra pass that sends your shortened prompt to a third-party AI provider to compress it further. It is inactive until you do all of the following:

1. Open Settings and switch **Enable Smart Compress** on.
2. Grant the separate Chrome permission prompt for network access to that provider.
3. Enter your own API key.

While it is enabled, the text of prompts you choose to shrink is sent over HTTPS to whichever provider you selected:

| Provider you select | Endpoint | Their policy |
|---|---|---|
| OpenAI | `https://api.openai.com/v1/chat/completions` | https://openai.com/policies/privacy-policy |
| Anthropic | `https://api.anthropic.com/v1/messages` | https://www.anthropic.com/legal/privacy |

Once that data reaches the provider, the provider's own privacy policy and your own agreement with them govern how it is handled. PromptShrink has no visibility into or control over that. Please read the relevant policy before enabling this feature.

Even with Smart Compress on, the text still goes only to that provider, and never to us. We do not operate a server and could not receive it.

Turning the toggle off stops all network activity immediately.

---

## What is stored on your computer

All of it lives in `chrome.storage.local`, which is local to the one Chrome profile on the one machine.

| Stored item | Why |
|---|---|
| On/off state, compression strength, chip visibility | Remember your preferences |
| Your site denylist | Know where not to run |
| Smart Compress on/off, chosen provider, model name | Remember your configuration |
| Your API key, if you entered one | Authenticate your own calls to your own provider account |
| Running totals: number of prompts shrunk, estimated tokens before and after, the date counting started | Show the savings figure in the popup |

### On the API key specifically

If you enter an API key, it is stored in `chrome.storage.local` and **deliberately not** in `chrome.storage.sync`.

That distinction is the point. `chrome.storage.sync` would push the key through your Google account to every Chrome you are signed in to. Replicating a credential across your devices is not a decision this extension should quietly make for you, so it does not. The key stays on the machine where you typed it.

The key is used for exactly one purpose: authenticating requests to the provider you chose. It is never transmitted anywhere else.

### About the savings counter

The counter stores only totals: how many times you have used it, and estimated token counts before and after. It does not store your prompts, any part of your prompts, which sites you used it on, or when. Reset it any time in Settings.

---

## What is never collected

To be explicit, because vagueness here is how policies mislead:

- No analytics or usage telemetry of any kind
- No crash or error reporting
- No advertising or advertising identifiers
- No browsing history, and no list of sites visited
- No name, email address, or account (there is no account to create)
- No copies of your prompts, on any server, ever
- No fingerprinting, and no unique installation identifier
- No third-party trackers, SDKs, or bundled remote code

The extension makes exactly one kind of outbound request: the Smart Compress call, only when you have enabled it. There is no other network activity in the codebase, and you can verify that by searching the shipped source for `fetch`. It appears in one file, `lib/ai-rewrite.js`.

---

## Chrome permissions, and why each one is needed

| Permission | Why it is required |
|---|---|
| `storage` | Save your settings and the savings counter locally |
| `activeTab` | Read and replace text in the field on the tab you are actively using, only when you invoke the extension |
| `scripting` | Let the popup's *Send to page field* button place the shortened text into the page |
| `contextMenus` | Add the right-click *Minimize this prompt* item |
| `<all_urls>` content script | Prompt boxes exist on every site, and new AI tools appear constantly. Rather than maintain a list of approved sites, the extension works anywhere. It reads a field's contents only at the moment you ask it to. |
| `api.openai.com`, `api.anthropic.com` (optional) | Requested only when you turn Smart Compress on. Not granted at install. |

The broad content-script match is the permission most worth scrutinising, so to be precise about what it does and does not do: the script attaches listeners and does nothing else until you invoke it. It does not scrape pages, does not run in background tabs on its own initiative, and sends nothing anywhere.

---

## Your control

- **Stop it everywhere:** the On/Off switch in the popup.
- **Stop it on one site:** popup → *Turn off on this site*.
- **Prevent it running on sensitive sites:** add domains to the denylist in Settings. Subdomains are covered automatically.
- **Delete the stored data:** clear the savings counter in Settings, blank the API key field, or uninstall. Uninstalling removes everything the extension stored; Chrome deletes `chrome.storage.local` for a removed extension.
- **Stop all network activity:** turn Smart Compress off, or revoke its permission at `chrome://extensions` → PromptShrink → Details → Site access.

---

## Children

PromptShrink is a productivity tool for general audiences. It is not directed at children under 13 and does not knowingly collect information from them. Since it collects no personal information from anyone, there is nothing for us to hold or delete.

---

## Data retention and deletion

There is no server, so there is nothing retained anywhere except on your own machine. Everything described above is deleted when you uninstall the extension or clear the extension's data through Chrome.

---

## Changes to this policy

If a future version changes what data is handled, this document will be updated and the "Last updated" date changed. A change that would send data somewhere new will be off by default and will require your explicit action, as Smart Compress does today.

---

## Contact

Questions about this policy, or about the extension's data handling:

- **Email:** `TODO:CONTACT_EMAIL`
- **Publisher:** `TODO:PUBLISHER_NAME`

---

## Chrome Web Store disclosure summary

For convenience, the answers to the developer console's data-use questionnaire:

| Question | Answer |
|---|---|
| Personally identifiable information | Not collected |
| Health information | Not collected |
| Financial and payment information | Not collected |
| Authentication information | Not collected. The user's own API key is stored locally and never transmitted to the developer. |
| Personal communications | Not collected. Prompt text is processed in memory and only leaves the browser if the user enables Smart Compress, in which case it goes to the user's chosen provider, not to the developer. |
| Location | Not collected |
| Web history | Not collected |
| User activity | Not collected. Aggregate counters are stored locally only. |
| Website content | Not collected. Field text is read transiently on user invocation and never transmitted to the developer. |
| Sold or transferred to third parties | No |
| Used or transferred for purposes unrelated to the item's core functionality | No |
| Used or transferred to determine creditworthiness or for lending | No |
