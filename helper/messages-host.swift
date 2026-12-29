// Pluck's Messages helper. Chrome starts it while Pluck is watching (native messaging) and
// stops it right after. It reads incoming texts from the Messages database on this Mac and,
// if you switched that on, new emails from the Mail app's index, from a given moment on, and
// passes them to the extension. It only reads; it never sends, changes or deletes anything.
//
// Protocol (Chrome native messaging: 4-byte length + JSON, both ways):
//   in:  {"type":"watch","since":<unix ms>,"texts":<bool, default true>,"mail":<bool, default false>,
//         "mailSince":<unix ms, default since>}                       the moment for emails, if it's another one
//        {"type":"read","id":<mail id>}                               one email's text, when its preview hides the code
//   out: {"type":"ready","path":…}                                   the Messages database could be opened
//        {"type":"messages","items":[{id,text,from,date}]}            new incoming texts
//        {"type":"error","code":"no-access"|"no-db","detail":…,"path":…}  can't read Messages
//        {"type":"mail-ready","path":…}                              the Mail app's index could be opened
//        {"type":"mail","items":[{id,subject,preview,from,fromEmail,date}]}  new emails
//        {"type":"mail-error","code":"no-access"|"no-db"|"unsupported","detail":…,"path":…}  can't read Mail
//        {"type":"body","id":…,"text":…}                              the answer to "read" (no text: couldn't read it)
// "path" is where this helper lives, so the setup page can tell you exactly what to allow.
// Every answer carries "v": a helper from before Mail support has none, and 2 missed the names of
// many junk, trash, sent and drafts folders. That's how the extension knows to ask for an update.
import Foundation
import SQLite3

let out = DispatchQueue(label: "pluck.out")

let helperVersion = 3

func send(_ message: [String: Any]) {
  var object = message
  object["v"] = helperVersion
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
  var started = false

  init(path: String) { self.path = path }

  func start(sinceMs: Double) {
    if started { return }
    started = true
    sinceApple = Int64((sinceMs / 1000 - appleEpoch) * 1_000_000_000)
    // Without Full Disk Access the Messages folder can't even be looked into, so only call the
    // database missing when its folder is readable and it isn't there.
    let folder = (path as NSString).deletingLastPathComponent
    if FileManager.default.isReadableFile(atPath: folder) && !FileManager.default.fileExists(atPath: path) {
      send(["type": "error", "code": "no-db", "detail": "No Messages database at \(path)", "path": selfPath])
      return
    }
    let flags = SQLITE_OPEN_READONLY | SQLITE_OPEN_URI
    let opened = sqlite3_open_v2("file:\(path)?mode=ro", &db, flags, nil) == SQLITE_OK
    sqlite3_busy_timeout(db, 250) // Messages, or a second helper, may be busy with it for a moment
    if !opened || !poll() {
      let detail = db.map { String(cString: sqlite3_errmsg($0)) } ?? "could not open"
      send(["type": "error", "code": "no-access", "detail": detail, "path": selfPath])
      return
    }
    send(["type": "ready", "path": selfPath])
    let t = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "pluck.poll"))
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

// --- The Mail app ---
//
// Mail keeps an index of every message in ~/Library/Mail/V<n>/MailData/Envelope Index (SQLite):
// sender, subject, the preview line and the time it arrived. That's what is read here, the same
// way the texts are. Each message's full text is in its own .emlx file, which is only opened
// when the extension asks for one email whose preview hides the code.
// Apple doesn't document any of this, so nothing below takes a table or column for granted.

final class MailWatcher {
  let root: String // ~/Library/Mail
  let queue = DispatchQueue(label: "pluck.mail")
  var base = "" // …/V10
  var db: OpaquePointer?
  var sql = ""
  var folderSQL = "" // which folder one email is in right now
  var since = 0.0 // unix seconds
  var floorRow: Int64 = 0
  var passedOn: [Int64: Bool] = [:] // emails passed on in this run, and whether they had a preview yet
  var stores: [String]? // the folders that hold .emlx files
  var timer: DispatchSourceTimer?
  var started = false

