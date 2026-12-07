// Swoop's Messages helper. Chrome starts it while Swoop is watching (native messaging) and
// stops it right after. It reads incoming texts from the Messages database on this Mac,
// from a given moment on, and passes them to the extension. It only reads; it never sends,
// changes or deletes anything.
//
// Protocol (Chrome native messaging: 4-byte length + JSON, both ways):
//   in:  {"type":"watch","since":<unix ms>}
//   out: {"type":"ready","path":…}                                   the database could be opened
//        {"type":"messages","items":[{id,text,from,date}]}            new incoming texts
//        {"type":"error","code":"no-access"|"no-db","detail":…,"path":…}  can't read Messages
// "path" is where this helper lives, so the setup page can tell you exactly what to allow.
import Foundation
import SQLite3

let out = DispatchQueue(label: "swoop.out")

func send(_ object: [String: Any]) {
  guard let json = try? JSONSerialization.data(withJSONObject: object) else { return }
  var length = UInt32(json.count).littleEndian
  let frame = Data(bytes: &length, count: 4) + json
  out.sync { FileHandle.standardOutput.write(frame) }
}

func receive() -> [String: Any]? {
  let header = FileHandle.standardInput.readData(ofLength: 4)
  guard header.count == 4 else { return nil } // Chrome closed the connection
  let length = header.withUnsafeBytes { UInt32(littleEndian: $0.loadUnaligned(as: UInt32.self)) }
  let body = FileHandle.standardInput.readData(ofLength: Int(length))
  return (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
}

// Newer Messages versions keep the text in "attributedBody" (an archived NSAttributedString)
// and leave the plain "text" column empty.
func decodeBody(_ data: Data) -> String? {
  if let attributed = NSUnarchiver.unarchiveObject(with: data) as? NSAttributedString {
    return attributed.string
  }
  // Fallback: the string follows "NSString", a "+" marker and a length.
  guard let marker = data.range(of: Data("NSString".utf8)),
        let plus = data[marker.upperBound...].prefix(12).firstIndex(of: 0x2B) else { return nil }
  var i = plus + 1
  guard i < data.endIndex else { return nil }
  var length = Int(data[i])
  i += 1
  if length == 0x81, i + 2 <= data.endIndex {
    length = Int(data[i]) | Int(data[i + 1]) << 8
    i += 2
  }
  guard i + length <= data.endIndex else { return nil }
  return String(data: data[i..<(i + length)], encoding: .utf8)
}

let appleEpoch = 978_307_200.0 // 2001-01-01 in unix seconds
let selfPath = Bundle.main.executablePath ?? CommandLine.arguments[0]

final class Watcher {
  let path: String
  var db: OpaquePointer?
  var lastRow: Int64 = 0
  var sinceApple: Int64 = 0
  var timer: DispatchSourceTimer?

  init(path: String) { self.path = path }

  func start(sinceMs: Double) {
    sinceApple = Int64((sinceMs / 1000 - appleEpoch) * 1_000_000_000)
    // Without Full Disk Access the Messages folder can't even be looked into, so only call the
    // database missing when its folder is readable and it isn't there.
    let folder = (path as NSString).deletingLastPathComponent
    if FileManager.default.isReadableFile(atPath: folder) && !FileManager.default.fileExists(atPath: path) {
      send(["type": "error", "code": "no-db", "detail": "No Messages database at \(path)", "path": selfPath])
      return
    }
    let flags = SQLITE_OPEN_READONLY | SQLITE_OPEN_URI
    if sqlite3_open_v2("file:\(path)?mode=ro", &db, flags, nil) != SQLITE_OK || !poll() {
      let detail = db.map { String(cString: sqlite3_errmsg($0)) } ?? "could not open"
      send(["type": "error", "code": "no-access", "detail": detail, "path": selfPath])
      return
    }
    send(["type": "ready", "path": selfPath])
    let t = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "swoop.poll"))
    t.schedule(deadline: .now() + .milliseconds(400), repeating: .milliseconds(400))
    t.setEventHandler { [weak self] in _ = self?.poll() }
    t.resume()
    timer = t
  }

  // Sends incoming texts newer than the last one seen. Returns false if the query failed.
  func poll() -> Bool {
    let sql = """
      SELECT m.ROWID, m.text, m.attributedBody, m.date, COALESCE(h.id, '')
      FROM message m LEFT JOIN handle h ON h.ROWID = m.handle_id
      WHERE m.is_from_me = 0 AND m.ROWID > ?1 AND m.date >= ?2
      ORDER BY m.ROWID ASC LIMIT 50
      """
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return false }
    defer { sqlite3_finalize(stmt) }
    sqlite3_bind_int64(stmt, 1, lastRow)
    sqlite3_bind_int64(stmt, 2, sinceApple)

    var items: [[String: Any]] = []
    var step = sqlite3_step(stmt)
    while step == SQLITE_ROW {
      let row = sqlite3_column_int64(stmt, 0)
      lastRow = max(lastRow, row)
      var text = sqlite3_column_text(stmt, 1).map { String(cString: $0) } ?? ""
      if text.isEmpty, let blob = sqlite3_column_blob(stmt, 2) {
        let data = Data(bytes: blob, count: Int(sqlite3_column_bytes(stmt, 2)))
        text = decodeBody(data) ?? ""
      }
      let raw = Double(sqlite3_column_int64(stmt, 3))
      let seconds = raw > 1e12 ? raw / 1e9 : raw // nanoseconds on current macOS, seconds on very old ones
      let from = String(cString: sqlite3_column_text(stmt, 4))
      if !text.isEmpty {
        items.append(["id": row, "text": text, "from": from, "date": (seconds + appleEpoch) * 1000])
      }
      step = sqlite3_step(stmt)
    }
    if step != SQLITE_DONE { return false }
    if !items.isEmpty { send(["type": "messages", "items": items]) }
    return true
  }
}

let home = FileManager.default.homeDirectoryForCurrentUser.path
let dbPath = ProcessInfo.processInfo.environment["SWOOP_CHAT_DB"] ?? "\(home)/Library/Messages/chat.db"
let watcher = Watcher(path: dbPath)

while let message = receive() {
  if message["type"] as? String == "watch", let since = message["since"] as? Double {
    watcher.start(sinceMs: since)
  }
}
exit(0)
