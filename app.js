const R = window.Reversi;
const STORAGE_KEY = "reversihelper";
const NEXT_DISC = { ".": "b", b: "w", w: "." };
const COLOR_CLASS = { b: "", w: "ps-dot--light" };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const tallyEl = document.getElementById("tally");
const hintEl = document.getElementById("hint");
const passEl = document.getElementById("pass");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let scores = null;    // every move with its score, best first, for the position shown
let editing = null;   // { b, player, top, length } while the board is being edited
let squares = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: R.normalize(state), player: player === 2 ? 2 : 1 };
};

const shown = (minnie) => (editing ? { state: R.stateFor(editing.b), player: editing.player } : current(minnie));

/* ---------- the keyboard's place ---------- */

// A square can't hold the keyboard's focus while it's disabled (once played, or on MinnieMax's
// turn), so the last one used with the keyboard is remembered, and gets the focus back.
let keyboardAt = null;
boardEl.addEventListener("keydown", (e) => { keyboardAt = e.target; });
document.addEventListener("focusin", (e) => { if (keyboardAt) keyboardAt = boardEl.contains(e.target) ? e.target : null; });
document.addEventListener("pointerdown", () => { keyboardAt = null; });

/** If the focus was lost from the board, give it to the nearest square that can take it. */
function keepKeyboardPlace(els, cols) {
  const at = els.indexOf(keyboardAt);
  const now = document.activeElement;
  if (at < 0 || (now && now !== document.body && !now.disabled)) return;
  const far = (i) => Math.hypot(Math.floor(i / cols) - Math.floor(at / cols), (i % cols) - (at % cols));
  let to = -1;
  els.forEach((el, i) => { if (!el.disabled && el.tabIndex >= 0 && (to < 0 || far(i) < far(to))) to = i; });
  if (to >= 0) els[to].focus({ preventScroll: true });
}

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

