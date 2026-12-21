'use strict'
/* 棋譜のリンクの頁。core.js が戻した局面を、盤・持ち駒・指し手の一覧にして出す。文字は textContent だけで入れる */
;(function () {
  var core = self.KifuCore

  var NOTICES = {
    empty: {
      title: '棋譜が入っていません',
      body: 'この頁は、将棋アプリ「将軍」の「リンクを送る」で作ったリンクから開きます。送ってくれた人のリンクを、もう一度開いてください。',
    },
    broken: {
      title: 'リンクを読めませんでした',
      body: 'リンクが途中で切れたようです。LINE やメールでは、長いリンクが2つに分かれることがあります。送ってくれた人に、リンクをもう一度送ってもらってください。',
    },
    newer: {
      title: 'この頁より新しい形のリンクです',
      body: '新しい版の将軍で作られたリンクです。頁を読み込み直しても開けないときは、少し待ってからもう一度開いてください。',
    },
    unsupported: {
      title: 'このブラウザでは開けません',
      body: '棋譜を戻すのに、新しめのブラウザの機能を使います。Safari・Chrome・Edge・Firefox の新しい版で、リンクを開き直してください。',
    },
  }

  /** スプライトの並び (pieceSprite.json と同じ)。1枚 200×224、溝 4、6列×5行 */
  var CELLS = [
    'FU', 'KY', 'KE', 'GI', 'KI', 'TO',
    'NY', 'NK', 'NG', 'FU-g', 'KY-g', 'KE-g',
    'GI-g', 'KI-g', 'TO-g', 'NY-g', 'NK-g', 'NG-g',
    'HI-g', 'KA-g', 'RY-g', 'UM-g', 'OU-g', 'GY-g',
    'HI', 'KA', 'RY', 'UM', 'OU', 'GY',
  ]
  var PW = 200
  var PH = 224
  var GUTTER = 4
  var COLUMNS = 6
  var ROWS = 5

  var RANK_NAMES = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
  var MARKS = ['▲', '△']
  var SIDE_NAMES = ['先手', '後手']

  var shared
  var all
  var ply = 0
  var isFlipped = false
  var el = {}

  function $(id) {
    return document.getElementById(id)
  }

  function make(tag, className, text) {
    var node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function showNotice(code) {
    var notice = NOTICES[code] || NOTICES.broken
    $('notice-title').textContent = notice.title
    $('notice-body').textContent = notice.body
    $('notice').hidden = false
    $('viewer').hidden = true
    document.title = notice.title + ' | 将軍'
  }

  /** 駒の絵の要素。player: 0 先手・1 後手 (玉は先手が玉将・後手が王将)。isUpsideDown: 向こう側の駒として逆さの絵にする */
  function pieceFace(kind, player, isUpsideDown) {
    var name = kind === 'OU' && player === 0 ? 'GY' : kind
    var index = CELLS.indexOf(isUpsideDown ? name + '-g' : name)
    var column = index % COLUMNS
    var row = Math.floor(index / COLUMNS)
    var x = ((column * (PW + GUTTER * 2) + GUTTER) / (COLUMNS * (PW + GUTTER * 2) - PW)) * 100
    var y = ((row * (PH + GUTTER * 2) + GUTTER) / (ROWS * (PH + GUTTER * 2) - PH)) * 100
    var face = make('span', 'pf')
    face.style.backgroundPosition = x.toFixed(4) + '% ' + y.toFixed(4) + '%'
    face.setAttribute('aria-hidden', 'true')
    return face
  }

  function squareOrder() {
    var order = []
    for (var i = 0; i < 81; i += 1) order.push(isFlipped ? 80 - i : i)
    return order
  }

  function renderBoard() {
    var position = all[ply]
    var bottom = isFlipped ? 1 : 0
    var board = el.board
    board.textContent = ''
    squareOrder().forEach(function (index, i) {
      var square = make('span', 'sq')
      if (i % 9 === 8) square.classList.add('edge-r')
      if (i >= 72) square.classList.add('edge-b')
      var last = position.last
      if (last && last.to === index) square.classList.add('to')
      else if (last && last.from === index) square.classList.add('from')
      var piece = position.board[index]
      if (piece) square.appendChild(pieceFace(piece.kind, piece.player, piece.player !== bottom))
      board.appendChild(square)
    })
    var files = el.files
    files.textContent = ''
    el.ranks.textContent = ''
    for (var c = 0; c < 9; c += 1) {
      files.appendChild(make('span', '', String(isFlipped ? c + 1 : 9 - c)))
      el.ranks.appendChild(make('span', '', RANK_NAMES[isFlipped ? 8 - c : c]))
    }
    board.setAttribute(
      'aria-label',
      (ply === 0 ? '開始局面' : ply + '手目 ' + shared.t[ply - 1] + 'のあとの局面') + '。' +
        MARKS[0] + '持ち駒 ' + core.handText(position.hands[0]) + '。' +
        MARKS[1] + '持ち駒 ' + core.handText(position.hands[1]) + '。'
    )
  }

  function renderBand(container, player) {
    var position = all[ply]
    var isTurn = position.turn === player && !isEnded()
    container.textContent = ''
    var turn = make('span', 'turn' + (isTurn ? ' on' : ''), MARKS[player] + (isTurn ? ' 手番' : ''))
    turn.setAttribute('aria-label', SIDE_NAMES[player] + (isTurn ? 'の手番' : ''))
    container.appendChild(turn)
    var hands = make('div', 'hands')
    hands.setAttribute('role', 'group')
    hands.setAttribute('aria-label', SIDE_NAMES[player] + 'の持ち駒 ' + core.handText(position.hands[player]))
    var hand = position.hands[player]
    var count = 0
    core.HAND_ORDER.forEach(function (kind) {
      if (hand[kind] < 1) return
      count += 1
      var item = make('span', 'hand')
      item.appendChild(pieceFace(kind, player, player !== (isFlipped ? 1 : 0)))
      if (hand[kind] > 1) item.appendChild(make('span', 'n', String(hand[kind])))
      hands.appendChild(item)
    })
    if (count === 0) hands.appendChild(make('span', 'none', '持ち駒なし'))
    container.appendChild(hands)
  }

  /** いまの局面が、指し手の最後の終わり方 (投了など) のあとか */
  function isEnded() {
    return ply > 0 && core.END_MOVES.indexOf(shared.m[ply - 1]) >= 0
  }

  function renderList() {
    Array.prototype.forEach.call(el.list.querySelectorAll('.step'), function (button, i) {
      if (i === ply) button.setAttribute('aria-current', 'step')
      else button.removeAttribute('aria-current')
    })
    var current = el.list.querySelectorAll('.step')[ply]
    if (current) {
      var list = el.list
      var top = current.offsetTop - list.offsetTop
      if (top < list.scrollTop) list.scrollTop = top - 4
      else if (top + current.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top + current.offsetHeight - list.clientHeight + 4
      }
    }
  }

  function render() {
    var bottom = isFlipped ? 1 : 0
    renderBoard()
    renderBand($('band-top'), 1 - bottom)
    renderBand($('band-bottom'), bottom)
    var total = shared.m.length
    el.counter.textContent = ''
    el.counter.appendChild(document.createTextNode(String(ply)))
    el.counter.appendChild(make('small', '', ' / ' + total))
    el.first.disabled = el.prev.disabled = ply === 0
    el.next.disabled = el.last.disabled = ply === total
    renderList()
    $('live').textContent = ply === 0 ? '開始局面' : ply + '手目 ' + shared.t[ply - 1]
  }

  function go(next) {
    var clamped = Math.max(0, Math.min(shared.m.length, next))
    if (clamped === ply) return
    ply = clamped
    render()
  }

  function buildList() {
    el.list.textContent = ''
    var entries = ['開始局面'].concat(shared.t)
    entries.forEach(function (text, i) {
      var item = make('li')
      // 棋譜の並べ方に合わせ、先手の手を左、後手の手を右の列に置く (開始局面は1行まるごと)
      var column = i === 0 ? ' start' : text.charAt(0) === '△' ? ' gote' : ' sente'
      var button = make('button', 'step' + column)
      button.type = 'button'
      if (i > 0) button.appendChild(make('span', 'no', String(i)))
      button.appendChild(make('span', '', text))
      button.addEventListener('click', function () {
        go(i)
      })
      item.appendChild(button)
      el.list.appendChild(item)
    })
  }

  function showInfo() {
    el.players.textContent = ''
    ;[0, 1].forEach(function (side) {
      el.players.appendChild(make('span', '', MARKS[side] + ' ' + shared.p[side]))
    })
    var date = new Date(shared.d)
    var dateText = isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })
    el.meta.textContent = [dateText, shared.h, shared.m.filter(function (m) { return core.END_MOVES.indexOf(m) < 0 }).length + '手']
      .filter(Boolean)
      .join('・')
    el.result.textContent = shared.r === null ? '' : shared.r
    document.title = shared.p[0] + ' 対 ' + shared.p[1] + ' | 将軍'
  }

  function bind() {
    el.first.addEventListener('click', function () { go(0) })
    el.prev.addEventListener('click', function () { go(ply - 1) })
    el.next.addEventListener('click', function () { go(ply + 1) })
    el.last.addEventListener('click', function () { go(shared.m.length) })
    el.flip.addEventListener('click', function () {
      isFlipped = !isFlipped
      el.flip.setAttribute('aria-pressed', String(isFlipped))
      render()
    })
    document.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      var keys = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: shared.m.length }
      if (!(event.key in keys)) return
      event.preventDefault()
      go(keys[event.key])
    })
  }

  async function start() {
    el = {
      board: $('board'), files: $('files'), ranks: $('ranks'), list: $('list'), counter: $('counter'),
      players: $('players'), meta: $('meta'), result: $('result'), flip: $('flip'),
      first: $('first'), prev: $('prev'), next: $('next'), last: $('last'),
    }
    try {
      shared = await core.decodeHash(location.hash)
      all = core.positions(shared)
    } catch (error) {
      showNotice(error instanceof core.LinkError ? error.code : 'broken')
      return
    }
    showInfo()
    buildList()
    bind()
    $('viewer').hidden = false
    render()
  }

  window.addEventListener('hashchange', function () {
    location.reload()
  })
  start()
})()
