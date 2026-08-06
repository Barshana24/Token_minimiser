# Publishing PromptShrink

End-to-end walkthrough from a working local build to a live Web Store listing. Expect roughly two hours of your own effort, then somewhere between a day and three weeks of review, depending on how the permission set is assessed.

---

## Before you start

| Requirement | Detail |
|---|---|
| Google account | Use one you will still control in five years. The listing cannot be moved between accounts. |
| Developer registration fee | US$5, one time, covers up to 20 extensions |
| A public privacy policy URL | Mandatory here, because the extension handles user-typed content |
| Node 20.12 or newer | For the build script, which uses `zlib.crc32` |
| Python with Pillow | Only needed to regenerate icons and promo art |

---

## Step 1. Verify the build locally

Never submit a package you have not run.

```bash
npm test                    # 11 unit tests
node scripts/build.mjs      # validate, stage, and zip
```

The build refuses to package on a malformed manifest, a missing referenced file, an inline script or event handler that MV3's CSP would block, a remote resource reference, or a description over 132 characters. If it prints a failure, fix the cause rather than working around it. Each check exists because it maps to a store rejection.

Then load it:

1. `chrome://extensions`
2. **Developer mode** on
3. **Load unpacked** → select `dist/unpacked`

---

## Step 2. Test it properly

Reviewers do test extensions, and a functional bug found in review costs you a full review cycle. Work through this list.

### Core behavior

- [ ] On ChatGPT: type a padded prompt, press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>. Text shortens in place.
- [ ] **The site's send button becomes enabled after the swap.** This is the single most important check. If it stays greyed out, the editor's internal model did not update and the write-back path needs attention.
- [ ] Repeat on Claude.ai, Gemini, and Perplexity. These use different editors and exercise different code paths.
- [ ] Repeat in a plain `<textarea>`.
- [ ] Click **Undo**. The original text returns character-for-character.
- [ ] The Shrink chip appears on focus, follows the box on scroll, and disappears on blur.
- [ ] The chip does **not** appear in short fields like a search box.

### Safety

- [ ] Paste a prompt containing a fenced code block. Shrink. The code is byte-identical, including its comments and spacing.
- [ ] Paste a prompt containing a long URL with query parameters. Shrink. The URL is intact.
- [ ] Shrink an empty field. You get a clear message, not a crash.
- [ ] Shrink text that is already terse. You get "already about as small as it gets", and the text is unchanged.

### Settings

- [ ] Each of the three strength tiers changes the live preview on the options page.
- [ ] Global off switch stops the chip and the shortcut.
- [ ] *Turn off on this site*, then reload: nothing appears on that site.
- [ ] Unchecking the chip leaves the shortcut working.
- [ ] The savings counter increases and the toolbar badge updates.
- [ ] Reset counter zeroes both the page and the badge.

### Smart Compress

Test both with and without a key, since most users will never enable it and that path must stay clean.

- [ ] With it off, open DevTools → Network on the service worker. Shrink several prompts. **Zero requests.** Confirm this before submitting; it is the central privacy claim.
- [ ] Toggling it on triggers Chrome's permission prompt.
- [ ] Declining that prompt leaves the toggle off with an explanatory message.
- [ ] **Test connection** with a valid key succeeds and shows a compressed sample.
- [ ] **Test connection** with a deliberately wrong key shows a readable error, not a raw stack trace.
- [ ] With it enabled and a valid key, shrinking shows "Smart" in the result card.
- [ ] Turn off Wi-Fi, then shrink. You still get the local result plus a warning. It must not hang.

### Hygiene

- [ ] `chrome://extensions` shows no errors for the extension.
- [ ] Service worker console is clean.
- [ ] Browse ten unrelated sites. No console errors, no visual interference, no layout shift.

---

## Step 3. Host the privacy policy

Required, and the store will not accept the submission without a working URL.

1. Open `docs/PRIVACY_POLICY.md` and replace `TODO:CONTACT_EMAIL` and `TODO:PUBLISHER_NAME`.
2. Publish it somewhere public. GitHub Pages, a public Notion page, or your own site all work.
3. Open the URL in a private window to confirm it loads without a login.

Do not link to a file inside a private repository. Reviewers will hit a 404 and reject.

---

## Step 4. Take screenshots

At least one, at exactly **1280×800**. Aim for five. `docs/STORE_LISTING.md` lists the recommended set and the reasoning behind each.

