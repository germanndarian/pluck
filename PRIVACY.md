# Pluck privacy policy

*Last updated: December 29, 2026* · Also at [dariangermann.com/pluck/privacy](https://dariangermann.com/pluck/privacy/)

Pluck is a browser extension that finds verification codes in your Gmail, in the Mail app on your Mac and in your text messages, types them into the page you're on and copies them. This page says exactly what it reads, what it keeps, and where it goes.

**The short version:** everything happens on your computer. Pluck has no server, no account, no analytics and no ads. Nothing Pluck reads is sent to its maker or to anyone else.

## When Pluck reads anything

Only after you've given your OK on Pluck's welcome page, and then only while it's watching. It watches when you click Pluck or press its shortcut, and stops after 3 minutes, or as soon as it has found a code. If it's still opening an email when the time is up, it finishes that first. Only messages from the last 2 minutes count.

While the welcome page is open, it also asks Gmail's feed which account you're signed in to, so it can show that Gmail is connected. It takes only your Gmail address from it.

## What Pluck reads

| What | Why | Where it's read |
|---|---|---|
| **Your Gmail:** the sender, subject, short preview and time of new emails, and your Gmail address | To find the email with your code | Gmail's own unread-mail feed (`mail.google.com`), using the login already in your browser |
| **One email's text**, when its preview hides the code | To read the code inside it | That email, opened for a moment in a background tab and closed again |
| **The Mail app:** the sender, subject, short preview and time of emails that arrive while Pluck is watching, in every account set up in the Mail app (Mac only, and only if you install the helper and choose the Mail app instead of Gmail) | To find the email with your code | The index the Mail app keeps on your Mac, read by Pluck's small helper app |
| **One email's text** from the Mail app, when its preview hides the code | To read the code inside it | That email's file on your Mac, read by the helper |
| **Your texts:** the newest incoming text messages, their sender and time (Mac only, and only if you install the Messages helper and, from Pluck 1.4.1 on, didn't skip texts in setup) | To find the text with your code | The Messages database on your Mac, read by Pluck's small helper app |
| **The page you're on:** its text and its form fields | To see whether the code went to your email or your phone, and to find the code field | The page itself |
| **The code** | To type it in and copy it | Your clipboard and the page's code field |

**Junk, Trash, Sent and Drafts** in the Mail app are left alone from Pluck 1.4.1 on: the helper passes nothing from them on and never opens those emails. It tells these folders by their names, and knows what the Mail app, Gmail, Outlook and other providers call them in the languages macOS comes in. A junk or trash folder with a name of your own can't be told apart from any other folder. If the Mail app doesn't say which folder an email is in, Pluck doesn't read it. Version 1.4.0 knows fewer of these names, and can read an email whose folder it doesn't know.

**Texts you skipped** in setup are never read from Pluck 1.4.1 on, even if the helper is installed for the Mail app. Older versions can still read them while the helper is installed.

Pluck never sends, changes or deletes emails or texts, and never presses a page's submit button.

## What Pluck keeps

Everything below is stored by your browser on your computer:

- **Your settings:** which Gmail account to watch, whether you use the Mail app instead of Gmail, whether auto-fill is on, whether you skipped texts, and when you gave your OK.
- **Message IDs** of the last 100 emails and texts Pluck has used or checked, so it doesn't pick up the same code twice. These are IDs only, not the messages.
- **Sites you trusted** with "Fill in & trust", such as `live.com · codes from microsoft.com`. You can see and remove them on the welcome page.
- **The "Check it's me" lock**, only if you switch it on: the ID of a key your browser makes for Pluck, and the time of your last check, which your browser deletes when it closes. The check itself (Touch ID, Windows Hello or your password) is done by your computer. Pluck only learns that you passed, and never sees your fingerprint, face or password.
- **The last code found**, with its sender, subject and preview, the last email Pluck opened without finding a code, and your Gmail address, so the popup can show them. Your browser deletes these when it closes.

Removing Pluck from your browser deletes all of this. If you switched on the lock, its key isn't stored by Pluck but with your passkeys, by your computer or your browser's password manager, which may sync them to your other devices. It can stay there after you switch the lock off or remove Pluck.

## What Pluck shares

Nothing. Pluck doesn't sell, transfer or share any data, doesn't use it for advertising, and doesn't use it for anything except finding and filling in your codes. The only network requests Pluck makes go to `mail.google.com`, to read your own inbox with your own login, and it makes none at all if you use the Mail app instead. The helper makes no network requests: it reads the Mail app's and Messages' files on your Mac and passes what it finds to the extension, nowhere else.

Pluck's use of the data it reads complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/), including the [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) requirements.

## Permissions

| Permission | What Pluck uses it for |
|---|---|
| Access to `mail.google.com` | Reading Gmail's unread-mail feed and opening an email whose preview hides the code |
| `activeTab`, `scripting` | Reading the page you started Pluck on, filling in the code and showing its card there. Pluck only gets into a tab when you click it or press its shortcut there |
| `offscreen` | Watching your inbox and copying the code in a hidden page while the popup is closed |
| `clipboardWrite` | Copying the code |
| `storage` | Keeping the settings and lists above |
| `notifications` | Telling you about a code when Pluck can't show its card on the page |
| `nativeMessaging` | Talking to the helper on your Mac, if you installed it, for texts and for the Mail app |

## Taking your OK back

Click **Take back my OK** on Pluck's welcome page (Pluck popup → ⚙). Pluck stops reading anything until you allow it again. To remove everything, remove Pluck from your browser. Going back from the Mail app to Gmail is one click on the same page. If you installed the Messages helper, see [How do I uninstall?](README.md#questions).

## Questions

Open an issue at [github.com/germanndarian/pluck/issues](https://github.com/germanndarian/pluck/issues). Every line of Pluck is in that repository if you'd like to check any of this yourself.

If this policy changes, the new version will be published here with a new date.
