<div align="center">

<img src="icons/128.png" width="88" height="88" alt="Pluck">

# Pluck

### Verification codes, caught mid-air.

Pluck watches your email and your texts for that *"your code is 482913"* message.<br>
The moment it lands, Pluck types the code into the page and copies it for you.

<br>

<a href="https://chromewebstore.google.com/detail/jaeekghajdblpjgfnhdadpnacinacckc"><img src="https://img.shields.io/badge/Add_to_Chrome-free-34d399?style=for-the-badge&logo=googlechrome&logoColor=white&labelColor=0b0b0e" alt="Add to Chrome, free"></a>
<img src="https://img.shields.io/badge/Chrome_·_Brave_·_Edge_·_Arc-extension-22d3ee?style=for-the-badge&labelColor=0b0b0e" alt="Chrome, Brave, Edge and Arc">
<img src="https://img.shields.io/badge/Data-stays_on_your_computer-a1a1aa?style=for-the-badge&labelColor=0b0b0e" alt="Your data stays on your computer">
<a href="https://dariangermann.com/pluck/"><img src="https://img.shields.io/badge/Website-dariangermann.com%2Fpluck-f5f5f3?style=for-the-badge&labelColor=0b0b0e" alt="Website: dariangermann.com/pluck"></a>

<br><br>

<img src="docs/hero.svg" width="100%" alt="A code arrives by email and Pluck fills it into the login page">

</div>

<br>

## The twenty-second dance, gone

You know it. The site says *"we sent you a code"*. You switch to Gmail and wait. You refresh, open the email, find the code, copy it, switch back and paste.

**With Pluck, you click once.** The code shows up in the field, usually less than a second after it arrives.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Faster than you</h3>
      Checks your inbox every second and grabs the code the instant it lands. Typical time from email to filled-in field: <b>under a second</b>.
    </td>
    <td width="50%" valign="top">
      <h3>✍️ Fills it in for you</h3>
      Types the code straight into the code field, whether it's one box or one box per digit. It's also on your clipboard, just in case. It never presses Submit.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>📱 Email <i>and</i> texts</h3>
      On a Mac with an iPhone, Pluck also catches codes sent by text message. It reads them from the Messages app.
    </td>
    <td valign="top">
      <h3>👀 Reads the page</h3>
      <i>"We texted you a code"</i> → Pluck watches your texts. <i>"Check your email"</i> → it watches Gmail. Can't tell? It watches both.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🔒 Private by design</h3>
      No servers, no accounts, no tracking. Pluck only looks while it's watching, and only at messages from the last two minutes.
    </td>
    <td valign="top">
      <h3>🧩 Zero configuration</h3>
      Uses the Gmail you're already signed into. No API keys, no Google Cloud project, no passwords.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🛡️ Won't fall for fake sites</h3>
      Pluck only types a code into the site that sent it. On a look-alike login page it holds the code back and warns you, so a fake site can't use Pluck to get past your two-step login.
    </td>
    <td valign="top">
      <h3>📬 Not only Gmail</h3>
      No Gmail? On a Mac, Pluck can read the <b>Mail</b> app instead. Bluewin, iCloud, Outlook, GMX: any account you've set up in Mail works.
    </td>
  </tr>
</table>

<br>

## Install

<div align="center">
  <a href="https://chromewebstore.google.com/detail/jaeekghajdblpjgfnhdadpnacinacckc"><img src="https://img.shields.io/badge/Add_to_Chrome-free-34d399?style=for-the-badge&logo=googlechrome&logoColor=white&labelColor=0b0b0e" height="40" alt="Add to Chrome, free"></a>
</div>

<br>

