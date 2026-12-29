// Makes a throwaway Mail-style folder for tests (never your real one): the index the Mail app
// keeps (V10/MailData/Envelope Index) and one .emlx file per message, laid out like on a Mac.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ACCOUNT = '1B2C3D4E-0000-4000-8000-ACC000000001';
const STORE = '9F8E7D6C-0000-4000-8000-5704E0000001';
const APPLE_EPOCH = 978307200; // 2001-01-01 in unix seconds

const index = (dir) => path.join(dir, 'V10', 'MailData', 'Envelope Index');
const sql = (dir, statements) => execFileSync('/usr/bin/sqlite3', [index(dir)], { input: statements }).toString().trim();
const url = (mailbox) => `imap://${ACCOUNT}/${mailbox.split('/').map(encodeURIComponent).join('/')}`;
const q = (s) => (s == null ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);

/** A new, nearly empty Mail folder: one old code email and one you sent yourself, both to be ignored. */
export function initMail(dir, { firstId = 123456, appleTime = false } = {}) {
  fs.mkdirSync(path.join(dir, 'V10', 'MailData'), { recursive: true });
  sql(dir, `
    PRAGMA journal_mode=WAL;
    CREATE TABLE subjects (ROWID INTEGER PRIMARY KEY, subject TEXT COLLATE RTRIM NOT NULL, UNIQUE(subject));
    CREATE TABLE addresses (ROWID INTEGER PRIMARY KEY, address TEXT COLLATE NOCASE NOT NULL, comment TEXT COLLATE BINARY NOT NULL, UNIQUE(address, comment));
    CREATE TABLE summaries (ROWID INTEGER PRIMARY KEY, summary TEXT NOT NULL);
    CREATE TABLE mailboxes (ROWID INTEGER PRIMARY KEY, url TEXT COLLATE BINARY NOT NULL, total_count INTEGER NOT NULL DEFAULT 0,
      unread_count INTEGER NOT NULL DEFAULT 0, deleted_count INTEGER NOT NULL DEFAULT 0, UNIQUE(url));
    CREATE TABLE messages (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, message_id INTEGER NOT NULL DEFAULT 0,
      global_message_id INTEGER NOT NULL DEFAULT 0, remote_id INTEGER, document_id TEXT COLLATE BINARY, sender INTEGER,
      subject_prefix TEXT COLLATE BINARY, subject INTEGER NOT NULL, summary INTEGER, date_sent INTEGER, date_received INTEGER,
      mailbox INTEGER NOT NULL, remote_mailbox INTEGER, flags INTEGER NOT NULL DEFAULT 0, read INTEGER NOT NULL DEFAULT 0,
      flagged INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0,
      conversation_id INTEGER NOT NULL DEFAULT 0, date_last_viewed INTEGER);
    CREATE TABLE labels (message_id INTEGER NOT NULL, mailbox_id INTEGER NOT NULL, PRIMARY KEY(message_id, mailbox_id));
    INSERT INTO sqlite_sequence (name, seq) VALUES ('messages', ${firstId - 1});
  `);
  const old = Date.now() - 10 * 60 * 1000;
  addMail(dir, { from: 'Acme', address: 'no-reply@acme.com', subject: 'Your code', preview: 'Your Acme code is 111111', at: old, appleTime });
  addMail(dir, { from: 'You', address: 'you@bluewin.ch', subject: 'Re: the code', preview: 'My login code is 999999', mailbox: 'Sent Messages', appleTime });
}

const qp = (text) =>
  [...Buffer.from(text, 'utf8')]
    .map((b) => (b === 0x0a ? '\r\n' : b === 0x3d || b > 126 || (b < 32 && b !== 0x09) ? `=${b.toString(16).toUpperCase().padStart(2, '0')}` : String.fromCharCode(b)))
    .join('')
    .replace(/([^\r\n]{60})(?=[^\r\n])/g, '$1=\r\n'); // long lines carry on after "="

