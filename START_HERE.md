# Start here

Plain-language checklist. Part 1 gets it running on your own Chrome in about five minutes. Part 2 puts it on the Chrome Web Store. Do Part 1 first, always.

---

# Part 1: Use it yourself (5 minutes)

## Step 1. Open a terminal in this folder

Open the folder `Token minimizer` in VS Code, then press <kbd>Ctrl</kbd>+<kbd>`</kbd> to open a terminal at the bottom.

## Step 2. Build it

Type this and press Enter:

```
node scripts/build.mjs
```

You should see `✓ manifest valid` and `✓ package written`. If you see red text saying "Build failed", read what it says and fix that before going on.

## Step 3. Open Chrome's extensions page

Type this in Chrome's address bar and press Enter:

```
chrome://extensions
```

## Step 4. Turn on Developer mode

Top right corner of that page. Flip the switch on.

## Step 5. Load the extension

1. Click the **Load unpacked** button (top left, appears after step 4).
2. A folder picker opens.
3. Select the `Token minimizer` folder itself (the one on your Desktop).
4. Click **Select Folder**.

PromptShrink now appears in your list. A settings page opens automatically the first time.

> Pick the main `Token minimizer` folder, not `dist/unpacked`. Both work, but rebuilding deletes and recreates `dist`, which makes Chrome mark the extension broken until you reload it. Loading the main folder avoids that entirely, and your edits appear as soon as you hit refresh.

## Step 6. Try it

1. Go to ChatGPT, Claude, or Gemini.
2. Type a wordy prompt on purpose, for example:
   `Hi there, I was wondering if you could please help me summarize this. Thanks so much!`
3. Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>

The text shrinks. A small card shows how many tokens you saved, with an **Undo** button.

If the keyboard shortcut does nothing, click the small **Shrink** chip that appears just above the text box instead.

**That's it. It works. You can stop here and just use it.**

---

# Part 1b: Sharing it without paying anything

The US$5 fee buys one thing only: a listing on Google's store. It is a one-time charge, not a subscription, and it covers up to 20 extensions. But you never have to pay it. Here are the free routes.

## Free option A: keep using it yourself

What you did in Part 1 is permanent. It survives closing Chrome and restarting your computer. It costs nothing and never expires.

Two things to know:

- Leave Developer mode switched on, and do not move or rename the `Token minimizer` folder. Chrome finds the extension by its folder path.
- Chrome may show a small "Disable developer mode extensions" warning when it starts. Click the X to dismiss it. It is a nag, not a problem.

## Free option B: give it to friends and colleagues

Send them the folder, zipped. They follow the same steps you did: `chrome://extensions` → Developer mode on → Load unpacked → pick the folder.

This works on Chrome, Edge, Brave, and Opera. Fine for a handful of people. It gets annoying past that, because every person has to repeat it and nobody gets automatic updates.

There is no free trick around this. Chrome deliberately blocks installing extensions from a downloaded file, so "just send them an installer" is not an option. That block exists to stop malware and cannot be worked around.

## Free option C: publish on the Microsoft Edge store instead

**This is the best free option if you want a real public listing.**

The Microsoft Edge Add-ons store charges no registration fee. It runs on the same engine as Chrome and accepts the exact same `dist/promptshrink-1.0.0.zip` with zero code changes.

1. Go to https://partner.microsoft.com/dashboard/microsoftedge
2. Sign in with a Microsoft account and register as a developer. No payment step.
3. Upload the same zip file.
4. Fill in the listing using the same copy from [docs/STORE_LISTING.md](docs/STORE_LISTING.md).
5. You still need a public privacy policy link. Part 2, Step 3 below shows the free way to host one.

You get a real store page, a shareable install link, automatic updates for your users, and it works for anyone on Edge. Review usually takes a few days.

The catch, stated plainly: Chrome users cannot install from the Edge store. If reaching Chrome users specifically is the goal, the $5 is unavoidable.