  init(root: String) { self.root = root }

  func start(sinceMs: Double) { queue.async { self.begin(sinceMs) } }

  private func fail(_ code: String, _ detail: String) {
    started = false
    if db != nil { sqlite3_close(db); db = nil }
    send(["type": "mail-error", "code": code, "detail": detail, "path": selfPath])
  }

  private func begin(_ sinceMs: Double) {
    if started { return }
    started = true
    since = sinceMs / 1000
    let fm = FileManager.default

    // Without Full Disk Access macOS won't even list the Mail folder. Only call it missing when
    // the folder it should be in can be looked into and it isn't there.
    let versions: [String]
    do {
      versions = try fm.contentsOfDirectory(atPath: root)
    } catch {
      let around = try? fm.contentsOfDirectory(atPath: (root as NSString).deletingLastPathComponent)
      let missing = around.map { !$0.contains((root as NSString).lastPathComponent) } ?? false
      return fail(missing ? "no-db" : "no-access", error.localizedDescription)
    }
    // One folder per storage format ("V10" today): take the newest one that has an index.
    let newest = versions
      .compactMap { name -> (Int, String)? in
        guard name.hasPrefix("V"), let n = Int(name.dropFirst()) else { return nil }
        return (n, "\(root)/\(name)")
      }
      .sorted { $0.0 > $1.0 }
      .first { fm.fileExists(atPath: "\($0.1)/MailData/Envelope Index") }
    guard let folder = newest?.1 else { return fail("no-db", "No Mail index in \(root)") }
    base = folder

    guard sqlite3_open_v2("\(base)/MailData/Envelope Index", &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else {
      return fail("no-access", db.map { String(cString: sqlite3_errmsg($0)) } ?? "could not open")
    }
    sqlite3_busy_timeout(db, 250)
    let messages = columns("messages")
    guard !messages.isEmpty else { return fail("no-access", String(cString: sqlite3_errmsg(db))) }
    guard messages.contains("date_received") else { return fail("unsupported", "The Mail index has no date_received column") }
    // Without knowing which folder an email is in, junk, the trash, sent mail and drafts can't be
    // told apart from the rest. Then nothing is read at all.
    guard messages.contains("mailbox"), columns("mailboxes").contains("url"),
          columns("labels").isSuperset(of: ["message_id", "mailbox_id"]) else {
      return fail("unsupported", "The Mail index doesn't say which folder an email is in")
    }
    sql = query(messages)
    folderSQL = """
      SELECT COALESCE(b.url, ''), \(labels) FROM messages m LEFT JOIN mailboxes b ON b.ROWID = m.mailbox
      WHERE m.ROWID = ?1 \(messages.contains("deleted") ? "AND m.deleted = 0" : "")
      """

    // Mail numbers messages in the order they arrive, so the newest few hundred cover any 2 minutes.
    var stmt: OpaquePointer?
    if sqlite3_prepare_v2(db, "SELECT COALESCE(MAX(ROWID), 0) FROM messages", -1, &stmt, nil) == SQLITE_OK,
       sqlite3_step(stmt) == SQLITE_ROW {
      floorRow = max(0, sqlite3_column_int64(stmt, 0) - 500)
    }
    sqlite3_finalize(stmt)

    guard poll() else { return fail("unsupported", String(cString: sqlite3_errmsg(db))) }
    send(["type": "mail-ready", "path": selfPath])
    let t = DispatchSource.makeTimerSource(queue: queue)
    t.schedule(deadline: .now() + .milliseconds(500), repeating: .milliseconds(500))
    t.setEventHandler { [weak self] in _ = self?.poll() }
    t.resume()
    timer = t
  }

  private func columns(_ table: String) -> Set<String> {
    var names = Set<String>()
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, "PRAGMA table_info(\(table))", -1, &stmt, nil) == SQLITE_OK else { return names }
    defer { sqlite3_finalize(stmt) }
    while sqlite3_step(stmt) == SQLITE_ROW {
      if let name = sqlite3_column_text(stmt, 1) { names.insert(String(cString: name)) }
    }
    return names
  }

