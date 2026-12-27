'use strict'
/*
 * X に毎日出している詰将棋の頁。投稿の時刻より前は問題を出さず、出したあとは問題を渡して play.js の盤を動かす。
 * 問題は、頁の元を開いただけでは答えが読めない形 (base64) で入れてある。時刻の一覧は times.js
 */
;(function () {
  var SOLVED_KEY = 'shogun-tsume-solved'
  /** 投稿の直後に来た人が、端末の時計のずれで待たされないようにする */
  var MARGIN = 5 * 60 * 1000

  var data = document.getElementById('problems')
  var next = document.getElementById('next')
  var no = Number(data.dataset.no)
  var times = self.XTsumeTimes
  var opened = Object.keys(times).map(Number).filter(function (other) {
    return Date.parse(times[other]) - MARGIN <= Date.now()
  })

  function link(target, text) {
    next.href = target + '.html'
    next.textContent = text
  }

  function loadSolved() {
    try {
      var saved = JSON.parse(localStorage.getItem(SOLVED_KEY))
      return Array.isArray(saved) ? saved : []
    } catch (error) {
      return []
    }
  }

  function lock() {
    var parts = /^\d+-(\d+)-(\d+)T0?(\d+):(\d+)/.exec(times[no])
    document.getElementById('message').textContent =
      'この問題は、' + Number(parts[1]) + '月' + Number(parts[2]) + '日 ' + parts[3] + ':' + parts[4] + 'に出ます。'
    ;['stage', 'hint', 'answer'].forEach(function (id) { document.getElementById(id).hidden = true })
    if (opened.length > 0) link(Math.max.apply(null, opened), 'いま解ける問題へ')
    next.hidden = false
    // 開いたまま待っている人には、時刻になったら問題を出す
    var wait = Date.parse(times[no]) - MARGIN - Date.now()
    if (wait < 24 * 60 * 60 * 1000) setTimeout(function () { location.reload() }, wait + 1000)
  }

  /** 次の問題は、まだ解いていない中で、番号がすぐ次の物。無ければ、すぐ前の物 */
  function linkNext() {
    var solved = loadSolved()
    var rest = opened.filter(function (other) { return other !== no && solved.indexOf('x-' + other) < 0 })
    var later = rest.filter(function (other) { return other > no })
    if (rest.length > 0) link(later.length > 0 ? Math.min.apply(null, later) : Math.max.apply(null, rest), '次の問題')
  }

  if (opened.indexOf(no) < 0) {
    lock()
    return
  }
  linkNext()
  var bytes = Uint8Array.from(atob(data.textContent.trim()), function (letter) { return letter.charCodeAt(0) })
  data.textContent = new TextDecoder().decode(bytes)
  var script = document.createElement('script')
  // 前の play.js が端末に残っていると動かないので、名前を変えて読む
  script.src = '../play.js?v=2'
  document.body.appendChild(script)
})()