## Not worth trying

- **Firefox's store** is also free, but Firefox handles background scripts differently, so this extension needs code changes before it would run there. Ask if you want that version built.
- **Self-hosting a `.crx` file** does not work on modern Chrome. It blocks these installs.

---

# Part 2: Publish it to the Chrome Web Store

Only do this if you specifically want Chrome users to find and install it. Costs US$5 once, and Google takes anywhere from 1 day to 3 weeks to review.

## Step 1. Test it properly first

Google's reviewers will test it. If they find a bug, you lose weeks. Go through the checklist in [docs/PUBLISHING.md](docs/PUBLISHING.md) under "Step 2. Test it properly".

The single most important check: **after the text shrinks, does the website's send button still work?** Try this on ChatGPT, Claude, Gemini, and Perplexity. Each one is built differently.

## Step 2. Privacy policy — already done

Your contact details are filled in, and the web version is generated. Nothing to write.

## Step 3. Turn on GitHub Pages

Google requires a public web link to the privacy policy. You cannot skip this.

1. Go to https://github.com/Barshana24/Token_minimiser/settings/pages
2. Under **Source**, choose **Deploy from a branch**
3. Branch: **main**, Folder: **/docs**
4. Click **Save**

Wait 1 to 2 minutes, then open this in a private/incognito window:

**https://barshana24.github.io/Token_minimiser/privacy-policy.html**

It must load without asking you to log in. That's the URL you paste into the store form.

If you ever edit `docs/PRIVACY_POLICY.md`, run `npm run docs` to regenerate the web version, then commit both files. That keeps the published page and the repo copy from disagreeing, which reviewers do check.

## Step 4. Take screenshots

You need at least one, ideally five. They must be exactly **1280×800** pixels.

Take real screenshots of the extension working. Do not draw fake ones, Google checks.

What to capture is listed in [docs/STORE_LISTING.md](docs/STORE_LISTING.md) under "Screenshots".

Before uploading, look at each screenshot and make sure it does not show your API key, your email, or anything private.

## Step 5. Pay the developer fee

1. Go to https://chrome.google.com/webstore/devconsole
2. Sign in with the Google account you want to own this forever. You cannot move it later.
3. Accept the agreement and pay US$5.

## Step 6. Upload

1. Click **Add new item**.
2. Upload the file `dist/promptshrink-1.0.0.zip`.
3. Fill in the form. Every single answer you need is already written for you in [docs/STORE_LISTING.md](docs/STORE_LISTING.md), ready to copy and paste. That includes the description, the category, and the tricky "justify your permissions" answers.
4. Paste your privacy policy link from Step 3.
5. Click **Submit for review**.

## Step 7. Wait

Google emails you. Because this extension works on all websites, expect the slower end, closer to 1 to 3 weeks.

If they reject you, the email says exactly why. The four most common reasons and how to answer each are written out in [docs/PUBLISHING.md](docs/PUBLISHING.md) under "If you are rejected".

---

# If you change the code later

Run these two commands, then re-upload the new zip:

```
npm test
node scripts/build.mjs
```

`npm test` must say `pass 28` and `fail 0`. If anything fails, do not ship it.

When you upload an update, first increase the `version` number in `manifest.json`. Change `"version": "1.0.0"` to `"1.0.1"`. Google rejects uploads that reuse a version number.

---

# Quick reference

| I want to... | Do this |
|---|---|
| Shrink a prompt | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> in any text box |
| Undo a shrink | Click **Undo** on the card that appears |
| Change how aggressive it is | Click the toolbar icon → Settings |
| Turn it off on one website | Click the toolbar icon → *Turn off on this site*, then reload |
| See how many tokens I saved | Click the toolbar icon |
| Rebuild after editing code | `node scripts/build.mjs` |
| Reload after rebuilding | `chrome://extensions` → click the refresh arrow on PromptShrink |
