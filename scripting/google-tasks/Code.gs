// Google の「タスク」を、専用のカレンダー「タスク」に写す（Google Apps Script）。
// iPhone の「カレンダー」にはタスクが届かないので、終日の予定にして届ける。
// はじめに 1 回だけ setup を実行する。あとは 15 分おきに sync がひとりでに動く。
// 使うサービス: Tasks API と Google Calendar API（左の「サービス ＋」から追加する）

const MARK = '☐ '       // ランチャーが、ふつうの予定と見分ける印
const AHEAD = 60        // 何日先まで写すか
const EVERY = 15        // 何分おきに写すか

function setup() {
  // 途中で失敗しても自動の写しが止まらないよう、新しいトリガーを作ってから古いものを消す
  const old = ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'sync')
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(EVERY).create()
  old.forEach((t) => ScriptApp.deleteTrigger(t))
  sync()
  console.log('できました。Google カレンダーに「タスク」が増えています')
}

function sync() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1000)) return // 前の回がまだ動いている
  try {
    const zone = Calendar.Settings.get('timezone').value
    const today = Utilities.formatDate(new Date(), zone, 'yyyy-MM-dd')
    const id = calendarId(zone)
    const want = openTasks(today)
    // このスクリプトが作ったものだけを見る。手で足した予定には触らない
    for (const e of madeEvents(id)) {
      const key = e.extendedProperties.private.task
      const w = want.get(key)
      if (!w) {
        Calendar.Events.remove(id, e.id)
        continue
      }
      // 消して作り直すと、途中で失敗したときになくなるので、書き換える
      if (w.title !== e.summary || w.day !== e.start.date) {
        Calendar.Events.patch({ summary: w.title, start: { date: w.day }, end: { date: plusDays(w.day, 1) } }, id, e.id)
      }
      want.delete(key)
    }
    for (const [key, w] of want) {
      Calendar.Events.insert({
        summary: w.title,
        start: { date: w.day },
        end: { date: plusDays(w.day, 1) },
        transparency: 'transparent', // 「予定あり」にしない
        reminders: { useDefault: false },
        extendedProperties: { private: { by: 'side-launcher', task: key } },
      }, id)
    }
  } finally {
    lock.releaseLock()
  }
}

// 終わっていない、日付のあるタスク。過ぎたものは今日に出す
function openTasks(today) {
  const last = plusDays(today, AHEAD), found = new Map()
  for (const list of pages((pageToken) => Tasks.Tasklists.list({ maxResults: 100, pageToken }))) {
    for (const t of pages((pageToken) => Tasks.Tasks.list(list.id, { maxResults: 100, showCompleted: false, showAssigned: true, pageToken }))) {
      const day = (t.due || '').slice(0, 10) // 時刻は Google が渡さない
      if (!day || day > last || t.status === 'completed' || t.deleted) continue
      const late = day < today
      const from = late ? `（${Number(day.slice(5, 7))}/${Number(day.slice(8))}から）` : ''
      found.set(t.id, { day: late ? today : day, title: MARK + ((t.title || '').trim() || '（名前なし）') + from })
    }
  }
  return found
}

function madeEvents(id) {
  return pages((pageToken) => Calendar.Events.list(id, {
    privateExtendedProperty: 'by=side-launcher', maxResults: 250, showDeleted: false, pageToken,
  })).filter((e) => e.status !== 'cancelled')
}

// 写す先のカレンダー。なければ作る
function calendarId(zone) {
  const store = PropertiesService.getScriptProperties()
  const id = store.getProperty('calendar')
  if (id && pages((pageToken) => Calendar.CalendarList.list({ maxResults: 250, showHidden: true, pageToken })).some((c) => c.id === id)) return id
  const made = Calendar.Calendars.insert({ summary: 'タスク', timeZone: zone })
  store.setProperty('calendar', made.id)
  return made.id
}

function pages(load) {
  const all = []
  let token
  do {
    const r = load(token)
    all.push(...(r.items || []))
    token = r.nextPageToken
  } while (token)
  return all
}

function plusDays(day, n) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
