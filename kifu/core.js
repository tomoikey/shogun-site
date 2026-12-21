'use strict'
/*
 * 棋譜のリンクを読んで、1手ごとの局面にする。画面 (view.js) にも node にも同じものを使う。
 * リンクの形は crates/usecase/README.md の「棋譜のリンク」。外の通信も解析の仕組みも使わない
 */
;(function (root) {
  /** この頁が読める、リンクの形の版 */
  var VERSION = 1

  /** 持ち駒の表示順 */
  var HAND_ORDER = ['HI', 'KA', 'KI', 'GI', 'KE', 'KY', 'FU']
  var HAND_NAMES = { HI: '飛', KA: '角', KI: '金', GI: '銀', KE: '桂', KY: '香', FU: '歩' }

  var LETTER_KIND = { P: 'FU', L: 'KY', N: 'KE', S: 'GI', G: 'KI', B: 'KA', R: 'HI', K: 'OU' }
  var PROMOTED = { FU: 'TO', KY: 'NY', KE: 'NK', GI: 'NG', KA: 'UM', HI: 'RY' }
  var UNPROMOTED = { TO: 'FU', NY: 'KY', NK: 'KE', NG: 'GI', UM: 'KA', RY: 'HI' }
  var END_MOVES = ['resign', 'timeout', 'declare']

  /** 読めない理由。code: empty (リンクに棋譜がない)・newer (新しい版)・broken (壊れている)・unsupported (この閲覧ソフトでは戻せない) */
  function LinkError(code) {
    this.code = code
  }

  function base64urlToBytes(text) {
    if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new LinkError('broken')
    var binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
    var bytes = new Uint8Array(binary.length)
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'function') throw new LinkError('unsupported')
    var stream
    try {
      stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    } catch (error) {
      throw new LinkError('unsupported')
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(await new Response(stream).arrayBuffer())
    } catch (error) {
      throw new LinkError('broken')
    }
  }

  /** `#` 以降の文字列 (先頭の # はあってもなくてもよい) を、棋譜の中身にする */
  async function decodeHash(hash) {
    var body = (hash || '').replace(/^#/, '')
    if (body === '') throw new LinkError('empty')
    var dot = body.indexOf('.')
    var version = dot < 0 ? NaN : Number(body.slice(0, dot))
    if (!Number.isInteger(version) || version < 1) throw new LinkError('broken')
    if (version > VERSION) throw new LinkError('newer')
    var json = await inflateRaw(base64urlToBytes(body.slice(dot + 1)))
    var shared
    try {
      shared = JSON.parse(json)
    } catch (error) {
      throw new LinkError('broken')
    }
    validate(shared)
    return shared
  }

  function isStrings(value) {
    return Array.isArray(value) && value.every(function (item) { return typeof item === 'string' })
  }

  function validate(shared) {
    var ok =
      shared !== null &&
      typeof shared === 'object' &&
      isStrings(shared.p) && shared.p.length === 2 &&
      Number.isFinite(shared.d) &&
      typeof shared.h === 'string' &&
      typeof shared.s === 'string' &&
      isStrings(shared.m) &&
      isStrings(shared.t) && shared.t.length === shared.m.length &&
      (shared.r === null || typeof shared.r === 'string')
    if (!ok) throw new LinkError('broken')
  }

  function emptyHand() {
    return { FU: 0, KY: 0, KE: 0, GI: 0, KI: 0, KA: 0, HI: 0 }
  }

  /** SFEN を局面にする。board は 81 マス (左上が 9 筋 1 段。右へ筋が減り、下へ段が増える)。駒は { kind, player (0 先手・1 後手) } */
  function parseSfen(sfen) {
    var fields = sfen.trim().split(/\s+/)
    var rows = (fields[0] || '').split('/')
    if (rows.length !== 9) throw new LinkError('broken')
    var board = []
    rows.forEach(function (row) {
      var count = 0
      var promoted = false
      row.split('').forEach(function (char) {
        if (/[1-9]/.test(char)) {
          for (var i = 0; i < Number(char); i += 1) board.push(null)
          count += Number(char)
        } else if (char === '+') {
          promoted = true
        } else {
          var kind = LETTER_KIND[char.toUpperCase()]
          if (!kind) throw new LinkError('broken')
          if (promoted) kind = PROMOTED[kind]
          if (!kind) throw new LinkError('broken')
          board.push({ kind: kind, player: char === char.toUpperCase() ? 0 : 1 })
          promoted = false
          count += 1
        }
      })
      if (count !== 9) throw new LinkError('broken')
    })
    var hands = [emptyHand(), emptyHand()]
    var handText = fields[2] || '-'
    if (handText !== '-') {
      var pattern = /(\d*)([PLNSGBR])/gi
      var match
      while ((match = pattern.exec(handText)) !== null) {
        var kind = LETTER_KIND[match[2].toUpperCase()]
        hands[match[2] === match[2].toUpperCase() ? 0 : 1][kind] += match[1] === '' ? 1 : Number(match[1])
      }
    }
    return { board: board, hands: hands, turn: fields[1] === 'w' ? 1 : 0 }
  }

  /** USI のマス (7f) を、盤の添字にする */
  function squareIndex(file, rank) {
    return (rank - 1) * 9 + (9 - file)
  }

  function parseSquare(file, rank) {
    var f = Number(file)
    var r = rank.charCodeAt(0) - 96
    if (!(f >= 1 && f <= 9 && r >= 1 && r <= 9)) throw new LinkError('broken')
    return squareIndex(f, r)
  }

  /** 局面に操作を1つ指した次の局面 (元は変えない)。終わり方の操作 (投了など) は盤を動かさない */
  function step(position, operation) {
    if (END_MOVES.indexOf(operation) >= 0) {
      return { board: position.board, hands: position.hands, turn: position.turn, last: position.last }
    }
    var board = position.board.slice()
    var hands = position.hands.map(function (hand) { return Object.assign({}, hand) })
    var mover = position.turn
    var drop = /^([PLNSGBR])\*([1-9])([a-i])$/.exec(operation)
    var move = /^([1-9])([a-i])([1-9])([a-i])(\+?)$/.exec(operation)
    var from = null
    var to
    if (drop) {
      var kind = LETTER_KIND[drop[1]]
      to = parseSquare(drop[2], drop[3])
      if (hands[mover][kind] < 1 || board[to]) throw new LinkError('broken')
      hands[mover][kind] -= 1
      board[to] = { kind: kind, player: mover }
    } else if (move) {
      from = parseSquare(move[1], move[2])
      to = parseSquare(move[3], move[4])
      var piece = board[from]
      if (!piece || piece.player !== mover) throw new LinkError('broken')
      var captured = board[to]
      if (captured) {
        if (captured.player === mover) throw new LinkError('broken')
        var base = UNPROMOTED[captured.kind] || captured.kind
        if (base === 'OU') throw new LinkError('broken')
        hands[mover][base] += 1
      }
      var kindAfter = move[5] === '+' ? PROMOTED[piece.kind] : piece.kind
      if (!kindAfter) throw new LinkError('broken')
      board[from] = null
      board[to] = { kind: kindAfter, player: mover }
    } else {
      throw new LinkError('broken')
    }
    return { board: board, hands: hands, turn: 1 - mover, last: { from: from, to: to } }
  }

  /** 全部の局面。[0] が初期局面で、[i] が i 個の操作のあと */
  function positions(shared) {
    var first = parseSfen(shared.s)
    first.last = null
    var all = [first]
    shared.m.forEach(function (operation) {
      all.push(step(all[all.length - 1], operation))
    })
    return all
  }

  /** 持ち駒の読み上げの文 */
  function handText(hand) {
    var parts = HAND_ORDER.filter(function (kind) { return hand[kind] > 0 }).map(function (kind) {
      return HAND_NAMES[kind] + (hand[kind] > 1 ? String(hand[kind]) : '')
    })
    return parts.length === 0 ? 'なし' : parts.join(' ')
  }

  var api = {
    VERSION: VERSION,
    HAND_ORDER: HAND_ORDER,
    END_MOVES: END_MOVES,
    LinkError: LinkError,
    decodeHash: decodeHash,
    parseSfen: parseSfen,
    positions: positions,
    handText: handText,
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.KifuCore = api
})(typeof self !== 'undefined' ? self : this)
