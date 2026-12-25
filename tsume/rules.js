'use strict'
/*
 * 詰将棋の決まり。動かせる所、王手、受け、詰みを調べる。画面 (play.js) にも node の検査にも同じものを使う。
 * 局面の形は kifu/core.js の parseSfen と同じ (board 81マス、hands [攻め方, 玉方])。攻め方は 0、玉方は 1。攻め方の玉は盤にない
 */
;(function (root) {
  var GOLD = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]]
  var DIAGONAL = [[-1, -1], [-1, 1], [1, -1], [1, 1]]
  var STRAIGHT = [[-1, 0], [1, 0], [0, -1], [0, 1]]
  /** 1マスだけ動く向き [段, 列]。攻め方から見た向きで、玉方は符号を逆にする */
  var STEPS = {
    FU: [[-1, 0]], KY: [], KE: [[-2, -1], [-2, 1]], GI: DIAGONAL.concat([[-1, 0]]), KI: GOLD,
    TO: GOLD, NY: GOLD, NK: GOLD, NG: GOLD, KA: [], HI: [], UM: STRAIGHT, RY: DIAGONAL, OU: DIAGONAL.concat(STRAIGHT),
  }
  /** どこまでも動く向き */
  var SLIDES = { KY: [[-1, 0]], KA: DIAGONAL, UM: DIAGONAL, HI: STRAIGHT, RY: STRAIGHT }
  var PROMOTED = { FU: 'TO', KY: 'NY', KE: 'NK', GI: 'NG', KA: 'UM', HI: 'RY' }
  var UNPROMOTED = { TO: 'FU', NY: 'KY', NK: 'KE', NG: 'GI', UM: 'KA', RY: 'HI' }
  var HAND_KINDS = ['HI', 'KA', 'KI', 'GI', 'KE', 'KY', 'FU']
  var TOTAL = { HI: 2, KA: 2, KI: 4, GI: 4, KE: 4, KY: 4, FU: 18 }

  /** 玉方の持ち駒を「盤と攻め方の持ち駒にない残り全部」にする (詰将棋の決まり) */
  function fillDefenderHand(position) {
    var rest = Object.assign({}, TOTAL)
    position.board.forEach(function (piece) {
      if (!piece || piece.kind === 'OU') return
      rest[UNPROMOTED[piece.kind] || piece.kind] -= 1
    })
    HAND_KINDS.forEach(function (kind) { rest[kind] -= position.hands[0][kind] })
    return { board: position.board, hands: [position.hands[0], rest], turn: position.turn }
  }

  /** sq の駒 (side の kind とみなす) が利いているマス */
  function reach(board, sq, side, kind) {
    var sign = side === 0 ? 1 : -1
    var row = Math.floor(sq / 9)
    var col = sq % 9
    var out = []
    STEPS[kind].forEach(function (d) {
      var r = row + d[0] * sign
      var c = col + d[1] * sign
      if (r >= 0 && r < 9 && c >= 0 && c < 9) out.push(r * 9 + c)
    })
    ;(SLIDES[kind] || []).forEach(function (d) {
      var r = row + d[0] * sign
      var c = col + d[1] * sign
      while (r >= 0 && r < 9 && c >= 0 && c < 9) {
        out.push(r * 9 + c)
        if (board[r * 9 + c]) break
        r += d[0] * sign
        c += d[1] * sign
      }
    })
    return out
  }

  /** from にいる side の kind が target に利いているか */
  function hits(board, from, side, kind, target) {
    var sign = side === 0 ? 1 : -1
    var rows = (Math.floor(target / 9) - Math.floor(from / 9)) * sign
    var cols = ((target % 9) - (from % 9)) * sign
    var steps = STEPS[kind]
    for (var i = 0; i < steps.length; i += 1) if (steps[i][0] === rows && steps[i][1] === cols) return true
    var slides = SLIDES[kind]
    if (!slides) return false
    var length = Math.max(Math.abs(rows), Math.abs(cols))
    if (length === 0 || (rows !== 0 && cols !== 0 && Math.abs(rows) !== Math.abs(cols))) return false
    var stepRow = rows / length
    var stepCol = cols / length
    for (var j = 0; j < slides.length; j += 1) {
      if (slides[j][0] !== stepRow || slides[j][1] !== stepCol) continue
      for (var k = 1; k < length; k += 1) if (board[from + (stepRow * 9 + stepCol) * sign * k]) return false
      return true
    }
    return false
  }

  /** target に利いている side の駒のマス */
  function attackersOf(board, target, side) {
    var out = []
    for (var i = 0; i < 81; i += 1) {
      var piece = board[i]
      if (piece && piece.player === side && hits(board, i, side, piece.kind, target)) out.push(i)
    }
    return out
  }

  function kingOf(board) {
    for (var i = 0; i < 81; i += 1) if (board[i] && board[i].kind === 'OU' && board[i].player === 1) return i
    return -1
  }

  function isInCheck(position) {
    return attackersOf(position.board, kingOf(position.board), 0).length > 0
  }

  /** 行き所のない駒になるか */
  function isStuck(kind, sq, side) {
    var rank = side === 0 ? Math.floor(sq / 9) : 8 - Math.floor(sq / 9)
    if (kind === 'FU' || kind === 'KY') return rank === 0
    return kind === 'KE' && rank <= 1
  }

  /** 手は { from (打つ手は null), to, kind (動かす前の種類), promote } */
  function apply(position, move) {
    var side = position.turn
    var board = position.board.slice()
    var hands = position.hands.map(function (hand) { return Object.assign({}, hand) })
    if (move.from === null) hands[side][move.kind] -= 1
    else {
      var captured = board[move.to]
      if (captured) hands[side][UNPROMOTED[captured.kind] || captured.kind] += 1
      board[move.from] = null
    }
    board[move.to] = { kind: move.promote ? PROMOTED[move.kind] : move.kind, player: side }
    return { board: board, hands: hands, turn: 1 - side, last: { from: move.from, to: move.to } }
  }

  /** 自玉の王手や打ち歩詰めを見ない、動きの決まりだけの手。dropSquares を渡すと、打つ手はそのマスだけにする */
  function pseudoMoves(position, dropSquares) {
    var side = position.turn
    var board = position.board
    var out = []
    board.forEach(function (piece, from) {
      if (!piece || piece.player !== side) return
      reach(board, from, side, piece.kind).forEach(function (to) {
        if (board[to] && board[to].player === side) return
        var inZone = [from, to].some(function (sq) {
          var row = Math.floor(sq / 9)
          return side === 0 ? row <= 2 : row >= 6
        })
        if (inZone && PROMOTED[piece.kind]) out.push({ from: from, to: to, kind: piece.kind, promote: true })
        if (!isStuck(piece.kind, to, side)) out.push({ from: from, to: to, kind: piece.kind, promote: false })
      })
    })
    HAND_KINDS.forEach(function (kind) {
      if (position.hands[side][kind] < 1) return
      for (var to = 0; to < 81; to += 1) {
        if (board[to] || (dropSquares && dropSquares.indexOf(to) < 0) || isStuck(kind, to, side)) continue
        if (kind === 'FU' && hasPawn(board, to % 9, side)) continue
        out.push({ from: null, to: to, kind: kind, promote: false })
      }
    })
    return out
  }

  function hasPawn(board, col, side) {
    for (var row = 0; row < 9; row += 1) {
      var piece = board[row * 9 + col]
      if (piece && piece.kind === 'FU' && piece.player === side) return true
    }
    return false
  }

  /** 玉方の、王手を逃れる手の全部 (合駒を含む) */
  function defenses(position) {
    var king = kingOf(position.board)
    var checkers = attackersOf(position.board, king, 0)
    // 王手の間に打つ手だけが合駒になる。桂の王手や、隣からの王手、両王手には打てない
    var between = checkers.length === 1 ? squaresBetween(checkers[0], king) : []
    return pseudoMoves(position, between).filter(function (move) {
      var isKing = move.from === king
      if (!isKing && checkers.length > 1) return false
      if (!isKing && move.to !== checkers[0] && between.indexOf(move.to) < 0) return false
      return !isInCheck(apply(position, move))
    })
  }

  function squaresBetween(a, b) {
    var rows = Math.floor(b / 9) - Math.floor(a / 9)
    var cols = (b % 9) - (a % 9)
    var length = Math.max(Math.abs(rows), Math.abs(cols))
    var out = []
    if (rows !== 0 && cols !== 0 && Math.abs(rows) !== Math.abs(cols)) return out
    for (var i = 1; i < length; i += 1) out.push(a + ((rows * 9 + cols) / length) * i)
    return out
  }

  function isMate(position) {
    return isInCheck(position) && defenses(position).length === 0
  }

  /** 攻め方の手の種類。ok・no-check (王手でない)・pawn-mate (打ち歩詰め) */
  function judge(position, move) {
    var next = apply(position, move)
    if (!isInCheck(next)) return 'no-check'
    if (move.from === null && move.kind === 'FU' && defenses(next).length === 0) return 'pawn-mate'
    return 'ok'
  }

  function checks(position) {
    return pseudoMoves(position).filter(function (move) {
      return !(position.board[move.to] && position.board[move.to].kind === 'OU') && judge(position, move) === 'ok'
    })
  }

  /** 攻め方の番の局面が、count 手以内で詰むか */
  function matesWithin(position, count) {
    return checks(position).some(function (move) {
      var next = apply(position, move)
      var replies = defenses(next)
      if (replies.length === 0) return true
      if (count <= 1) return false
      return replies.every(function (reply) { return matesWithin(apply(next, reply), count - 2) })
    })
  }

  /** 詰まない王手への受け。count 手以内に詰まされない手から、玉の動き・駒を取る手・合駒の順で選ぶ */
  function refute(position, count) {
    var replies = defenses(position)
    var best = null
    var bestScore = Infinity
    replies.forEach(function (reply) {
      var score = position.board[reply.to] ? 0 : reply.kind === 'OU' ? 1 : reply.from === null ? 3 : 2
      if (score >= bestScore) return
      if (count > 0 && matesWithin(apply(position, reply), count)) return
      best = reply
      bestScore = score
    })
    return best
  }

  /** 受けの手のあとに続ける言葉。position は受ける前、checked は王手をかけた駒のマス */
  function escapeWord(position, reply, checked) {
    var captured = position.board[reply.to]
    if (captured && reply.to === checked) return 'と取られて'
    if (captured) return 'と、' + LONG_NAMES[captured.kind] + 'を取りながら逃げられて'
    return reply.kind === 'OU' ? 'と逃げられて' : 'と受けられて'
  }

  function parseMove(position, usi) {
    var letters = { P: 'FU', L: 'KY', N: 'KE', S: 'GI', G: 'KI', B: 'KA', R: 'HI' }
    function square(text) { return (text.charCodeAt(1) - 97) * 9 + 9 - Number(text.charAt(0)) }
    if (usi.charAt(1) === '*') return { from: null, to: square(usi.slice(2)), kind: letters[usi.charAt(0)], promote: false }
    var from = square(usi.slice(0, 2))
    return { from: from, to: square(usi.slice(2, 4)), kind: position.board[from].kind, promote: usi.charAt(4) === '+' }
  }

  var FILES = ['９', '８', '７', '６', '５', '４', '３', '２', '１']
  var RANKS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
  var NAMES = {
    FU: '歩', KY: '香', KE: '桂', GI: '銀', KI: '金', KA: '角', HI: '飛', OU: '玉',
    TO: 'と', NY: '成香', NK: '成桂', NG: '成銀', UM: '馬', RY: '龍',
  }
  /** 文の中で使う呼び名 */
  var LONG_NAMES = Object.assign({}, NAMES, { KY: '香車', KE: '桂馬', HI: '飛車', TO: 'と金' })
  function squareName(sq) {
    return FILES[sq % 9] + RANKS[Math.floor(sq / 9)]
  }

  /** 手の読み。previousTo は1つ前の手の行き先 (同じなら「同」) */
  function moveName(position, move, previousTo) {
    var side = position.turn
    var text = side === 0 ? '▲' : '△'
    text += move.to === previousTo ? '同' : squareName(move.to)
    text += NAMES[move.kind]
    var rivals = pseudoMoves(position).filter(function (other) {
      return other.from !== null && other.from !== move.from && other.to === move.to && other.kind === move.kind
    })
    if (move.from === null) return text + (rivals.length > 0 ? '打' : '')
    var canPromote = pseudoMoves(position).some(function (other) {
      return other.from === move.from && other.to === move.to && other.promote
    })
    if (canPromote) text += move.promote ? '成' : '不成'
    return text + (rivals.length > 0 ? '（' + squareName(move.from) + 'から）' : '')
  }

  function sameMove(a, b) {
    return a.from === b.from && a.to === b.to && a.kind === b.kind && a.promote === b.promote
  }

  var api = {
    HAND_KINDS: HAND_KINDS, NAMES: NAMES, LONG_NAMES: LONG_NAMES, PROMOTED: PROMOTED,
    fillDefenderHand: fillDefenderHand, reach: reach, attackersOf: attackersOf, kingOf: kingOf, isInCheck: isInCheck,
    apply: apply, pseudoMoves: pseudoMoves, defenses: defenses, isMate: isMate, judge: judge, checks: checks,
    matesWithin: matesWithin, refute: refute, escapeWord: escapeWord, parseMove: parseMove, squareName: squareName, moveName: moveName, sameMove: sameMove,
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.TsumeRules = api
})(typeof self !== 'undefined' ? self : this)