  // Gmail accounts keep every email in "All Mail" and say in "labels" where else it belongs (Sent,
  // Drafts…): those folders, one per line.
  private let labels =
    "COALESCE((SELECT GROUP_CONCAT(o.url, CHAR(10)) FROM labels l JOIN mailboxes o ON o.ROWID = l.mailbox_id WHERE l.message_id = m.ROWID), '')"

  // Subject, sender and preview live in tables of their own; leave out whatever this Mail doesn't have.
  private func query(_ messages: Set<String>) -> String {
    let addresses = columns("addresses")
    let subject = messages.contains("subject") && columns("subjects").contains("subject")
    let sender = messages.contains("sender") && addresses.contains("address")
    let summary = messages.contains("summary") && columns("summaries").contains("summary")
    let prefix = messages.contains("subject_prefix") ? "COALESCE(m.subject_prefix, '') || " : ""
    // Arrival times are seconds since 1970 on the Macs seen so far; seconds since 2001 are told
    // apart by not being 31 years in the future once converted (?3 is tomorrow).
    let arrived = "(CASE WHEN m.date_received + 978307200 > ?3 THEN m.date_received ELSE m.date_received + 978307200 END)"
    return """
      SELECT m.ROWID,
        \(subject ? "\(prefix)COALESCE(s.subject, '')" : "''"),
        \(sender ? "COALESCE(a.address, '')" : "''"),
        \(sender && addresses.contains("comment") ? "COALESCE(a.comment, '')" : "''"),
        \(summary ? "COALESCE(p.summary, '')" : "''"),
        COALESCE(b.url, ''),
        \(arrived),
        \(labels)
      FROM messages m
        \(subject ? "LEFT JOIN subjects s ON s.ROWID = m.subject" : "")
        \(sender ? "LEFT JOIN addresses a ON a.ROWID = m.sender" : "")
        \(summary ? "LEFT JOIN summaries p ON p.ROWID = m.summary" : "")
        LEFT JOIN mailboxes b ON b.ROWID = m.mailbox
      WHERE m.ROWID > ?1 AND \(arrived) >= ?2 \(messages.contains("deleted") ? "AND m.deleted = 0" : "")
      ORDER BY m.ROWID ASC LIMIT 200
      """
  }

  // Mail you sent, drafts, the trash and junk never hold a code for you. An email whose folder isn't
  // known (yet) is left alone too.
  private func isIncoming(folder: String, labels: String) -> Bool {
    !folder.isEmpty && !isLeftAlone(folder) && !labels.split(separator: "\n").contains { isLeftAlone(String($0)) }
  }

  private var leftAlone: [String: Bool] = [:] // folders looked at before
  private func isLeftAlone(_ url: String) -> Bool {
    if let known = leftAlone[url] { return known }
    let answer = isJunkTrashSentOrDrafts(folderPath(url))
    leftAlone[url] = answer
    return answer
  }

