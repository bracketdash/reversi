const R = window.Reversi;
const STORAGE_KEY = "reversi";
const NEXT_DISC = { ".": "b", b: "w", w: "." };
const COLOR_CLASS = { b: "", w: "ps-dot--light" };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const tallyEl = document.getElementById("tally");
const hintEl = document.getElementById("hint");
const passEl = document.getElementById("pass");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let tools = null;    // the buttons beside the board
let scores = null;    // every move with its score, best first, for the position shown
let squares = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: R.normalize(state), player: player === 2 ? 2 : 1 };
};

const shown = (minnie) => (minnie.editing ? { state: R.stateFor(minnie.editing.state.b), player: minnie.editing.player } : current(minnie));

/* ---------- the keyboard ---------- */

const keys = Playset.grid.keys(boardEl, { cells: () => squares, cols: R.N });

/* ---------- drawing ---------- */

function build() {
  for (let i = 0; i < R.SIZE; i++) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ps-plain square";
    el.dataset.i = i;
    el.innerHTML = '<span class="ps-dot"></span>';
    boardEl.appendChild(el);
    squares.push(el);
  }
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = R.symbolOf(player);
  const over = R.isOver(state);
  const aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const best = !minnie.editing && !over && scores ? scores[0] : null;
  const legal = minnie.editing || over || aiTurn ? new Set() : new Set(R.squaresFor(state.b, s));

  const last = minnie.editing ? null : R.lastMove(minnie.history);

  squares.forEach((el, i) => {
    const disc = state.b[i];
    const dot = el.firstChild;
    const suggested = !!best && best.move === i;
    let cls = "ps-dot";
    if (disc !== ".") cls += " " + COLOR_CLASS[disc];
    else if (suggested) cls += " ps-dot--ghost " + COLOR_CLASS[s] + " is-suggested";
    else if (legal.has(i)) cls += " ps-dot--ghost " + COLOR_CLASS[s] + " legal";
    else cls += " empty";
    dot.className = cls;
    el.classList.toggle("last", i === last);
    el.disabled = !minnie.editing && !legal.has(i);
    let label = R.squareName(i) + ": " + (disc === "." ? "empty" : R.NAMES[disc]);
    if (minnie.editing) label += ", tap to change";
    else if (suggested) label += ", best move";
    else if (legal.has(i)) label += ", can play";
    else if (i === last) label += ", last move";
    el.setAttribute("aria-label", label);
  });

  const black = R.count(state.b, "b");
  const white = R.count(state.b, "w");
  tallyEl.innerHTML = `<span class="ps-dot"></span>${black}<span class="ps-dot ps-dot--light"></span>${white}`;
  tallyEl.setAttribute("aria-label", `Black ${black}, white ${white}`);

  const mustPass = !minnie.editing && !over && !aiTurn && !legal.size;
  passEl.hidden = !mustPass;
  boardEl.classList.toggle("editing", !!minnie.editing);
  statusEl.classList.toggle("is-over", over);
  if (state.w === "draw") statusEl.textContent = `It's a draw, ${black} to ${white}.`;
  else if (state.w) statusEl.textContent = `${R.NAMES[state.w]} wins, ${Math.max(black, white)} to ${Math.min(black, white)}!`;
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${R.NAMES[s]} to move`;

  hintEl.textContent = hintText(minnie, state, player, over, mustPass, best, !minnie.shouldShowBestMove(), aiTurn);
  tools?.show();
  keys.keep();
}

function hintText(minnie, state, player, over, mustPass, best, playing, aiTurn) {
  if (minnie.editing) return "Tap a square to change it: empty, black, white. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  const me = R.NAMES[R.symbolOf(player)];
  const them = R.NAMES[R.symbolOf(R.other(player))];
  if (aiTurn) return R.hasMove(state.b, R.symbolOf(player)) ? `MinnieMax is choosing ${me}'s move…` : `${me} has nowhere to play, so MinnieMax passes.`;
  if (mustPass) return `${me} has nowhere to play, so passes: tap Pass and ${them} moves again.`;
  if (playing) return "Your move: the small dots show where you can play.";
  if (!best) return "Thinking…";
  const { outcome, moves } = MinnieMax.readScore(best, R.WIN);
  const mine = Math.ceil(moves / 2);
  if (outcome === "win") {
    if (R.getNextState(state, player, best.move).state.w === R.symbolOf(player)) return `${me} wins by playing the ringed square.`;
    return `Best move: the ringed square. ${me} can force a win in ${mine === 1 ? "1 move" : `${mine} moves`}.`;
  }
  if (outcome === "lose") return `${them} can force a win from here. The ringed square holds out longest.`;
  return `Best move, looking ${best.depth === 1 ? "1 move" : `${best.depth} moves`} ahead: the ringed square. The small dots show where else ${me.toLowerCase()} can play.`;
}

