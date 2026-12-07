// Makes a throwaway Messages-style database for tests (never your real one).
//   fake-messages <db> init
//   fake-messages <db> add <sender> <text> [plain]
// Rows are stored like current macOS does: text column empty, text archived in attributedBody.
// "plain" stores it in the text column instead, like older macOS versions.
import Foundation
import SQLite3

let args = CommandLine.arguments
guard args.count >= 3 else { fatalError("usage: fake-messages <db> init | add <sender> <text> [plain]") }
var db: OpaquePointer?
guard sqlite3_open(args[1], &db) == SQLITE_OK else { fatalError("can't open \(args[1])") }

func exec(_ sql: String) {
  var err: UnsafeMutablePointer<CChar>?
  if sqlite3_exec(db, sql, nil, nil, &err) != SQLITE_OK { fatalError(String(cString: err!)) }
}

if args[2] == "init" {
  exec("PRAGMA journal_mode=WAL;")
  exec("CREATE TABLE handle (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, service TEXT);")
  exec("""
    CREATE TABLE message (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, guid TEXT, text TEXT, attributedBody BLOB,
      handle_id INTEGER DEFAULT 0, date INTEGER, is_from_me INTEGER DEFAULT 0, service TEXT);
    """)
  // Something you sent yourself, and an old incoming text: both must be ignored.
  exec("INSERT INTO handle (id, service) VALUES ('+41790000000', 'SMS');")
  exec("INSERT INTO message (guid, text, handle_id, date, is_from_me) VALUES ('a', 'Your code is 999999', 1, \(appleNow()), 1);")
  exec("INSERT INTO message (guid, text, handle_id, date, is_from_me) VALUES ('b', 'Your code is 111111', 1, \(appleNow() - 600_000_000_000), 0);")
} else if args[2] == "add", args.count >= 5 {
  let sender = args[3], text = args[4], plain = args.count > 5 && args[5] == "plain"
  exec("INSERT INTO handle (id, service) VALUES ('\(sender)', 'SMS');")
  let handle = sqlite3_last_insert_rowid(db)
  var stmt: OpaquePointer?
  sqlite3_prepare_v2(db, "INSERT INTO message (guid, text, attributedBody, handle_id, date) VALUES (?, ?, ?, ?, ?)", -1, &stmt, nil)
  sqlite3_bind_text(stmt, 1, UUID().uuidString, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))
  if plain {
    sqlite3_bind_text(stmt, 2, text, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))
  } else {
    let blob = NSArchiver.archivedData(withRootObject: NSAttributedString(string: text))
    _ = blob.withUnsafeBytes { sqlite3_bind_blob(stmt, 3, $0.baseAddress, Int32(blob.count), unsafeBitCast(-1, to: sqlite3_destructor_type.self)) }
  }
  sqlite3_bind_int64(stmt, 4, handle)
  sqlite3_bind_int64(stmt, 5, appleNow())
  guard sqlite3_step(stmt) == SQLITE_DONE else { fatalError(String(cString: sqlite3_errmsg(db))) }
  sqlite3_finalize(stmt)
}
sqlite3_close(db)

func appleNow() -> Int64 { Int64((Date().timeIntervalSince1970 - 978_307_200) * 1_000_000_000) }