  // Looks again right before an email's file is opened: it may have been moved to Junk since.
  // Answers nil while Mail is too busy with its index to tell.
  private func isStillIncoming(_ row: Int64) -> Bool? {
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, folderSQL, -1, &stmt, nil) == SQLITE_OK else { return nil }
    defer { sqlite3_finalize(stmt) }
    sqlite3_bind_int64(stmt, 1, row)
    let step = sqlite3_step(stmt)
    guard step == SQLITE_ROW else { return step == SQLITE_DONE ? false : nil }
    let column = { (i: Int32) in sqlite3_column_text(stmt, i).map { String(cString: $0) } ?? "" }
    return isIncoming(folder: column(0), labels: column(1))
  }

  // Passes on emails that arrived since `since`. An email is passed on again once Mail has
  // filled in its preview. Returns false if the query failed.
  func poll() -> Bool {
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return false }
    defer { sqlite3_finalize(stmt) }
    sqlite3_bind_int64(stmt, 1, floorRow)
    sqlite3_bind_double(stmt, 2, since)
    sqlite3_bind_double(stmt, 3, Date().timeIntervalSince1970 + 86_400)
    let column = { (i: Int32) in sqlite3_column_text(stmt, i).map { String(cString: $0) } ?? "" }

    var items: [[String: Any]] = []
    var step = sqlite3_step(stmt)
    while step == SQLITE_ROW {
      let row = sqlite3_column_int64(stmt, 0)
      // The folder comes first: nothing else is taken from an email that's left alone.
      let preview = passedOn[row] != true && isIncoming(folder: column(5), labels: column(7)) ? column(4) : nil
      if let preview, passedOn[row] == nil || !preview.isEmpty {
        passedOn[row] = !preview.isEmpty
        let address = column(2), name = column(3)
        items.append([
          "id": row, "subject": column(1), "preview": String(preview.prefix(4000)),
          "from": name.isEmpty ? address : name, "fromEmail": address,
          "date": sqlite3_column_double(stmt, 6) * 1000,
        ])
      }
      step = sqlite3_step(stmt)
    }
    if step != SQLITE_DONE && step != SQLITE_BUSY { return false }
    if !items.isEmpty { send(["type": "mail", "items": items]) }
    return true
  }

  // One email's text, for the extension. Only emails passed on in this run can be asked for.
  // A message that has only just arrived may still be downloading, so this waits a little for it.
  func read(_ row: Int64, attempt: Int = 0) {
    queue.async {
      let incoming = self.passedOn[row] == nil ? false : self.isStillIncoming(row)
      if incoming == false { return send(["type": "body", "id": row]) }
      if incoming == true, let text = self.text(of: row) { return send(["type": "body", "id": row, "text": text]) }
      self.stores = nil // a new mailbox may have appeared in the meantime
      if attempt >= 20 { return send(["type": "body", "id": row]) }
      self.queue.asyncAfter(deadline: .now() + .milliseconds(300)) { self.read(row, attempt: attempt + 1) }
    }
  }

  // Message 123456 is stored as …/<mailbox>.mbox/<id>/Data/3/2/1/Messages/123456.emlx
  // ("partial" while its attachments aren't downloaded yet); small numbers sit in Data/Messages.
  private func text(of row: Int64) -> String? {
    if stores == nil { stores = findStores() }
    var digits: [String] = []
    var n = row / 1000
    while n > 0 {
      digits.append(String(n % 10))
      n /= 10
    }
    let folders = Set([(["Data"] + digits + ["Messages"]).joined(separator: "/"), "Data/Messages"])
    for store in stores ?? [] {
      for folder in folders {
        for name in ["\(row).emlx", "\(row).partial.emlx"] {
          if let data = FileManager.default.contents(atPath: "\(store)/\(folder)/\(name)"), let text = emlxText(data) {
            return text
          }
        }
      }
    }
    return nil
  }

  // Every folder under the Mail folder that has a "Data" folder in it. Only folder names are
  // looked at here, never the messages inside.
  private func findStores() -> [String] {
    let fm = FileManager.default
    var found: [String] = []
    func walk(_ dir: String, _ depth: Int) {
      guard depth < 8, let names = try? fm.contentsOfDirectory(atPath: dir) else { return }
      if names.contains("Data") { found.append(dir) }
      for name in names where name != "Data" && name != "MailData" && !name.hasPrefix(".") {
        var isDir: ObjCBool = false
        if fm.fileExists(atPath: "\(dir)/\(name)", isDirectory: &isDir), isDir.boolValue { walk("\(dir)/\(name)", depth + 1) }
      }
    }
    walk(base, 0)
    return found
  }
}

// --- Which folders are left alone ---

