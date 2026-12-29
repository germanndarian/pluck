// What junk, trash, sent and drafts folders are called, for the tests of the helper.
// `apple` is what the Mail app itself calls them in every language of macOS 27.3, taken from its
// own translations. `providers` is what Gmail, Outlook, Yahoo, GMX and others call them.
export const apple = [
  // junk
  "Al reklamepost", "All Junk", "All Spam", "All skräppost", "Alle spam", "Alt uønsket", "Correio indesejado", "Correu brossa",
  "Indesejado", "Indesiderati", "Indesiderati (tutti)", "Indésirable", "Indésirables", "Junk", "Kaikki roskapostit", "Kéretlen",
  "Nevyžádané", "Neželeno", "Neželjeno", "Niechciana", "Niechciane", "No deseado", "No deseados", "Odpad", "Reklame", "Roskaposti",
  "Roskapostia", "Roskapostit", "Sarap", "Semua Junk", "Semua Sarap", "Skräp", "Spam", "Spam-Nachrichten (alle)", "Sve neželjeno",
  "Thư rác", "Toate Spam", "Todo lo no deseado", "Tot el correu brossa", "Tous les messages indésirables", "Tüm İstenmeyenler",
  "Tất cả thư rác", "Uønsket", "Vsa neželena pošta", "Všechny nevyžádané", "Všetok odpad", "Wszystkie niechciane", "brossa", "indesejado",
  "indesiderato", "indésirable", "istenmeyen posta", "junk", "kéretlen", "nevyžádané", "neželena pošta", "neželjena pošta", "niechciana",
  "no deseado", "odpad", "reklame", "roskapostia", "sarap", "skräp", "spam", "thư rác", "uønsket", "uønsket e-post", "Összes kéretlen",
  "İstenmeyen", "Όλα τα ανεπιθύμητα", "Ανεπιθύμητα", "ανεπιθύμητα", "Весь спам", "Спам", "Спамі", "спам", "דואר זבל", "זבל", "כל דואר הזבל",
  "البريد المزعج", "كل البريد المزعج", "जंक", "सभी जंक", "ขยะ", "ขยะทั้งหมด", "すべての迷惑メール", "垃圾邮件", "垃圾郵件", "所有垃圾邮件", "所有垃圾郵件", "迷惑",
  "迷惑メール", "모든 정크", "정크",
  // trash
  "All Bins", "All Rubbish", "All Trash", "Alle in prullenmand", "Allt i papperskorgen", "Alt i papirkurv", "Az összes kuka", "Basurero",
  "Bin", "Cestino", "Cestino (tutte)", "Corbeille", "Coș", "Kosz", "Koš", "Kuka", "Kôš", "Lixo", "Papelera", "Paperera", "Papierkorb",
  "Papierkorb (alle)", "Papirkurv", "Papperskorg", "Prullenmand", "Roskakori", "Roskakoriin", "Sampah", "Semua Sampah", "Smeće",
  "Svo smeće", "Thùng rác", "Toate din Coș", "Todas las papeleras", "Todo o lixo", "Todos os Lixos", "Tong Sampah", "Totes les papereres",
  "Toutes les corbeilles", "Trash", "Tüm Çöpe Atılanlar", "Tất cả thư rác", "Vse v košu", "Vše v koši", "Všetky koše", "Wszystkie usunięte",
  "Çöp Sepeti", "Όλα στον Κάδο", "Κάδος", "Все в Корзине", "Корзина", "Корзину", "Смітник", "Смітнику", "Усі видалені", "כל ההודעות בפח",
  "פח אשפה", "سلة المهملات", "كل عناصر سلة المهملات", "रद्दी", "सभी रद्दी", "ถังขยะ", "ทิ้งทั้งหมด", "すべてのゴミ箱", "ゴミ箱", "削除", "垃圾桶", "废纸篓",
  "所有垃圾桶郵件", "所有已删除邮件", "모든 휴지통", "휴지통",
  // sent
  "All Sent", "All sendt e‑post", "Alla skickade", "Alle sendte", "Alle verstuurde", "Az összes elküldött", "Correio enviado", "Dihantar",
  "Elküldött", "Enviadas", "Enviado", "Enviats", "Envoyés", "Gesendet", "Gesendet (alle)", "Gönderilen", "Inviate (tutte)", "Inviati",
  "Lähetetyt", "Odeslané", "Odoslané", "Poslano", "Semua Dihantar", "Semua Terkirim", "Sendt", "Sent", "Skickat", "Sve poslano", "Terkirim",
  "Toate trimise", "Todas as Enviadas", "Todos los enviados", "Tots els enviats", "Tous les envois", "Tous les envoyés", "Trimise",
  "Tüm Gönderilenler", "Tất cả thư đã gửi", "Verstuurd", "Vse poslano", "Vše odeslané", "Všetky odoslané", "Wszystkie wysłane", "Wysłane",
  "Đã gửi", "Όλα τα απεσταλμένα", "Απεσταλμένα", "Все отправленные", "Надіслані", "Отправленные", "Усі надіслані", "כל ההודעות שנשלחו",
  "נשלחו", "الرسائل المرسلة", "كل المرسلة", "प्रेषित", "सभी प्रेषित", "ส่งแล้ว", "ส่งแล้วทั้งหมด", "すべての送信済み", "已傳送", "已发送", "所有已傳送郵件",
  "所有已发邮件", "送信済み", "모든 보낸 메일", "보낸 편지함",
  // draft
  "All Drafts", "Alla utkast", "Alle concepten", "Alle udkast", "Alle utkast", "Az összes vázlat", "Borrador", "Borradores", "Bozza",
  "Bozze", "Bozze (tutte)", "Brouillon", "Brouillons", "Ciorne", "Ciornă", "Concept", "Concepten", "Draf", "Draft", "Drafts", "Entwurf",
  "Entwürfe", "Entwürfe (alle)", "Esborrany", "Esborranys", "Koncept", "Koncepty", "Luonnokset", "Luonnos", "Nháp", "Osnutek", "Osnutki",
  "Rascunho", "Rascunhos", "Robocza", "Robocze", "Semua Draf", "Skica", "Skice", "Sve skice", "Taslak", "Taslaklar", "Toate ciornele",
  "Todos los borradores", "Todos os Rascunhos", "Tots els esborranys", "Tous les brouillons", "Tüm Taslaklar", "Tất cả thư nháp", "Udkast",
  "Utkast", "Vsi osnutki", "Vázlat", "Vázlatok", "Všechny koncepty", "Všetky koncepty", "Wszystkie robocze", "Όλα τα προσχέδια",
  "Προσχέδια", "Προσχέδιο", "Все черновики", "Усі чернетки", "Чернетка", "Чернетки", "Черновик", "Черновики", "טיוטה", "טיוטות",
  "כל הטיוטות", "المسودات", "كل المسودات", "مسودة", "ड्राफ़्ट", "सभी ड्राफ़्ट", "ฉบับร่าง", "ฉบับร่างทั้งหมด", "すべての下書き", "下書き", "所有草稿",
  "草稿", "모든 임시 저장", "임시 저장",
  // outbox
  "Ausgang", "Boîte d’envoi", "Caixa de Saída", "De trimis", "Giden Kutusu", "Hộp thư đi", "In uscita", "Kimenő", "Lähtevät",
  "Mapa »Odpošlji«", "Odchozí", "Odchádzajúce", "Odlazno", "Outbox", "Peti Keluar", "Salida", "Saída", "Sortida", "Udbakke", "Uitgaand",
  "Utboks", "Utkorg", "Wychodzące", "Εξερχόμενα", "Вихідні", "Исходящие", "תיבת דואר יוצא", "صندوق الصادر", "आउटबॉक्स", "กล่องออก", "发件箱",
  "寄件匣", "寄件箱", "送信", "보낼 편지함",
];

