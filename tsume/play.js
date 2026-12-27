'use strict'
/* 詰将棋の頁の盤。決まりは rules.js、局面の読み方は kifu/core.js。文字は textContent だけで入れる */
;(function () {
  var core = self.KifuCore
  var rules = self.TsumeRules
  var STORE_KEY = 'shogun-tsume-solved'
  var REPLY_DELAY = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450

  var problems = JSON.parse(document.getElementById('problems').textContent)
  var el = {}
  ;['board', 'hand', 'numbers', 'title', 'message', 'note', 'actions', 'promotion', 'promote', 'stay', 'reset', 'hint', 'answer', 'next', 'cta-done']
    .forEach(function (id) { el[id] = document.getElementById(id) })

  var state = null
  /** 前の問題の、遅れて出る相手の手を止めるための番号 */
  var turnId = 0

  function make(tag, className, text) {
    var node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function pieceFace(kind, player) {
    var face = make('span', 'pf p-' + kind + (player === 1 ? '-g' : ''))
    face.setAttribute('aria-hidden', 'true')
    return face
  }

  function loadSolved() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY))
      return Array.isArray(saved) ? saved : []
    } catch (error) {
      return []
    }
  }

  function markSolved(id) {
    var solved = loadSolved()
    if (solved.indexOf(id) >= 0) return
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(solved.concat(id)))
    } catch (error) {
      // 保存できない設定のブラウザでは、印が残らないだけで遊べる
    }
  }

  /** 問題を開いた時の案内 */
  function guide(count) {
    if (count === 1) return '1手で詰ませてください。動かす駒を選びます。'
    if (count === 3) return '3手で詰ませてください。あなた、相手、あなたの順に指します。'
    return count + '手で詰ませてください。あなたと相手が、交互に指します。'
  }

  /** 番号の一覧。1問だけの頁 (x/) にはない */
  function numberButtons() {
    return el.numbers ? el.numbers.querySelectorAll('button') : []
  }

  function open(index, isUserAction) {
    var problem = problems[index]
    turnId += 1
    state = {
      index: index, problem: problem, ply: 0, phase: 'play', selected: null, focus: null,
      position: rules.fillDefenderHand(core.parseSfen(problem.sfen)),
    }
    state.position.last = null
    say(guide(problem.moves.length))
    render()
    if (isUserAction) history.replaceState(null, '', '#q' + (index + 1))
  }

  function say(text, note, tone) {
    el.message.textContent = text
    el.message.className = 'message' + (tone ? ' ' + tone : '')
    el.note.textContent = note || ''
    el.note.hidden = !note
  }

  function movesOfSelected() {
    if (!state.selected || state.phase !== 'play') return []
    return rules.pseudoMoves(state.position).filter(function (move) {
      if (state.selected.from === null) return move.from === null && move.kind === state.selected.kind
      return move.from === state.selected.from
    })
  }

  function squareLabel(index, piece, isTarget) {
    var text = rules.squareName(index)
    if (piece) text += ' ' + (piece.player === 0 ? 'あなたの' : '相手の') + rules.LONG_NAMES[piece.kind]
    return text + (isTarget ? '、ここへ動かせます' : '')
  }

  function render() {
    var position = state.position
    var targets = movesOfSelected().map(function (move) { return move.to })
    var focused = state.focus === null ? rules.kingOf(position.board) : state.focus
    Array.prototype.forEach.call(el.board.children, function (square, index) {
      var piece = position.board[index]
      var last = position.last
      var isTarget = targets.indexOf(index) >= 0
      var isSelected = Boolean(state.selected) && state.selected.from === index
      square.className = 'sq' + (index % 9 === 8 ? ' edge-r' : '') + (index >= 72 ? ' edge-b' : '') +
        (last && last.to === index ? ' to' : last && last.from === index ? ' from' : '') +
        (isTarget ? ' target' + (state.selected.from === null ? ' drop' : '') : '') + (isSelected ? ' selected' : '') +
        (state.hinted === index ? ' hinted' : '')
      square.textContent = ''
      if (piece) square.appendChild(pieceFace(piece.kind, piece.player))
      square.setAttribute('aria-label', squareLabel(index, piece, isTarget))
      square.tabIndex = index === focused ? 0 : -1
    })
    renderHand()
    var solved = loadSolved()
    Array.prototype.forEach.call(numberButtons(), function (button, index) {
      var isSolved = solved.indexOf(problems[index].id) >= 0
      if (index === state.index) button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
      button.classList.toggle('solved', isSolved)
      button.setAttribute('aria-label', '第' + (index + 1) + '問' + (isSolved ? '、解いた' : ''))
    })
    el.title.textContent = (state.problem.title || '第' + (state.index + 1) + '問') + '　' + state.problem.moves.length + '手詰'
    var isPromoting = state.phase === 'promotion'
    var isOver = state.phase === 'solved' || state.phase === 'shown'
    el.promotion.hidden = !isPromoting
    el.actions.hidden = isPromoting
    el.hint.hidden = el.answer.hidden = state.phase !== 'play'
    el.reset.hidden = state.phase === 'play' && state.ply === 0
    el.reset.classList.toggle('main', state.phase === 'missed')
    el.next.hidden = !isOver
    var isLast = state.index === problems.length - 1
    // x/ の頁では、次の問題は別の頁へのリンクで、行き先は x/x.js が入れる
    if (!el.next.href) el.next.textContent = isLast ? '第1問へ戻る' : '次の問題'
    el['cta-done'].hidden = !(isOver && isLast)
    el.board.classList.toggle('waiting', state.phase !== 'play')
  }

  function renderHand() {
    var hand = state.position.hands[0]
    var hadFocus = el.hand.contains(document.activeElement)
    el.hand.textContent = ''
    var kinds = core.HAND_ORDER.filter(function (kind) { return hand[kind] > 0 })
    kinds.forEach(function (kind) {
      var button = make('button', 'hand')
      button.type = 'button'
      var isSelected = Boolean(state.selected) && state.selected.from === null && state.selected.kind === kind
      button.setAttribute('aria-pressed', String(isSelected))
      button.setAttribute('aria-label', '持ち駒の' + rules.LONG_NAMES[kind] + (hand[kind] > 1 ? ' ' + hand[kind] + '枚' : ''))
      if (state.hinted === kind) button.classList.add('hinted')
      button.appendChild(pieceFace(kind, 0))
      if (hand[kind] > 1) button.appendChild(make('span', 'n', String(hand[kind])))
      button.addEventListener('click', function () { selectHand(kind) })
      el.hand.appendChild(button)
      if (hadFocus && isSelected) button.focus()
    })
    if (kinds.length === 0) el.hand.appendChild(make('span', 'none', 'なし'))
  }

  function selectHand(kind) {
    if (state.phase !== 'play') return
    var isSame = state.selected && state.selected.from === null && state.selected.kind === kind
    state.selected = isSame ? null : { from: null, kind: kind }
    if (!isSame) say('打つ所を選びます。')
    render()
  }

  function pressSquare(index) {
    if (state.phase !== 'play') return
    state.focus = index
    var candidates = movesOfSelected().filter(function (move) { return move.to === index })
    if (candidates.length > 0) {
      if (candidates.length === 2) askPromotion(candidates)
      else play(candidates[0])
      return
    }
    var piece = state.position.board[index]
    var isSame = state.selected && state.selected.from === index
    if (piece && piece.player === 0 && !isSame) {
      state.selected = { from: index, kind: piece.kind }
      say('行き先を選びます。')
    } else {
      if (state.selected && !isSame) say('その駒は、そこへ動けません。印のついたマスを選びます。')
      if (!state.selected && piece && piece.player === 1) say('それは相手の駒です。手前向きの、自分の駒を選びます。')
      if (isSame) state.selected = null
    }
    render()
  }

  function askPromotion(candidates) {
    state.phase = 'promotion'
    state.candidates = candidates
    var kind = candidates[0].kind
    ;[[el.promote, rules.PROMOTED[kind], '成る'], [el.stay, kind, '成らない']].forEach(function (item) {
      item[0].textContent = ''
      item[0].appendChild(pieceFace(item[1], 0))
      item[0].appendChild(make('span', '', item[2]))
    })
    say('成りますか。')
    render()
    el.promote.focus({ preventScroll: true })
  }

  function choosePromotion(isPromoting) {
    var move = state.candidates.filter(function (item) { return item.promote === isPromoting })[0]
    state.phase = 'play'
    play(move)
  }

  function advance(move) {
    var name = rules.moveName(state.position, move, state.position.last ? state.position.last.to : null)
    state.position = rules.apply(state.position, move)
    state.ply += 1
    state.selected = null
    state.hinted = null
    state.focus = move.to
    return name
  }

  /** 相手の手は、自分の手が見えてから出す */
  function later(action) {
    var id = turnId
    setTimeout(function () { if (id === turnId) action() }, REPLY_DELAY)
  }

  /**
   * 外れの王手への受けを、頁に書いた表 (problem.replies) から引く。長い問題は、その場で探すと待たせる。
   * '' は、問題の手数では詰まないが、もっと長い手数でも詰まないとは言えない手。表のない頁では undefined
   */
  function listedReply(move) {
    var table = state.problem.replies
    if (!table) return undefined
    var row = table[state.ply / 2]
    return row[Object.keys(row).filter(function (usi) { return rules.sameMove(rules.parseMove(state.position, usi), move) })[0]]
  }

  function play(move) {
    var verdict = rules.judge(state.position, move)
    if (verdict !== 'ok') {
      state.selected = null
      say(verdict === 'pawn-mate'
        ? '持ち駒の歩を打って詰ませるのは反則です（打ち歩詰め）。'
        : 'その手は王手になりません。詰将棋では、毎回王手をかけます。')
      render()
      return
    }
    var moves = state.problem.moves
    var isBookMove = rules.sameMove(rules.parseMove(state.position, moves[state.ply]), move)
    var listed = isBookMove ? moves[state.ply + 1] : listedReply(move)
    var name = advance(move)
    if (rules.isMate(state.position)) {
      finish(name)
      return
    }
    if (listed === '') {
      state.phase = 'missed'
      say(name + 'では、' + moves.length + '手で詰みません。', '', 'missed')
      render()
      return
    }
    state.phase = 'waiting'
    say(name)
    render()
    var left = moves.length - state.ply
    later(function () {
      var reply = listed ? rules.parseMove(state.position, listed) : rules.refute(state.position, left - 1)
      var word = rules.escapeWord(state.position, reply, move.to)
      var replyName = advance(reply)
      if (isBookMove) {
        state.phase = 'play'
        say('いい手です。相手は' + replyName + '。' + (left === 2 ? '次の手で詰みます。' : 'あと' + (left - 1) + '手で詰みます。'))
      } else {
        state.phase = 'missed'
        say(name + 'は、' + replyName + word + '詰みません。', '', 'missed')
      }
      render()
    })
  }

  function finish(name) {
    state.phase = 'solved'
    markSolved(state.problem.id)
    say('正解です。' + name + 'まで。', state.problem.why, 'solved')
    render()
  }

  function showAnswer() {
    open(state.index)
    state.phase = 'waiting'
    function step() {
      var name = advance(rules.parseMove(state.position, state.problem.moves[state.ply]))
      if (state.ply < state.problem.moves.length) {
        say(name)
        render()
        later(step)
        return
      }
      state.phase = 'shown'
      say('答えは ' + state.problem.answer + ' です。', state.problem.why)
      render()
    }
    step()
  }

  function showHint() {
    var move = rules.parseMove(state.position, state.problem.moves[state.ply])
    state.selected = null
    state.hinted = move.from === null ? move.kind : move.from
    say(move.from === null ? '持ち駒の' + rules.LONG_NAMES[move.kind] + 'を使います。' : rules.squareName(move.from) + 'の' + rules.LONG_NAMES[move.kind] + 'を動かします。')
    render()
  }

  /** マウスでは、駒をつかんで運べる */
  function bindDrag() {
    var drag = null
    el.board.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'mouse' || event.button !== 0 || state.phase !== 'play') return
      var square = event.target.closest('.sq')
      var index = square ? Array.prototype.indexOf.call(el.board.children, square) : -1
      var piece = index >= 0 ? state.position.board[index] : null
      if (!piece || piece.player !== 0) return
      drag = { index: index, x: event.clientX, y: event.clientY, ghost: null }
    })
    window.addEventListener('pointermove', function (event) {
      if (!drag) return
      if (!drag.ghost) {
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return
        state.selected = { from: drag.index, kind: state.position.board[drag.index].kind }
        say('行き先を選びます。')
        render()
        var source = el.board.children[drag.index].firstChild
        drag.ghost = source.cloneNode(true)
        drag.ghost.classList.add('ghost')
        drag.ghost.style.height = source.offsetHeight + 'px'
        document.body.appendChild(drag.ghost)
        el.board.children[drag.index].classList.add('lifted')
      }
      drag.ghost.style.left = event.clientX + 'px'
      drag.ghost.style.top = event.clientY + 'px'
    })
    window.addEventListener('pointerup', function (event) {
      if (!drag) return
      var ended = drag
      drag = null
      if (!ended.ghost) return
      ended.ghost.remove()
      var under = document.elementFromPoint(event.clientX, event.clientY)
      var square = under ? under.closest('#board .sq') : null
      var index = square ? Array.prototype.indexOf.call(el.board.children, square) : -1
      // つかんだ直後の click が、同じマスをもう一度押した扱いにならないようにする
      window.addEventListener('click', stop, { capture: true, once: true })
      setTimeout(function () { window.removeEventListener('click', stop, { capture: true }) }, 0)
      if (index >= 0 && index !== ended.index) pressSquare(index)
      else render()
    })
    function stop(event) { event.stopPropagation() }
  }

  function bind() {
    el.board.addEventListener('click', function (event) {
      var square = event.target.closest('.sq')
      if (square) pressSquare(Array.prototype.indexOf.call(el.board.children, square))
    })
    el.board.addEventListener('keydown', function (event) {
      var offsets = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }
      if (!(event.key in offsets)) return
      event.preventDefault()
      var from = Array.prototype.indexOf.call(el.board.children, document.activeElement)
      var to = from + offsets[event.key]
      var isWrapping = Math.abs(offsets[event.key]) === 1 && Math.floor(to / 9) !== Math.floor(from / 9)
      if (from < 0 || to < 0 || to > 80 || isWrapping) return
      el.board.children[from].tabIndex = -1
      el.board.children[to].tabIndex = 0
      state.focus = to
      el.board.children[to].focus()
    })
    Array.prototype.forEach.call(numberButtons(), function (button, index) {
      button.addEventListener('click', function () { open(index, true) })
    })
    el.reset.addEventListener('click', function () { open(state.index) })
    el.hint.addEventListener('click', showHint)
    el.answer.addEventListener('click', showAnswer)
    if (!el.next.href) el.next.addEventListener('click', function () { open((state.index + 1) % problems.length, true) })
    el.promote.addEventListener('click', function () { choosePromotion(true) })
    el.stay.addEventListener('click', function () { choosePromotion(false) })
    window.addEventListener('hashchange', openFromHash)
    bindDrag()
  }

  function openFromHash() {
    var match = /^#q(\d+)$/.exec(location.hash)
    var index = match ? Number(match[1]) - 1 : 0
    open(index >= 0 && index < problems.length ? index : 0)
  }

  bind()
  openFromHash()
})()