// The part of a mailbox's address after the account: "imap://<account>/%5BGmail%5D/Papierkorb" -> "[Gmail]/Papierkorb".
func folderPath(_ url: String) -> String {
  let rest = url.range(of: "://").map { url[$0.upperBound...] } ?? url[...]
  let path = rest.firstIndex(of: "/").map { String(rest[rest.index(after: $0)...]) } ?? String(rest)
  return fromIMAPNames(path.removingPercentEncoding ?? path)
}

// Mail servers write "Gelöscht" as "Gel&APY-scht" (modified UTF-7: base64 of UTF-16 between & and -).
func fromIMAPNames(_ name: String) -> String {
  guard name.contains("&"), let regex = try? NSRegularExpression(pattern: "&([A-Za-z0-9+,]+)-") else { return name }
  var out = name
  for match in regex.matches(in: name, range: NSRange(name.startIndex..., in: name)).reversed() {
    guard let whole = Range(match.range, in: out), let coded = Range(match.range(at: 1), in: out) else { continue }
    var base64 = out[coded].replacingOccurrences(of: ",", with: "/")
    base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
    guard let bytes = Data(base64Encoded: base64), bytes.count >= 2, bytes.count % 2 == 0,
          let text = String(data: bytes, encoding: .utf16BigEndian) else { continue }
    out.replaceSubrange(whole, with: text)
  }
  return out
}

// Mail's index doesn't mark which folder is the junk or the trash, so they're told by name: what the
// Mail app, Gmail, Outlook and other providers call them, in the languages macOS comes in.
// Capitals and accents don't count. dev/mail-folders.mjs has the full names, and the tests try them all.
private let plain = { (text: String) in
  text.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil)
}
// Only as a whole word: "Bin" but not "Binance", "Sent" but not "Sentry".
private let wholeWords = [
  "sent", "draft", "drafts", "draf", "bin", "bins", "bulk", "ausgang", "envoi", "envois", "salida", "saída", "sortida",
  "concept", "concepten", "cos", "coș", "koš", "koše", "koši", "košu", "kosz", "kuka", "çöp", "çöpe", "giden", "sarap",
].map { " \(plain($0)) " }
// How a word, or a few words in a row, begins.
private let beginnings = [
  // English, German
  "sentitem", "sentmail", "sentmessage", "sentbox", "draftbox", "draftitem", "draftmessage", "draftmail", "bulkmail",
  "trash", "deleted", "rubbish", "junk", "spam", "outbox", "unwanted",
  "gesendet", "entwurf", "entwürf", "entwuerf", "papierkorb", "gelöscht", "geloescht", "werbung", "unerwünscht", "postausgang",
  // French, Italian
  "envoyé", "brouillon", "corbeille", "supprimé", "indésirable", "pourriel",
  "inviat", "bozz", "cestino", "eliminat", "cancellat", "indesiderat", "spazzatura", "in uscita",
  // Spanish, Portuguese, Catalan
  "enviad", "borrador", "papelera", "basur", "eliminad", "suprimid", "no desead",
  "rascunho", "lixo", "lixeira", "excluíd", "apagad", "indesejad", "enviat", "esborran", "paperer", "suprimit", "brossa",
  // Dutch, Danish, Norwegian, Swedish, Finnish
  "verzonden", "verstuurd", "prullen", "verwijderd", "ongewenst", "uitgaand", "postvak uit",
  "sendt", "udkast", "utkast", "kladd", "papirkurv", "slettet", "slettede", "uønsk", "reklame", "søppel", "udbakke", "utboks",
  "skicka", "papperskorg", "borttag", "raderad", "raderat", "skräp", "utkorg",
  "lähetety", "luonno", "roska", "poistetu", "lähtev",
  // Polish, Czech, Slovak, Hungarian, Romanian
  "wysłan", "robocz", "szkic", "usunięt", "niechcian", "śmieci", "wychodząc",
  "odeslan", "koncept", "odstraněn", "smazan", "vymazan", "nevyžádan", "nevyžiadan", "odchoz", "odoslan", "odchádzaj", "odpad",
  "elküld", "piszkozat", "vázlat", "törölt", "lomtár", "kéretlen", "levélszemét", "kimenő",
  "trimis", "ciorn", "schiț", "șters", "gunoi", "nedorit",
  // Croatian, Slovenian, Turkish
  "poslan", "skic", "smeć", "obrisan", "izbrisan", "neželjen", "odlazn", "osnut", "neželen", "odpošlji",
  "gönderil", "taslak", "silinmiş", "silinen", "istenmeyen", "önemsiz",
  // Indonesian, Malay, Vietnamese
  "terkirim", "sampah", "dihapus", "dihantar", "dipadam", "peti keluar",
  "đã gửi", "nháp", "thư nháp", "thùng rác", "thư rác", "đã xóa", "hộp thư đi",
  // Greek, Russian, Ukrainian, Bulgarian
  "απεσταλμ", "προσχέδι", "πρόχειρ", "κάδο", "ανεπιθύμητ", "διαγραμμ", "εξερχόμεν",
  "отправлен", "черновик", "корзин", "удален", "спам", "нежелательн", "исходящ",
  "надіслан", "відправлен", "чернетк", "смітник", "кошик", "видален", "небажан", "вихідні",
  "изпратен", "чернов", "кошче", "изтрит", "нежелан",
].map { " \(plain($0))" }
// Anywhere in the name, for languages that don't put spaces between words or join small words to them.
private let anywhere = [
  "送信", "下書", "ゴミ箱", "ごみ箱", "削除", "迷惑", "スパム",
  "已发", "已發", "已传送", "已傳送", "寄件", "寄出", "发件", "發件", "草稿", "垃圾", "已删除", "已刪除", "废纸篓", "廢紙簍",
  "보낸", "보낼", "임시", "휴지통", "삭제", "지운", "정크", "스팸",
  "مرسل", "مسود", "مهملات", "محذوف", "مزعج", "مرغوب", "عشوائي", "صادر",
  "נשלח", "טיוט", "אשפה", "בפח", "זבל", "נמחק", "יוצא", "ספאם",
  "प्रेषित", "भेजे", "ड्राफ़्ट", "रद्दी", "ट्रैश", "जंक", "स्पैम", "आउटबॉक्स",
  "ส่งแล้ว", "ร่าง", "ขยะ", "ถูกลบ", "ทิ้ง", "กล่องออก",
].map(plain)