**1.** Add Pluck from the [Chrome Web Store](https://chromewebstore.google.com/detail/jaeekghajdblpjgfnhdadpnacinacckc). It's free, and it works in Brave, Edge and Arc too.

**2.** Pluck opens its welcome page and walks you through the rest: pin it, give it your OK, and check that Gmail is connected. Every step **ticks itself off** the moment it's done, so you always know where you are.

<div align="center">
  <img src="docs/welcome.png" width="680" alt="Pluck's welcome page with the setup steps ticked off">
</div>

### Texts too, on a Mac

To catch codes sent by text, add Pluck's small Messages helper. Open **Terminal**: press <kbd>⌘</kbd> <kbd>Space</kbd>, type `Terminal`, press <kbd>Return</kbd>. Paste this and press <kbd>Return</kbd>:

```bash
curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/main/install.sh | bash -s -- --helper-only
```

The welcome page then shows the one-time macOS OK it needs (Full Disk Access, for the helper only, not Chrome) and ticks it off.

### Email that isn't Gmail, on a Mac

Gmail needs nothing but the login already in your browser, so that's what Pluck uses by default. Is your address at Bluewin, iCloud, Outlook, GMX or anywhere else? Add the account to the **Mail** app on your Mac, then click **No Gmail? Use the Mail app instead** in the Gmail step of Pluck's welcome page. Pluck then catches codes from every account in Mail, through the same small helper as for texts (the command above) and the same one-time macOS OK. Nothing else to set up.

Keep Mail open when you ask a site for a code, so the email can come in.

<details>
<summary><b>Install from the source instead</b></summary>
<br>

**On a Mac:** paste this into Terminal. It installs Pluck and the Messages helper in one go:

```bash
curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/main/install.sh | bash
```

Chrome then opens its extensions page. Switch on **Developer mode** (top right), then click **Load unpacked**. Press <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>G</kbd>, <kbd>⌘</kbd> <kbd>V</kbd>, <kbd>Return</kbd>, and click **Select**. The folder's location is already copied for you.

**On Windows or Linux, or without Terminal:**

1. Download **Pluck.zip** from the [latest release](https://github.com/germanndarian/pluck/releases/latest) and unzip it. The green **Code → Download ZIP** button on this page works too.
2. In Chrome, open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder.
4. Follow the welcome page.

Gmail codes work everywhere. Codes sent by text, and email from the Mail app, need a Mac.
</details>

<br>

## Use it

1. Ask a site to send you a code.
2. Click **Pluck** in your toolbar, or press <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>C</kbd> (<kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>C</kbd> on Windows) on any tab.
3. That's it. The code is typed in and on your clipboard.

<div align="center">
  <img src="docs/in-action.png" width="560" alt="A login page with the code filled in and Pluck's 'Filled in & copied' card">
  &nbsp;
  <img src="docs/popup.png" width="240" alt="Pluck's popup showing the code it caught">
</div>

<br>

## How it works

```mermaid
flowchart TD
    A(["You click Pluck"]) --> B{"What does the page say?"}
    B -->|"check your email"| C["📧 Gmail or the Mail app"]
    B -->|"we texted you"| D["💬 Messages on your Mac"]
    B -->|"can't tell"| E["📧 + 💬 both"]
    C --> F(["Code found"])
    D --> F
    E --> F
    F --> H{"Is this page the site that sent it?"}
    H -->|"yes"| G["Typed in · copied · card shown"]
    H -->|"no, or can't tell"| I["Copied · warning card"]
```

- **Email.** Pluck reads Gmail's own inbox feed (the one behind Gmail's unread counter), using the login already in your browser. It checks the Primary and Updates tabs every second. Sometimes the code is hidden from the preview line. Then Pluck opens that one email in a background tab for a moment, reads the code and closes the tab again.
- **The Mail app.** If you use it instead of Gmail, the helper below also reads the index the Mail app keeps on your Mac: the sender, subject and preview of emails that arrive while Pluck is watching, for every account in Mail. When a preview hides the code, it reads that one email's file. It's the fallback for people without Gmail: the Mail app takes Gmail's place, and Gmail is then left alone.
- **Texts.** A tiny helper reads new incoming texts from the Messages database on your Mac. Your browser starts it only while Pluck is watching, and it never sends, changes or deletes anything. macOS asks you to allow it once, under Full Disk Access. Only the helper gets that access, never your browser.
- **Filling in.** Pluck finds the code field: fields marked as one-time codes, rows of digit boxes, and fields labelled *code*, *OTP*, *PIN* and similar. It types the code the way a keyboard would, so the site notices. Pages without a clear code field are left alone.
- **Finding the code.** Pluck understands English, German, French, Italian and Spanish wording. It skips order numbers, prices, dates, phone numbers and promo codes.
- **The site check.** Before typing a code in, Pluck compares the page's address with the sender's address. A code from `zillow.com` goes into `www.zillow.com`, but never into `zi11ow-login.com` or `zillow.xyz`.

<br>

## Safe by default

Auto-filling codes comes with one real risk: a fake copy of a login page. The fake page asks the real site to send you a code, then waits for you to type it in. Pluck doesn't fall for that.

<div align="center">
  <img src="docs/site-check.png" width="620" alt="Pluck's card on a look-alike page: 'Not filled in. This code came from acme.com, but this page is acme-login.net.'">
</div>

- **Same site: filled in.** The code goes in when the page belongs to whoever sent it. Pluck also knows that some companies use more than one address, like Microsoft (`microsoft.com` and `live.com`).
- **Different site: held back.** Pluck only copies the code and tells you where it came from and where you are. If the page is right after all, click **Fill in & trust**. Pluck remembers that site and sender, so you only do this once.
- **Texts.** Most texts don't say which site they're for, so Pluck asks once per site. Texts that end in `@site.com #123456` say it themselves, and fill in right away.
- **Pages anyone can make**, like Google Forms, never get a code by themselves.

You can see and remove the sites you trusted on the welcome page (Pluck popup → ⚙).

<br>

## Privacy

|  |  |
|---|---|
| **You decide** | Pluck reads nothing until you click **Allow** on its welcome page, and you can take that back there any time. |
| **Nothing leaves your computer** | There's no Pluck server and no analytics. Your mail and texts are read on your machine and nowhere else. |
| **It only looks when you ask** | Pluck watches for at most three minutes after you click it, then stops. |
| **Lock it if you like** | Switch on **Check it's me** on the welcome page, and Pluck asks for Touch ID or Windows Hello before it starts, at most once every 30 minutes. Your computer does the check; Pluck never sees your fingerprint or password. |
| **Only fresh messages** | Only messages from the last two minutes count. Older ones are ignored. |
| **Checked downloads** | The Mac installer only installs the Messages helper if it matches the checksum written into the installer. Anything else stops it before it changes your Mac. |
| **Every line is readable** | It's plain JavaScript and one Swift file. Start with [`background.js`](background.js), and [`site.js`](site.js) for the site check. |

The privacy policy ([on the website](https://dariangermann.com/pluck/privacy/), or [PRIVACY.md](PRIVACY.md) here) lists exactly what Pluck reads, what it keeps, and why it needs each permission.

<br>

## Questions

<details>
<summary><b>Why does Chrome need "Developer mode"?</b></summary>
<br>
Only if you install from the source. Chrome then loads Pluck straight from the folder on your computer, and Developer mode is the switch that allows that. It doesn't change anything else about Chrome. Pluck from the Chrome Web Store doesn't need it.
</details>

<details>
<summary><b>The welcome page says I'm not signed in to Gmail</b></summary>
<br>
Pluck uses the Gmail account signed in to the same Chrome profile. Click <b>Sign in to Gmail</b>, sign in, and come back. The step ticks itself off.
</details>

<details>
<summary><b>I have more than one Gmail account</b></summary>
<br>
Pick the account to watch on the welcome page or at the bottom of Pluck's popup. 1 is the account you signed into first.
</details>

<details>
<summary><b>My email isn't Gmail (Bluewin, iCloud, Outlook, GMX…)</b></summary>
<br>
On a Mac, set the account up in the <b>Mail</b> app, then open Pluck's welcome page (Pluck popup → ⚙) and click <b>No Gmail? Use the Mail app instead</b> in the Gmail step. A step for the Mail app appears and shows what's missing, if anything: the helper, or the one-time Full Disk Access OK. <b>Use Gmail after all</b> takes you back. On Windows and Linux, Pluck reads Gmail only.
</details>

<details>
<summary><b>Codes from the Mail app are slow, or don't show up</b></summary>
<br>
Pluck sees an email the moment the Mail app has it, so Mail has to be open and has to fetch it. If codes take long, click the envelope button in Mail to fetch new mail, and check <b>Mail → Settings → General → Check for new messages</b> is set to <b>Automatically</b>. Emails in Junk, Trash, Sent and Drafts are left alone, so check there if a code never shows up.
</details>

<details>
<summary><b>Codes sent by text don't show up</b></summary>
<br>
Texts reach Pluck through the Messages app on your Mac. On your iPhone, go to <b>Settings → Apps → Messages → Text Message Forwarding</b> and switch on your Mac. The welcome page (Pluck popup → ⚙) shows exactly what's missing.
</details>

<details>
<summary><b>Pluck says “Not filled in”</b></summary>
<br>
That's the site check. The code came from a different address than the page you're on, or Pluck couldn't tell where it came from. The code is still copied. Look at the address bar: if it's the site you meant to sign in to, click <b>Fill in & trust</b> on the card (or in the popup) and Pluck remembers it. If it isn't, close the page and don't paste the code.
</details>

<details>
<summary><b>Does it work in Brave, Edge, Arc or Vivaldi?</b></summary>
<br>
Yes. They're all built on Chrome, and they install Pluck from the Chrome Web Store too. The Mac installer also connects the Messages helper to them.
</details>

<details>
<summary><b>How do I update?</b></summary>
<br>
From the Chrome Web Store, Pluck updates itself. Installed from the source? Run the install command again, then open <code>chrome://extensions</code> and click the ↻ arrow on Pluck.
</details>

<details>
<summary><b>How do I uninstall?</b></summary>
<br>

```bash
curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/main/install.sh | bash -s -- --uninstall
```

Then click **Remove** on Pluck in `chrome://extensions`, and remove `pluck-messages` from Full Disk Access in System Settings.
</details>

<details>
<summary><b>Is the Gmail feed official?</b></summary>
<br>
It's the feed Gmail has served for years to power unread-mail counters. Google documents it, though mainly for Workspace accounts. It works for personal Gmail today. If Google ever changes it, Pluck will need an update.
</details>

<br>

## For developers

```
manifest.json, *.js, *.html, *.css, icons/   the extension (Manifest V3, no dependencies, no build step)
helper/      the helper for macOS, which reads Messages and the Mail app (one Swift file), and its build script
dev/         tests, screenshot and icon tooling, the Chrome Web Store build
docs/        the README's pictures
install.sh   the Mac installer
```

The repository folder *is* the extension, so you can load it in Chrome as it is.

```bash
node --test dev/*.test.mjs         # code finding, page reading, site check, lock, skipped texts, the helper (on a throwaway Messages database and Mail folder)
cd dev && npm install && npm run e2e   # the real extension in Chromium, against a fake Gmail, fake Messages and a fake Mail app
cd dev && npm run store                # the zip to upload to the Chrome Web Store, in dist/
```

**Making a release:** raise `version` in `manifest.json`. If the helper's code changed, build it with `helper/build.sh`, set `release` and `helper_sha256` in `install.sh` to the new version and to `shasum -a 256` of the build, and commit. Then set `INSTALL_COMMIT` in `welcome.js` to that commit, so the welcome page's command installs the new helper, and commit again. Publish a GitHub release `vX.Y.Z` at that second commit, with `Pluck.zip` and the `pluck-messages` you built. The commands on dariangermann.com/pluck point to one exact commit of `install.sh` too, so move them to the same one.

The end-to-end test loads the real extension, serves a fake Gmail over HTTPS and points the helper at a throwaway Messages database and a throwaway Mail folder. It runs over 80 checks: speed, auto-fill, texts, the Mail app, the site check, the lock, the welcome page, and what happens when things go wrong. It needs Playwright's Chromium once: `npx playwright install chromium`.

<br>

<div align="center">
<sub>MIT licensed · made for everyone who's tired of copying codes</sub>
</div>