Take real screenshots of the running extension. Do not mock them up: it violates store policy and reviewers spot it.

Check before uploading that no screenshot contains a real API key, an account name, or anything personal.

---

## Step 5. Register as a developer

1. Go to https://chrome.google.com/webstore/devconsole
2. Sign in and accept the developer agreement
3. Pay the US$5 fee
4. Fill in your publisher details

If you publish under an organisation name rather than your own, expect an extra verification step and allow additional time.

---

## Step 6. Create the listing

Click **Add new item** and upload `dist/promptshrink-1.0.0.zip`.

Then work through the tabs, pulling copy from `docs/STORE_LISTING.md`:

**Store listing tab**
- Description: the long block from the listing doc
- Category: Productivity → Workflow & Planning
- Language: English (United States)
- Screenshots: the set from step 4
- Promo tiles: `icons/promo-small-440x280.png` and, optionally, `icons/promo-marquee-1400x560.png`
- Support URL and homepage URL

**Privacy tab**
- Single purpose: the statement in the listing doc
- Permission justifications: one per permission, all pre-written in the listing doc
- Remote code: **No**
- Data-use declarations: all boxes unticked
- All three certification checkboxes ticked
- Privacy policy URL from step 3

**Distribution tab**
- Visibility: Public
- Regions: all, unless you have a reason to restrict
- Pricing: Free

---

## Step 7. Submit

Click **Submit for review**.

Expected timelines, from most to least likely:

| Situation | Typical wait |
|---|---|
| Straightforward review | 1 to 3 business days |
| Flagged for broad host permissions | 1 to 3 weeks |
| Rejected, needs resubmission | Add another full cycle |

`<all_urls>` puts this extension in the slower bucket. That is expected and is the price of working on every site. The justification in `docs/STORE_LISTING.md` is written specifically to address it, and the claims it makes are all verifiable in the source, which is the point.

---

## If you are rejected

Rejections arrive by email with a policy reference. They are usually specific and fixable.

The four most common causes for an extension shaped like this one:

**"Request access to the narrowest permissions"**
Reviewers want confirmation that `<all_urls>` is genuinely necessary. Reply with the justification from the listing doc, emphasising that the script only reads a field when the user invokes it and that a fixed site list would break the core use case. Do not simply resubmit unchanged.

**"Privacy policy is inadequate or unreachable"**
Confirm the URL loads in a private window, that it names the extension explicitly, and that it covers the Smart Compress data flow. The bundled policy does all three.

**"Missing or inaccurate data-use disclosure"**
Make sure the Smart Compress disclosure in the description matches what the policy says. Mismatch between listing text and policy text triggers this.

**"Functionality does not match the description"**
Usually means the reviewer could not get it working. Re-run step 2 on a clean profile. Consider adding a short demo video URL to the listing.

Fix, bump the version in `manifest.json`, rebuild, upload, resubmit.

---

## After it is live

### Immediately

- [ ] Install from the public store URL on a machine that has never had the unpacked version. Fresh-install bugs hide behind a dev profile.
- [ ] Confirm the welcome page opens on first install.
- [ ] Confirm the listing renders correctly, screenshots included.

### First week

- [ ] Watch reviews daily. Early reviews weigh heavily on ranking and early bug reports are your best signal.
- [ ] Answer every review, including the negative ones. Public responses are visible to future visitors.
- [ ] Check the console's error reports if you enabled them.

### Ongoing

Version bumps: increment `version` in `manifest.json`, rebuild, upload. Updates review faster than the initial submission. Users receive them automatically within a few hours.

A patch that adds no permissions and changes no data handling usually clears in under a day. Adding a permission puts you back in a full review.

---

## Maintenance watch list

Ordered by likelihood, from `docs/ARCHITECTURE.md`:

1. **A major chat UI changes its editor.** The symptom is specific and easy to spot: text visibly replaces but the site's send button stays disabled. Keep step 2's four-site check in your update routine.
2. **`execCommand('insertText')` removal.** Deprecated but still the only reliable path into a rich-text editor's own pipeline. A fallback exists. Watch Chrome release notes.
3. **New AI tools.** No work needed. Universal detection is exactly why the extension is built this way.
4. **Rule improvements.** Add to `lib/rules.js`, add a test, ship. Longer phrases before shorter ones they contain.

---

## Version history

| Version | Date | Notes |
|---|---|---|
| 1.0.0 | unreleased | Initial submission |