/** What the best move's score means for the player making it, and how soon. */
function verdict(entry) {
  const kind = R.outcome(entry.score);
  const plies = kind === "even" ? 0 : entry.depth - (Math.abs(entry.score) - R.WIN);
  return { kind, plies };
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = R.symbolOf(player);
  const over = R.isOver(state);
  const aiTurn = !editing && minnie.isAiTurn(); // MinnieMax is choosing its own move
  const best = !editing && !over && scores && scores.length ? scores[0] : null;
  const legal = editing || over || aiTurn ? new Set() : new Set(R.squaresFor(state.b, s));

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
    el.disabled = !editing && !legal.has(i);
    let label = R.squareName(i) + ": " + (disc === "." ? "empty" : R.NAMES[disc]);
    if (editing) label += ", tap to change";
    else if (suggested) label += ", best move";
    else if (legal.has(i)) label += ", can play";
    el.setAttribute("aria-label", label);
  });

  const black = R.count(state.b, "b");
  const white = R.count(state.b, "w");
  tallyEl.innerHTML = `<span class="ps-dot"></span>${black}<span class="ps-dot ps-dot--light"></span>${white}`;
  tallyEl.setAttribute("aria-label", `Black ${black}, white ${white}`);

  const mustPass = !editing && !over && !aiTurn && !legal.size;
  passEl.hidden = !mustPass;
  boardEl.classList.toggle("editing", !!editing);
  statusEl.classList.toggle("is-over", over);
  if (state.w === "draw") statusEl.textContent = `It's a draw, ${black} to ${white}.`;
  else if (state.w) statusEl.textContent = `${R.NAMES[state.w]} wins, ${Math.max(black, white)} to ${Math.min(black, white)}!`;
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${R.NAMES[s]} to move`;

  hintEl.textContent = hintText(state, player, over, mustPass, best, !minnie.shouldShowBestMove(), aiTurn);
  turnEl.textContent = R.NAMES[R.symbolOf(R.other(player))] + "'s turn instead";
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  turnEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!editing);
  clearEl.hidden = !editing;
  keepKeyboardPlace(squares, R.N);
}

function hintText(state, player, over, mustPass, best, playing, aiTurn) {
  if (editing) return "Tap a square to change it: empty, black, white. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  const me = R.NAMES[R.symbolOf(player)];
  const them = R.NAMES[R.symbolOf(R.other(player))];
  if (aiTurn) return R.hasMove(state.b, R.symbolOf(player)) ? `MinnieMax is choosing ${me}'s move…` : `${me} has nowhere to play, so MinnieMax passes.`;
  if (mustPass) return `${me} has nowhere to play, so passes: tap Pass and ${them} moves again.`;
  if (playing) return "Your move: the small dots show where you can play.";
  if (!best) return "Thinking…";
  const { kind, plies } = verdict(best);
  const mine = Math.ceil(plies / 2);
  if (kind === "win") {
    if (R.getNextState(state, player, best.move).state.w === R.symbolOf(player)) return `${me} wins by playing the ringed square.`;
    return `Best move: the ringed square. ${me} can force a win in ${mine === 1 ? "1 move" : `${mine} moves`}.`;
  }
  if (kind === "lose") return `${them} can force a win from here. The ringed square holds out longest.`;
  return `Best move, looking ${best.depth === 1 ? "1 move" : `${best.depth} moves`} ahead: the ringed square. The small dots show where else ${me.toLowerCase()} can play.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  if (editing || !minnie.shouldShowBestMove()) return; // "Highlight best move" is off, or MinnieMax is to move
  const { state, player } = current(minnie);
  if (R.isOver(state)) return;
  minnie.getScoredMoves(state, player).then((scored) => {
    if (!scored || editing || !minnie.shouldShowBestMove()) return; // the board changed while it was waiting to think
    scores = scored;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  const { state, player } = current(minnie);
  if (editing || minnie.isAiTurn() || !R.isLegal(state, player, move)) return false;
  const next = R.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

function tapSquare(minnie, i) {
  if (editing) {
    const b = editing.b.split("");
    b[i] = NEXT_DISC[b[i]];
    editing.b = b.join("");
    return render(minnie);
  }
  play(minnie, i);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (editing) {
    editing.player = R.other(editing.player);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  minnie.replaceState(state, R.other(player));
}

function startEditing(minnie) {
  const { state, player } = current(minnie);
  editing = { b: state.b, player, top: minnie.getState(), length: minnie.history.length };
  think(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { b, player } = editing;
  const { state } = current(minnie);
  editing = null;
  if (b !== state.b) minnie.pushState(R.stateFor(b), player);
  else minnie.replaceState(state, player); // maybe a new turn; either way the game carries on
}

/** Arrow keys move around the board, from one square that can be played to the next. */
function moveFocus(e) {
  const i = squares.indexOf(e.target);
  if (i < 0) return;
  const to = Playset.grid.arrow(i, e.key, R.N, R.N, { skip: (j) => squares[j].disabled });
  if (to < 0) return;
  e.preventDefault();
  if (to !== i) squares[to].focus();
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: R.initialState(),
  getMoves: ({ state, player }) => R.getMoves(state, player),
  getNextState: ({ state, player, move }) => R.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => R.getStateScore(state, player, movesRemaining),
  // While the board is being edited the game waits, so MinnieMax doesn't move and drop the edit.
  isGameOver: ({ state }) => !!editing || R.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => !!state && R.isBoard(state.b),
  onChange: ({ minnie }) => {
    // Undo and New Game drop an unfinished edit; changing how far to think keeps it.
    if (editing && (minnie.history.length !== editing.length || minnie.getState() !== editing.top)) editing = null;
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const square = e.target.closest(".square");
      if (square) tapSquare(minnie, Number(square.dataset.i));
    });
    boardEl.addEventListener("keydown", moveFocus);
    passEl.addEventListener("click", () => play(minnie, R.PASS));
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (editing ? stopEditing(minnie) : startEditing(minnie)));
    clearEl.addEventListener("click", () => {
      if (!editing) return;
      editing.b = ".".repeat(R.SIZE);
      render(minnie);
    });
    window.ReversiApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!editing; },
    };
  },
});