// Folders inside one of these count as well ("Trash/Old").
func isJunkTrashSentOrDrafts(_ path: String) -> Bool {
  let name = plain(path)
  let words = " " + name.split { !$0.isLetter }.joined(separator: " ") + " "
  return wholeWords.contains { words.contains($0) } || beginnings.contains { words.contains($0) } || anywhere.contains { name.contains($0) }
}

// --- Reading one email file ---

// An .emlx file is a line with a byte count, then that many bytes of ordinary email (headers,
// blank line, body), then Mail's own notes about it.
func emlxText(_ file: Data) -> String? {
  guard let lineEnd = file.firstIndex(of: 0x0A),
        let count = Int(String(decoding: file[file.startIndex..<lineEnd], as: UTF8.self).trimmingCharacters(in: .whitespaces))
  else { return nil }
  let start = lineEnd + 1
  guard count > 0, start < file.endIndex else { return nil }
  let parts = emailText(file.subdata(in: start..<min(file.endIndex, start + count)), depth: 0)
  let text = [parts.plain, parts.html].filter { !$0.isEmpty }.joined(separator: "\n")
  return text.isEmpty ? nil : String(text.prefix(20_000))
}

// The text of an email or of one part of it: plain text as it is, HTML with its tags taken out.
func emailText(_ part: Data, depth: Int) -> (plain: String, html: String) {
  let crlf = part.range(of: Data("\r\n\r\n".utf8)), lf = part.range(of: Data("\n\n".utf8))
  let gap = [crlf, lf].compactMap { $0 }.min { $0.lowerBound < $1.lowerBound }
  let head = String(decoding: part[part.startIndex..<(gap?.lowerBound ?? part.endIndex)], as: UTF8.self)
  let body = gap.map { part.subdata(in: $0.upperBound..<part.endIndex) } ?? Data()

  // Headers: "Name: value", where a line starting with a space carries on the one before.
  var headers: [String: String] = [:]
  var last = ""
  for line in head.replacingOccurrences(of: "\r\n", with: "\n").split(separator: "\n") {
    if line.first == " " || line.first == "\t" {
      if !last.isEmpty { headers[last, default: ""] += " " + line.trimmingCharacters(in: .whitespaces) }
    } else if let colon = line.firstIndex(of: ":") {
      last = line[..<colon].lowercased()
      headers[last] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
    }
  }
  let type = headers["content-type"] ?? "text/plain"
  let kind = type.split(separator: ";").first.map { $0.trimmingCharacters(in: .whitespaces).lowercased() } ?? "text/plain"

  if kind.hasPrefix("multipart/") {
    guard depth < 6, let boundary = parameter("boundary", in: type) else { return ("", "") }
    var plain: [String] = [], html: [String] = []
    for piece in pieces(of: body, boundary: boundary) {
      let text = emailText(piece, depth: depth + 1)
      if !text.plain.isEmpty { plain.append(text.plain) }
      if !text.html.isEmpty { html.append(text.html) }
    }
    return (plain.joined(separator: "\n"), html.joined(separator: "\n"))
  }
  guard kind.hasPrefix("text/"), !(headers["content-disposition"] ?? "").lowercased().hasPrefix("attachment") else { return ("", "") }

  var bytes = body
  switch (headers["content-transfer-encoding"] ?? "").lowercased() {
  case "base64": bytes = Data(base64Encoded: body, options: .ignoreUnknownCharacters) ?? Data()
  case "quoted-printable": bytes = quotedPrintable(body)
  default: break
  }
  let text = decode(bytes, charset: parameter("charset", in: type))
  return kind == "text/html" ? ("", plainFromHTML(text)) : (text.trimmingCharacters(in: .whitespacesAndNewlines), "")
}