/**
 * A new email. `preview` is the line Mail shows under the subject (null: Mail hasn't filled it in
 * yet). `body` (plain text) and `html` become the message file; with neither, there's no file.
 * `labels`: the other folders a Gmail email belongs to. Returns the message's number.
 */
export function addMail(dir, { from = '', address, subject, prefix = null, preview = null, body, html, mailbox = 'INBOX', at = Date.now(), appleTime = false, deleted = 0, labels = [] }) {
  const seconds = Math.floor(at / 1000) - (appleTime ? APPLE_EPOCH : 0);
  const row = Number(sql(dir, `
    INSERT OR IGNORE INTO subjects (subject) VALUES (${q(subject)});
    INSERT OR IGNORE INTO addresses (address, comment) VALUES (${q(address)}, ${q(from)});
    INSERT OR IGNORE INTO mailboxes (url) VALUES ${[mailbox, ...labels].map((name) => `(${q(url(name))})`).join(', ')};
    ${preview == null ? '' : `INSERT INTO summaries (summary) VALUES (${q(preview)});`}
    INSERT INTO messages (sender, subject_prefix, subject, summary, date_sent, date_received, mailbox, deleted) VALUES (
      (SELECT ROWID FROM addresses WHERE address = ${q(address)} AND comment = ${q(from)}), ${q(prefix)},
      (SELECT ROWID FROM subjects WHERE subject = ${q(subject)}), ${preview == null ? 'NULL' : 'last_insert_rowid()'},
      ${seconds}, ${seconds}, (SELECT ROWID FROM mailboxes WHERE url = ${q(url(mailbox))}), ${deleted});
    SELECT last_insert_rowid();
  `));
  for (const name of labels) sql(dir, `INSERT INTO labels VALUES (${row}, (SELECT ROWID FROM mailboxes WHERE url = ${q(url(name))}));`);
  if (body != null || html != null) writeMessage(dir, row, { from, address, subject: `${prefix ?? ''}${subject}`, body, html, mailbox });
  return row;
}

/** Moves an email to another folder, like Mail's junk filter does. */
export function moveMail(dir, row, mailbox) {
  sql(dir, `INSERT OR IGNORE INTO mailboxes (url) VALUES (${q(url(mailbox))}); UPDATE messages SET mailbox = (SELECT ROWID FROM mailboxes WHERE url = ${q(url(mailbox))}) WHERE ROWID = ${row};`);
}

/** Mail fills in the preview a moment after a message arrives. */
export function setPreview(dir, row, preview) {
  sql(dir, `INSERT INTO summaries (summary) VALUES (${q(preview)}); UPDATE messages SET summary = last_insert_rowid() WHERE ROWID = ${row};`);
}

// Message 123456 lives in <account>/<mailbox>.mbox/<id>/Data/3/2/1/Messages/123456.emlx.
function writeMessage(dir, row, { from, address, subject, body, html, mailbox }) {
  const digits = row >= 1000 ? [...String(Math.floor(row / 1000))].reverse() : [];
  const folder = path.join(dir, 'V10', ACCOUNT, `${mailbox}.mbox`, STORE, 'Data', ...digits, 'Messages');
  fs.mkdirSync(folder, { recursive: true });
  const parts = [];
  if (body != null) parts.push(`Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n${qp(body)}`);
  if (html != null) {
    const b64 = Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
    parts.push(`Content-Type: text/html;\r\n\tcharset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}`);
  }
  const boundary = 'Apple-Mail=_0A1B2C3D';
  const message = Buffer.from(
    `Return-Path: <${address}>\r\nFrom: ${from} <${address}>\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\n` +
      `Content-Type: multipart/alternative;\r\n\tboundary="${boundary}"\r\n\r\nThis is a multi-part message.\r\n` +
      parts.map((p) => `--${boundary}\r\n${p}\r\n`).join('') +
      `--${boundary}--\r\n`,
    'utf8',
  );
  const notes = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>flags</key><integer>8590195713</integer></dict></plist>\n';
  fs.writeFileSync(path.join(folder, `${row}.emlx`), Buffer.concat([Buffer.from(`${message.length}\n`), message, Buffer.from(notes)]));
}
