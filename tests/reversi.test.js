// Run with: npm test, or node tests/reversi.test.js   (FUZZ=n for more random games)
"use strict";
const R = require("../reversi.js");
const { seeded } = require("playset/utils").random;

const { check, eq, done } = require("./check.js").suite();

/** A board from eight rows like "..bw....". */
const B = (...rows) => rows.join("");
const S = (...rows) => R.stateFor(B(...rows));
const E = "........";
const sq = (name) => "abcdefgh".indexOf(name[0]) + (Number(name[1]) - 1) * 8;

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const rules = {
  getMoves: ({ state, player }) => R.getMoves(state, player),
  getNextState: ({ state, player, move }) => R.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => R.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => R.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
};
function search(state, player, movesAhead, extra = {}) {
  // Exactly movesAhead moves ahead, with no time limit, unless extra gives the effort a time.
  return new MinnieMax({ ...rules, maxMovesAhead: movesAhead, efforts: { medium: Infinity }, ...extra }).getScoredMoves(state, player);
}

/* ---------- the rules again, written the slow, plain way, to check the real ones against ---------- */
const STEPS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
function naiveFlips(b, i, s) {
  if (b[i] !== ".") return [];
  const them = s === "b" ? "w" : "b";
  const out = [];
  for (const [dr, dc] of STEPS) {
    const run = [];
    let r = Math.floor(i / 8) + dr, c = (i % 8) + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === them) { run.push(r * 8 + c); r += dr; c += dc; }
    if (run.length && r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === s) out.push(...run);
  }
  return out.sort((a, b) => a - b);
}
const naiveMoves = (b, s) => [...Array(64).keys()].filter((i) => naiveFlips(b, i, s).length);

/** Plain minimax with no pruning or memory, scoring as MinnieMax does. */
function plain(state, toMove, asker, depth) {
  const score = () => R.getStateScore(state, asker, depth) - R.getStateScore(state, R.other(asker), depth);
  if (depth === 0 || R.isOver(state)) return score();
  const values = R.getMoves(state, toMove).map((m) => { const n = R.getNextState(state, toMove, m); return plain(n.state, n.player, asker, depth - 1); });
  return toMove === asker ? Math.max(...values) : Math.min(...values);
}
/** The disc margin for `player` (theirs minus the other's) with perfect play to the end. */
function perfect(state, player) {
  if (R.isOver(state)) return R.count(state.b, R.symbolOf(player)) - R.count(state.b, R.symbolOf(R.other(player)));
  let best = -Infinity;
  for (const m of R.getMoves(state, player)) {
    const n = R.getNextState(state, player, m);
    best = Math.max(best, -perfect(n.state, n.player));
  }
  return best;
}

/** Random positions from random games, still going, after about `plies` moves. */
function randomPositions(count, seed, minPlies, maxPlies) {
  const rand = seeded(seed);
  const out = [];
  while (out.length < count) {
    let state = R.initialState(), player = 1;
    const plies = minPlies + Math.floor(rand() * (maxPlies - minPlies + 1));
    for (let k = 0; k < plies && !R.isOver(state); k++) {
      const moves = R.getMoves(state, player);
      ({ state, player } = R.getNextState(state, player, moves[Math.floor(rand() * moves.length)]));
    }
    if (!R.isOver(state)) out.push({ state, player });
  }
  return out;
}