func parameter(_ name: String, in header: String) -> String? {
  guard let regex = try? NSRegularExpression(pattern: "\(name)\\s*=\\s*(?:\"([^\"]*)\"|([^;\\s]+))", options: .caseInsensitive),
        let match = regex.firstMatch(in: header, range: NSRange(header.startIndex..., in: header)) else { return nil }
  for group in 1...2 {
    if let range = Range(match.range(at: group), in: header) { return String(header[range]) }
  }
  return nil
}

// The parts of a multipart body: what stands between its "--boundary" lines.
func pieces(of body: Data, boundary: String) -> [Data] {
  let mark = Data("--\(boundary)".utf8), dashes = Data("--".utf8)
  var parts: [Data] = []
  var from: Data.Index?
  var search = body.startIndex
  while search < body.endIndex, let hit = body.range(of: mark, in: search..<body.endIndex) {
    if let from { parts.append(body.subdata(in: from..<hit.lowerBound)) }
    from = nil
    if body[hit.upperBound...].starts(with: dashes) { break } // the closing line
    guard let lineEnd = body[hit.upperBound...].firstIndex(of: 0x0A) else { break }
    from = lineEnd + 1
    search = lineEnd + 1
  }
  if let from, from < body.endIndex { parts.append(body.subdata(in: from..<body.endIndex)) }
  return parts
}

