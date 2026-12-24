# Reversi Helper

1. Go here: https://bracketdash.github.io/reversi/
2. Play the game as normal: tap a square to put a disc down there. Small dots mark the squares you can play, the ones that close in a line of the other color. Black goes first. The line above the board says whose turn it is, and who won; the count of each color shows under the board. The last disc played has a small mark, and the discs it closes in turn over one after another, nearest first. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, they just change.)
3. See the best next move: a faint, ringed disc shows where, with a forced win (and how soon) when MinnieMax can see one.
4. When a player has nowhere to play, a Pass button appears; tap it and the other player moves again. The game ends when neither can move, and most discs wins.
5. To match a game already in progress, tap Edit board, then tap squares to change them: empty, black, white. Tap Done when the board matches yours. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player: P1 for Black (who moves first) and P2 for White. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. *Highlight best move*, under the rows, shows you the best move on your turns; untick it to play on your own. Choose an effort in both rows to watch MinnieMax play itself.

Also called Othello, which is the same game with a fixed start: the four middle discs crossed, as here.

## How it works

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best, so the suggested move is the one that holds up against the strongest reply. Near the end of a game it often sees all the way through. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds, and it looks as many moves ahead as it can in that time. Short of the end it judges a board by where each player's discs are and how many moves they have: corners can never be flipped, so they're worth the most, and the squares next to an empty corner the least, since they tend to give it away.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. Playset's utils plugin moves between squares with the arrow keys and walks the eight directions a move flips along. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `reversi.js` (the rules) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/reversi.test.js` checks that the last move is found in random games. It also checks the start, flips in every direction, every move of random games against a plain copy of the rules, passing, the end and draws, boards set by hand and old saves, the scorer, every move's score against a plain search, and endgames against perfect play, and plays random games. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