(async () => {
  /* ---------- the start ---------- */
  const start = R.initialState();
  eq("two discs each, crossed in the middle", [R.count(start.b, "b"), R.count(start.b, "w"), start.b[sq("d4")], start.b[sq("e4")]], [2, 2, "w", "b"]);
  eq("black's four opening moves", R.getMoves(start, 1).map(R.squareName).sort(), ["c4", "d3", "e6", "f5"]);
  eq("white's four, if it were white's turn", R.getMoves(start, 2).map(R.squareName).sort(), ["c5", "d6", "e3", "f4"]);
  eq("squares are named as games are written down", [R.squareName(0), R.squareName(63), R.squareName(19)], ["a1", "h8", "d3"]);

  /* ---------- moves and flips ---------- */
  const d3 = R.getNextState(start, 1, sq("d3"));
  eq("d3 flips d4", [d3.state.b[sq("d3")], d3.state.b[sq("d4")], R.count(d3.state.b, "b"), R.count(d3.state.b, "w"), d3.player], ["b", "b", 4, 1, 2]);
  check("a square that flips nothing isn't a move", !R.isLegal(start, 1, sq("a1")) && !R.isLegal(start, 1, sq("e3")));
  check("nor a taken one", !R.isLegal(start, 1, sq("d4")));
  eq("and illegal moves change nothing", R.getNextState(start, 1, sq("a1")).state, start);
  // White all round d4, with black beyond each line: a disc at d4 flips every way at once.
  const star = S("b..b..b.", ".w.w.w..", "..www...", "bww.wwwb", "..www...", ".w.w.w..", "b..b..b.", E);
  const all = R.flips(star.b, sq("d4"), "b");
  check("one disc can flip lines in all eight directions", ["c3", "d3", "e3", "c4", "e4", "c5", "d5", "e5"].every((n) => all.includes(sq(n))), all.map(R.squareName));
  eq("every disc on those lines, and no other", all.slice().sort((a, b) => a - b), naiveFlips(star.b, sq("d4"), "b"));
  eq("but only lines that end in the mover's own disc", R.flips(S("bww.ww..", E, E, E, E, E, E, E).b, sq("d1"), "b").sort(), [1, 2]);
  eq("the edge doesn't close a line", R.flips(S(".wwwwwww", E, E, E, E, E, E, E).b, 0, "b"), []);
  eq("best squares first: corners before the rest", R.getMoves(S("bw......", "w.......", ".......b", E, E, E, E, E), 2)[0], -1);

  /* ---------- the real rules against the plain ones, all through random games ---------- */
  const rand = seeded(11);
  let mismatches = 0, checked = 0;
  for (let g = 0; g < 40; g++) {
    let state = start, player = 1;
    while (!R.isOver(state)) {
      const s = R.symbolOf(player);
      const mine = R.squaresFor(state.b, s).slice().sort((a, b) => a - b);
      if (mine.join() !== naiveMoves(state.b, s).join()) mismatches++;
      for (const i of mine) if (R.flips(state.b, i, s).slice().sort((a, b) => a - b).join() !== naiveFlips(state.b, i, s).join()) mismatches++;
      checked++;
      const moves = R.getMoves(state, player);
      ({ state, player } = R.getNextState(state, player, moves[Math.floor(rand() * moves.length)]));
    }
    const black = R.count(state.b, "b"), white = R.count(state.b, "w");
    if (state.w !== (black > white ? "b" : white > black ? "w" : "draw")) mismatches++;
  }
  eq(`every move and flip of 40 random games (${checked} positions) matches the plain rules, and each winner the count`, mismatches, 0);

  /* ---------- passing, and the end ---------- */
  // Every line from a white disc runs through black to the edge: white can't move, but black can take h7.
  const stuck = S("wbbbbbbb", ".......b", ".......b", ".......b", ".......b", ".......b", ".......w", E);
  eq("black's one move", R.getMoves(stuck, 1), [sq("h8")]);
  eq("a player with no move passes", R.getMoves(stuck, 2), [R.PASS]);
  check("and only then", !R.isLegal(start, 1, R.PASS) && R.isLegal(stuck, 2, R.PASS));
  const passed = R.getNextState(stuck, 2, R.PASS);
  eq("passing changes nothing but whose turn it is", [passed.state.b, passed.player], [stuck.b, 1]);
  eq("the game isn't over while either can move", stuck.w, "");
  const full = "b".repeat(40) + "w".repeat(24);
  eq("a full board: most discs wins", R.stateFor(full).w, "b");
  eq("neither can move on a board that isn't full: still most discs", S("bbbb....", E, E, E, E, E, E, "......ww").w, "b");
  eq("a tie is a draw", R.stateFor("b".repeat(32) + "w".repeat(32)).w, "draw");
  eq("no moves once the game is over", R.getMoves(R.stateFor(full), 1), []);
  // Black's last move wipes out white.
  eq("taking every disc ends it at once", R.getNextState(S("bw......", E, E, E, E, E, E, E), 1, 2).state.w, "b");

  /* ---------- boards set by hand, and saves ---------- */
  eq("garbage becomes a new board", R.normalize({ b: "nope" }), start);
  eq("null", R.normalize(null), start);
  eq("the result is worked out again", R.normalize({ b: full, w: "" }).w, "b");
  check("isBoard", R.isBoard(start.b) && !R.isBoard("x".repeat(64)) && !R.isBoard(start.b.slice(1)));

  /* ---------- the scorer ---------- */
  check("a corner is worth more than the middle", R.position(S("b.......", E, E, E, E, E, E, E).b, "b") > R.position(S(E, E, E, "...b....", E, E, E, E).b, "b"));
  check("the square beside an empty corner costs", R.position(S(E, ".b......", E, E, E, E, E, E).b, "b") < 0);
  eq("but not once the corner is taken", R.position(S("w.......", ".b......", E, E, E, E, E, E).b, "b"), 0);
  eq("moves count", R.getStateScore(start, 1, 3), R.position(start.b, "b") + 3 * 4);
  eq("a win scores WIN plus the moves left", R.getStateScore(R.stateFor(full), 1, 3), R.WIN + 3);

  /* ---------- MinnieMax against a plain search ---------- */
  let wrong = 0, firstWrong = null;
  const sample = randomPositions(20, 21, 4, 50);
  for (const { state, player } of sample) {
    const scored = await search(state, player, 3);
    const ok = scored.length === R.getMoves(state, player).length && scored.every(({ move, score }) => {
      const n = R.getNextState(state, player, move);
      return score === plain(n.state, n.player, player, 2);
    });
    if (!ok) { wrong++; firstWrong = firstWrong || { b: state.b, player }; }
  }
  eq("every move of " + sample.length + " random positions scored as a plain search does, 3 moves ahead", wrong, 0);
  if (firstWrong) console.log(firstWrong);

  /* ---------- endgames, against perfect play ---------- */
  const endgames = randomPositions(30, 31, 52, 56);
  let misjudged = 0, firstMisjudged = null;
  for (const { state, player } of endgames) {
    const truth = Math.sign(perfect(state, player));
    const best = (await search(state, player, 16))[0];
    const said = { win: 1, lose: -1, even: 0 }[R.outcome(best.score)];
    const n = R.getNextState(state, player, best.move);
    const after = -Math.sign(perfect(n.state, n.player));
    if (said !== truth || after !== truth) { misjudged++; firstMisjudged = firstMisjudged || { b: state.b, player, truth, said, after }; }
  }
  eq(`${endgames.length} endgames: the right result, and a move that keeps it, as perfect play shows`, misjudged, 0);
  if (firstMisjudged) console.log(firstMisjudged);

  /* ---------- tactics ---------- */
  const corner = S(E, ".w......", "..w.....", "...b....", E, E, E, E);
  eq("takes a corner when one is there", (await search(corner, 1, 4))[0].move, 0);

  /* ---------- the app's settings ---------- */
  let slowest = 0;
  for (const { state, player } of [{ state: start, player: 1 }, ...randomPositions(5, 55, 14, 40)]) {
    const started = Date.now();
    const scored = await search(state, player, 6, { efforts: { medium: 3000 } });
    if (scored[0].depth === 6) slowest = Math.max(slowest, Date.now() - started);
    else slowest = Infinity;
  }
  check("6 moves ahead, from the start and mid-game, well within the time limit", slowest < 2000, slowest);

  /* ---------- games ---------- */
  const games = Number(process.env.FUZZ) || 10;
  let lost = 0;
  for (let n = 0; n < games; n++) {
    const solverPlays = (n % 2) + 1;
    let state = start, player = 1;
    while (!R.isOver(state)) {
      const moves = R.getMoves(state, player);
      const m = player === solverPlays ? (await search(state, player, 3))[0].move : moves[Math.floor(rand() * moves.length)];
      ({ state, player } = R.getNextState(state, player, m));
    }
    if (state.w !== R.symbolOf(solverPlays)) lost++;
  }
  eq("3 moves ahead, MinnieMax beats random play every time (" + games + " games)", lost, 0);

  {
    /* ---------- the last move, marked on the board ---------- */
    const G = require("../reversi.js");
    let wrong = 0, found = 0, all = 0;
    for (let g = 0; g < 30; g++) {
      const history = [{ state: G.initialState(), player: 1 }];
      for (let k = 0; k < 60; k++) {
        const { state, player } = history[history.length - 1], moves = G.isOver(state) ? [] : G.getMoves(state, player);
        if (!moves.length) break;
        const m = moves[Math.floor(Math.random() * moves.length)], next = G.getNextState(state, player, m);
        history.push(next);
        const last = G.lastMove(history);
        all++;
        if (last === null || !(last === m)) wrong++;
        else found++;
      }
    }
    eq("the last move is found in random games", wrong, 0);
    check("every time", found === all, { found, all });
    const start = { state: G.initialState(), player: 1 };
    eq("no last move in a new game", G.lastMove([start]), null);
    eq("or when nothing changed", G.lastMove([start, start]), null);
  }

  done();
})();
