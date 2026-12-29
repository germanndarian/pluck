// The oldest helper that may read the Mail app. Older ones are asked to update first:
//   1  (says no version at all) can only read texts, and reads them even when told not to
//   2  misses the names of many junk, trash, sent and drafts folders
//   3  knows those names, and skips an email when it can't tell which folder it's in
export const MAIL_HELPER = 3;
export const tooOldForMail = (msg) => (msg.v ?? 1) < MAIL_HELPER;