export const providers = [
  // Gmail
  '[Gmail]/Spam', '[Gmail]/Trash', '[Gmail]/Bin', '[Gmail]/Sent Mail', '[Gmail]/Drafts', '[Google Mail]/Papierkorb', '[Gmail]/Gesendet',
  '[Gmail]/Entwürfe', '[Gmail]/Corbeille', '[Gmail]/Messages envoyés', '[Gmail]/Brouillons', '[Gmail]/Cestino', '[Gmail]/Posta inviata',
  '[Gmail]/Bozze', '[Gmail]/Papelera', '[Gmail]/Enviados', '[Gmail]/Borradores', '[Gmail]/Lixeira', '[Gmail]/E-mails enviados', '[Gmail]/Rascunhos',
  '[Gmail]/Prullenbak', '[Gmail]/Verzonden berichten', '[Gmail]/Concepten', '[Gmail]/Kosz', '[Gmail]/Wysłane', '[Gmail]/Wersje robocze',
  // Outlook, Exchange
  'Sent Items', 'Deleted Items', 'Junk Email', 'Junk E-mail', 'Outbox', 'Gesendete Elemente', 'Gelöschte Elemente', 'Junk-E-Mail', 'Postausgang',
  'Éléments envoyés', 'Éléments supprimés', 'Courrier indésirable', "Boîte d'envoi", 'Posta inviata', 'Posta eliminata', 'Posta indesiderata',
  'Posta in uscita', 'Elementos enviados', 'Elementos eliminados', 'Correo no deseado', 'Bandeja de salida', 'Itens Enviados', 'Itens Excluídos',
  'Lixo Eletrônico', 'Itens Eliminados', 'Correio Eletrónico de Lixo', 'Caixa de Saída', 'Verzonden items', 'Verwijderde items', 'Ongewenste e-mail',
  'Postvak UIT', 'Skickat', 'Borttagna objekt', 'Skräppost', 'Sendt post', 'Slettet post', 'Uønsket e-mail', 'Elementy wysłane', 'Elementy usunięte',
  'Wiadomości-śmieci', 'Odeslaná pošta', 'Odstraněná pošta', 'Nevyžádaná pošta', 'Gönderilmiş Öğeler', 'Silinmiş Öğeler', 'Önemsiz E-posta',
  'Отправленные', 'Удаленные', 'Удалённые', 'Нежелательная почта', '送信済みアイテム', '削除済みアイテム', '迷惑メール', '已发送邮件', '已删除邮件', '垃圾邮件',
  // Yahoo, GMX, WEB.DE, T-Online, Orange, iCloud and mail servers
  'Bulk Mail', 'Bulk', 'Spamverdacht', 'Unerwünscht', 'Sent Messages', 'Deleted Messages', 'Rubbish', 'Pourriel', 'Trash/2026', 'INBOX.Trash', 'INBOX/Junk',
  'SentItems', 'SentMail', 'SentMessages', 'Sentbox', 'Draftbox', 'BulkMail', 'Entwuerfe', 'Geloeschte Elemente', 'Elementi eliminati', 'Mensajes enviados', 'Messages supprimés',
];

// Folders a code can well be in. Several look a lot like one of the names above.
export const incoming = [
  'INBOX', 'Inbox', 'Posteingang', 'Boîte de réception', 'Posta in arrivo', 'Bandeja de entrada', 'Caixa de entrada', 'Postvak IN', 'Inkorg', 'Indbakke',
  'Skrzynka odbiorcza', 'Входящие', '受信トレイ', '收件箱', '받은 편지함', 'صندوق الوارد', '[Gmail]/All Mail', '[Gmail]/Alle Nachrichten', '[Gmail]/Important',
  'Archive', 'Archiv', 'Newsletters', 'Presents', 'Sentry', 'Binance', 'DraftKings', 'Envoy', 'Codes', 'Copies', 'Cosmos', 'Consent', 'R&D', 'Work/Clients',
];