func quotedPrintable(_ data: Data) -> Data {
  let bytes = [UInt8](data)
  var out = Data(capacity: bytes.count)
  var i = 0
  let hex = { (b: UInt8) -> UInt8? in
    switch b {
    case 0x30...0x39: return b - 0x30
    case 0x41...0x46: return b - 0x41 + 10
    case 0x61...0x66: return b - 0x61 + 10
    default: return nil
    }
  }
  while i < bytes.count {
    if bytes[i] == 0x3D { // "="
      if i + 1 < bytes.count, bytes[i + 1] == 0x0A { i += 2; continue } // a line that carries on
      if i + 2 < bytes.count, bytes[i + 1] == 0x0D, bytes[i + 2] == 0x0A { i += 3; continue }
      if i + 2 < bytes.count, let high = hex(bytes[i + 1]), let low = hex(bytes[i + 2]) {
        out.append(high << 4 | low)
        i += 3
        continue
      }
    }
    out.append(bytes[i])
    i += 1
  }
  return out
}

func decode(_ data: Data, charset: String?) -> String {
  if let charset {
    let encoding = CFStringConvertIANACharSetNameToEncoding(charset as CFString)
    if encoding != kCFStringEncodingInvalidId,
       let text = String(data: data, encoding: String.Encoding(rawValue: CFStringConvertEncodingToNSStringEncoding(encoding))) {
      return text
    }
  }
  return String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) ?? ""
}

// What you'd read on screen: no styles or scripts, a new line where a block ends, and nothing
// between the letters of a word that is only styled in pieces (some emails wrap each digit).
func plainFromHTML(_ html: String) -> String {
  var text = html
  let replace = { (pattern: String, with: String) in
    text = text.replacingOccurrences(of: pattern, with: with, options: [.regularExpression, .caseInsensitive])
  }
  replace("<(style|script|head|title)\\b[^>]*>[\\s\\S]*?</\\1\\s*>", " ")
  replace("<!--[\\s\\S]*?-->", " ")
  replace("</?(br|p|div|tr|table|h[1-6]|li|ul|ol|section|article|header|footer|blockquote|hr|center)\\b[^>]*>", "\n")
  replace("</?(td|th)\\b[^>]*>", " ")
  replace("<[^>]+>", "")
  for (entity, character) in ["&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&apos;": "'", "&zwnj;": "", "&shy;": ""] {
    text = text.replacingOccurrences(of: entity, with: character, options: .caseInsensitive)
  }
  if let numbered = try? NSRegularExpression(pattern: "&#(x[0-9a-f]+|[0-9]+);", options: .caseInsensitive) {
    for match in numbered.matches(in: text, range: NSRange(text.startIndex..., in: text)).reversed() {
      guard let whole = Range(match.range, in: text), let digits = Range(match.range(at: 1), in: text) else { continue }
      let raw = text[digits].lowercased()
      let value = raw.hasPrefix("x") ? UInt32(raw.dropFirst(), radix: 16) : UInt32(raw)
      text.replaceSubrange(whole, with: value.flatMap(Unicode.Scalar.init).map { String(Character($0)) } ?? "")
    }
  }
  text = text.replacingOccurrences(of: "&amp;", with: "&", options: .caseInsensitive)
  replace("[ \\t\\u00a0]+", " ")
  replace(" ?\\n[ \\n]*", "\n")
  return text.trimmingCharacters(in: .whitespacesAndNewlines)
}

let home = FileManager.default.homeDirectoryForCurrentUser.path
let environment = ProcessInfo.processInfo.environment
let watcher = Watcher(path: environment["PLUCK_CHAT_DB"] ?? "\(home)/Library/Messages/chat.db")
let mail = MailWatcher(root: environment["PLUCK_MAIL_DIR"] ?? "\(home)/Library/Mail")

while let message = receive() {
  switch message["type"] as? String {
  case "watch":
    guard let since = message["since"] as? Double else { break }
    if message["texts"] as? Bool ?? true { watcher.start(sinceMs: since) }
    if message["mail"] as? Bool ?? false { mail.start(sinceMs: message["mailSince"] as? Double ?? since) }
  case "read":
    if let id = (message["id"] as? NSNumber)?.int64Value { mail.read(id) }
  default:
    break
  }
}
exit(0)
