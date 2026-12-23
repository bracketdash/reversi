/* Reversi rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * An 8 × 8 board, black first. A move puts a disc down so that it closes off one or more
 * straight lines of the other player's discs, which all flip to the mover's color. A
 * player with no such move passes; once neither can move, most discs wins.
 *
 * A state is { b, w }:
 *   b  64 characters, row by row: "." empty, "b" black or "w" white
 *   w  "b" or "w" for the winner, "draw", or "" while the game goes on
 * Player 1 plays black and moves first; player 2 plays white.
 * A move is a square, or PASS (-1) for a player who has no move while the other has.
 *
 * A win scores WIN plus the moves left to look ahead, so a sooner win scores higher. Short
 * of that, a position scores by where the player's discs are (corners are worth most; the
 * squares next to an empty corner give it away) and by how many moves they have.
 */
(function (root) {
  "use strict";

  const Grid = typeof Playset !== "undefined" ? Playset.grid : require("playset/utils").grid;

  const N = 8;
  const SIZE = N * N;
  const PASS = -1;
  const WIN = 10000;
  const SYMBOLS = { 1: "b", 2: "w" };
  const NAMES = { b: "Black", w: "White" };
  const RAYS = Grid.rays(N);
  const START = (() => {
    const b = Array(SIZE).fill(".");
    b[27] = b[36] = "w";
    b[28] = b[35] = "b";
    return b.join("");
  })();

  /** What a disc on each square is worth: corners most, the squares that give a corner away least. */
  // prettier-ignore
  const WEIGHTS = [
    100, -20, 10,  5,  5, 10, -20, 100,
    -20, -50, -2, -2, -2, -2, -50, -20,
     10,  -2,  1,  1,  1,  1,  -2,  10,
      5,  -2,  1,  0,  0,  1,  -2,   5,
      5,  -2,  1,  0,  0,  1,  -2,   5,
     10,  -2,  1,  1,  1,  1,  -2,  10,
    -20, -50, -2, -2, -2, -2, -50, -20,
    100, -20, 10,  5,  5, 10, -20, 100,
  ];
  /** Each corner and the three squares beside it, which only cost something while the corner is empty. */
  const CORNERS = [[0, 1, 8, 9], [7, 6, 15, 14], [56, 57, 48, 49], [63, 62, 55, 54]];
  /** A move is worth this many points per move it leaves the player. */
  const MOBILITY = 3;
  /** Squares to try first: best weight first, so the search cuts sooner. */
  const ORDER = Array.from({ length: SIZE }, (_, i) => i).sort((a, b) => WEIGHTS[b] - WEIGHTS[a] || a - b);

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);
  const otherSymbol = (s) => (s === "b" ? "w" : "b");

  function initialState() {
    return { b: START, w: "" };
  }

  const isOver = (state) => !!state.w;

  /** The discs a disc of `s` at square i would flip (empty if it can't go there). */
  function flips(b, i, s) {
    if (b[i] !== ".") return [];
    const them = otherSymbol(s);
    const out = [];
    for (const ray of RAYS[i]) {
      let k = 0;
      while (k < ray.length && b[ray[k]] === them) k++;
      if (k > 0 && k < ray.length && b[ray[k]] === s) for (let j = 0; j < k; j++) out.push(ray[j]);
    }
    return out;
  }

  /** Does a disc of `s` at square i flip anything? Quicker than flips when that's all that's asked. */
  function canPlay(b, i, s) {
    if (b[i] !== ".") return false;
    const them = otherSymbol(s);
    for (const ray of RAYS[i]) {
      let k = 0;
      while (k < ray.length && b[ray[k]] === them) k++;
      if (k > 0 && k < ray.length && b[ray[k]] === s) return true;
    }
    return false;
  }

  /** The squares `s` can play, best weight first. */
  function squaresFor(b, s) {
    return ORDER.filter((i) => canPlay(b, i, s));
  }

  const hasMove = (b, s) => ORDER.some((i) => canPlay(b, i, s));

  function count(b, s) {
    let n = 0;
    for (const c of b) if (c === s) n++;
    return n;
  }

  /** How a board stands: "" while either player can move, else the winner or "draw". */
  function resultOf(b) {
    if (hasMove(b, "b") || hasMove(b, "w")) return "";
    const black = count(b, "b");
    const white = count(b, "w");
    return black > white ? "b" : white > black ? "w" : "draw";
  }

  function getMoves(state, player) {
    if (isOver(state)) return [];
    const squares = squaresFor(state.b, symbolOf(player));
    return squares.length ? squares : [PASS];
  }

  function isLegal(state, player, move) {
    if (isOver(state)) return false;
    const s = symbolOf(player);
    if (move === PASS) return !hasMove(state.b, s);
    return Number.isInteger(move) && move >= 0 && move < SIZE && canPlay(state.b, move, s);
  }

  /** The board after `s` plays square i. */
  function place(b, i, s) {
    const out = b.split("");
    out[i] = s;
    for (const j of flips(b, i, s)) out[j] = s;
    return out.join("");
  }

  function getNextState(state, player, move) {
    if (!isLegal(state, player, move)) return { state, player };
    if (move === PASS) return { state, player: other(player) };
    const b = place(state.b, move, symbolOf(player));
    return { state: { b, w: resultOf(b) }, player: other(player) };
  }

  /** A state for a board set by hand, with how it stands worked out. */
  function stateFor(b) {
    return { b, w: resultOf(b) };
  }

  const isBoard = (b) => typeof b === "string" && b.length === SIZE && /^[.bw]+$/.test(b);

  /** A saved state from an older or broken copy: keep what makes sense, or start fresh. */
  function normalize(state) {
    if (!state || typeof state !== "object" || !isBoard(state.b)) return initialState();
    return stateFor(state.b);
  }

  /** Where `s`'s discs are, by the weights; a square beside a corner costs nothing once the corner is taken. */
  function position(b, s) {
    let score = 0;
    for (let i = 0; i < SIZE; i++) if (b[i] === s) score += WEIGHTS[i];
    for (const [corner, ...beside] of CORNERS) {
      if (b[corner] === ".") continue;
      for (const i of beside) if (b[i] === s) score -= WEIGHTS[i];
    }
    return score;
  }

  /** How many squares `s` could play. */
  function mobility(b, s) {
    let n = 0;
    for (let i = 0; i < SIZE; i++) if (canPlay(b, i, s)) n++;
    return n;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining) {
    const s = symbolOf(player);
    if (state.w) return state.w === s ? WIN + movesRemaining : 0;
    return position(state.b, s) + MOBILITY * mobility(state.b, s);
  }

  /** What a score from MinnieMax means for the player it was asked for. */
  function outcome(score) {
    if (score >= WIN) return "win";
    if (score <= -WIN) return "lose";
    return "even";
  }

  /** "d3" for square 19: columns a to h, rows 1 to 8 from the top, as Reversi games are written down. */
  const squareName = (i) => "abcdefgh"[i % N] + (Math.floor(i / N) + 1);

  /**
   * The move that led to the last step of a game, to mark it on the board. null when there isn't one
   * to show: a new game, or a board that was edited.
   */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before) return null;
    const state = normalize(before.state);
    const move = getMoves(state, before.player).find((m) => getNextState(state, before.player, m).state.b === now.state.b);
    return move === undefined ? null : move;
  }

  const api = {
    N, SIZE, PASS, WIN, NAMES, WEIGHTS, START, initialState, isOver, flips, canPlay, squaresFor, hasMove,
    count, resultOf, getMoves, isLegal, place, getNextState, stateFor, isBoard, normalize, position,
    mobility, getStateScore, outcome, squareName, symbolOf, other, otherSymbol, lastMove,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Reversi = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