/* ---------- showing a move happen ---------- */

const DISC = { b: "var(--ps-piece-dark)", w: "var(--ps-piece-light)" };
// The board is up to date before anything moves, so motion.stop() just leaves it as it is.
const motion = Playset.motion();


/**
 * Show the last move happening: the disc goes down, then the ones it closes in turn over, nearest
 * first. The board underneath is already up to date. Only for a new move, not for Undo, editing or a reload.
 */
function animate(minnie, { stepped, before }) {
  minnie.minMoveTime = 1000 / Playset.speed.rate(); // MinnieMax's next move waits for this one to play out
  if (!stepped) return; // only a setting changed
  motion.stop();
  if (!before || Playset.calm()) return;
  const { history } = minnie;
  const at = R.lastMove(history);
  if (at === null || at === R.PASS) return; // the board was edited, or there was nothing to play
  const { b } = R.normalize(before.state), mine = R.symbolOf(before.player), theirs = R.otherSymbol(mine);
  const LAND = 180, APART = 90, FLIP = 300;
  const run = (i, frames, options) => motion.run(squares[i].firstChild, frames, options);
  run(at, [{ transform: "scale(1.5)", opacity: 0 }, { transform: "none" }], { duration: LAND, easing: "ease-in" });
  for (const i of R.flips(b, at, mine)) {
    const away = Math.max(Math.abs(Math.floor(i / R.N) - Math.floor(at / R.N)), Math.abs((i % R.N) - (at % R.N)));
    const side = (scale, s, offset) => ({ transform: `scaleX(${scale})`, backgroundColor: DISC[s], offset });
    // Edge on halfway round, which is when the color changes.
    run(i, [side(1, theirs, 0), side(0, theirs, 0.5), side(0, mine, 0.5), side(1, mine, 1)], { delay: LAND + (away - 1) * APART, duration: FLIP });
  }
}

/* ---------- thinking ---------- */

function think(minnie) {
  minnie.suggest((moves) => { // at once with none, then again with some to show
    scores = moves;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  const { state, player } = current(minnie);
  if (minnie.editing || minnie.isAiTurn() || !R.isLegal(state, player, move)) return false;
  const next = R.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

function tapSquare(minnie, i) {
  if (minnie.editing) {
    const b = minnie.editing.state.b.split("");
    b[i] = NEXT_DISC[b[i]];
    minnie.editing.state.b = b.join("");
    return render(minnie);
  }
  play(minnie, i);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  minnie.stopEditing(R.stateFor(minnie.editing.state.b));
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: R.initialState(),
  getMoves: ({ state, player }) => R.getMoves(state, player),
  getNextState: ({ state, player, move }) => R.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => R.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => R.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => !!state && R.isBoard(state.b),
  onChange: ({ minnie, ...change }) => {
    think(minnie);
    animate(minnie, change);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const square = e.target.closest(".square");
      if (square) tapSquare(minnie, Number(square.dataset.i));
    });
    passEl.addEventListener("click", () => play(minnie, R.PASS));
    editEl.addEventListener("click", motion.stop);
    tools = MinnieMax.bindTools(minnie, {
      undo: undoEl, turn: turnEl, edit: editEl, clear: clearEl,
      turnText: (player) => R.NAMES[R.symbolOf(player)] + "'s turn instead",
      onDone: () => stopEditing(minnie),
      onClear: () => { minnie.editing.state.b = ".".repeat(R.SIZE); },
      onDraft: () => render(minnie),
    });
    window.ReversiApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
    };
  },
});
