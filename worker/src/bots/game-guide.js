/** Static RWIN practice-game guide built from play/*.html and js/config.js. */
export const GAME_GUIDE = [
  {
    id: "color",
    name: "Colour Trading",
    free: true,
    rules: "WinGo-style 30-second rounds. Bet colour, exact number 0-9, or size. Last 5 seconds lock bets. Green or Red pays 2x, Violet 4.5x, exact number 9x, Big 5-9 or Small 0-4 pays 2x. Stake chips 10/50/100/500 with x1/x2/x5/x10 multipliers."
  },
  {
    id: "aviator",
    name: "Aviator",
    free: true,
    rules: "Place a practice bet, watch the multiplier climb from 1.00x, and cash out before the flight crashes. Two bet slots, optional auto-bet and auto cash-out target. If it flies away first, that round's stake is lost. Virtual coins only."
  },
  {
    id: "vortex",
    name: "Vortex Wheel",
    free: false,
    rules: "Pick a multiplier target then spin. Shown chances: 2x ~45%, 5x ~25%, 10x ~15%, 20x ~10%, 50x ~4%, 0x ~1% safe trap. A hit pays the chosen multiplier on the stake."
  },
  {
    id: "teenpatti",
    name: "3 Patti Deluxe",
    free: false,
    rules: "Three-card practice table vs the house. Deal/Chaal to start, Pack to fold, Show to compare. Hand rank high to low: Trio/Trail, Pure Sequence, Sequence, Color/Flush, Pair, High Card. Blind cards until show."
  },
  {
    id: "dragon",
    name: "Dragon vs Tiger",
    free: false,
    rules: "One card to Dragon and one to Tiger. Highest rank wins (2 lowest, Ace highest). Dragon or Tiger pays 2.0x. Exact rank Tie pays 9.0x."
  },
  {
    id: "mines",
    name: "Cyber Mines",
    free: false,
    rules: "5x5 grid. Choose 3, 5, or 10 mines, place a stake, open safe gem tiles, and cash out before hitting a mine. Multiplier grows with each safe tile: remaining tiles / remaining safe tiles."
  },
  {
    id: "rummy",
    name: "Rummy Pro",
    free: false,
    rules: "13-card practice rummy. Draw from closed or open pile, discard, auto-sort, then Declare. Entry fee 200 virtual coins. A valid declare pays 3x the entry fee."
  },
  {
    id: "roulette",
    name: "Roulette",
    free: false,
    rules: "European-style wheel with 0-36. Straight number including 0 pays 36x. Red, Black, Even, or Odd pays 2x. 0 is green and loses even-money colour/even-odd bets."
  },
  {
    id: "blackjack",
    name: "Blackjack 21",
    free: false,
    rules: "Hit or Stand against the dealer. Closest to 21 without busting wins. Dealer draws until 17. Win pays 2x stake (even money). Equal scores push and refund the stake. Ace counts as 11 or 1."
  },
  {
    id: "slots",
    name: "Mega Slots",
    free: false,
    rules: "Three reels. Three 7s pay 10x, three diamonds 5x, three bells 3x, any other triple 2x, any two matching symbols 1.5x."
  },
  {
    id: "baccarat",
    name: "Baccarat",
    free: false,
    rules: "Bet Player (2.00x), Banker (1.95x), or Tie (8.00x). Hands closest to 9 win. A Tie refunds Player/Banker stakes on this table."
  },
  {
    id: "andarbahar",
    name: "Andar Bahar",
    free: false,
    rules: "A joker card is shown, then cards alternate to Andar and Bahar until a matching rank appears. Andar pays 1.9x, Bahar pays 2.0x."
  },
  {
    id: "sevenup",
    name: "7 Up 7 Down",
    free: false,
    rules: "Two dice. 7 Down (sum 2-6) pays 2.0x, Lucky 7 (exact 7) pays 5.0x, 7 Up (sum 8-12) pays 2.0x."
  },
  {
    id: "hilow",
    name: "Hi-Lo Trader",
    free: false,
    rules: "See one card, call the next Higher or Lower. Equal rank counts as a win for either call. Correct call pays 1.9x."
  },
  {
    id: "sicbo",
    name: "Sic Bo",
    free: false,
    rules: "Three dice. Small (sum 4-10) pays 2.0x, Big (sum 11-17) pays 2.0x, Any Triple pays 30.0x. Triples usually lose Small/Big."
  },
  {
    id: "coinflip",
    name: "Coin Flip",
    free: false,
    rules: "Pick Heads or Tails and flip. A correct call pays 1.95x."
  },
  {
    id: "fortune",
    name: "Fortune Wheel",
    free: false,
    rules: "Pay a spin stake. Wheel sectors: 1.5x, 2.0x, 0.0x, 3.0x, 1.2x, 5.0x, 0.5x, 10x. Payout is stake times the landed multiplier, including partial 0.5x and a 0.0x miss."
  },
  {
    id: "penalty",
    name: "Penalty Kick",
    free: false,
    rules: "Pick one of six goal zones and shoot. Beat the keeper to win 1.95x."
  },
  {
    id: "chicken",
    name: "Chicken Road",
    free: false,
    rules: "Cross lanes and cash out before a hit. Easy multipliers 1.20 to 6.00, Medium 1.40 to 9.50, Hard 1.80 to 25.0 across 6 steps. Harder modes pay more and are riskier."
  },
  {
    id: "crypto",
    name: "Crypto Trader",
    free: false,
    rules: "Watch a 10-second practice candle. Call Up or Down. A correct direction pays 1.95x. This is a demo chart, not real crypto trading."
  }
];

export function formatGameGuide() {
  return GAME_GUIDE.map((game, index) => {
    const access = game.free ? "FREE" : "MEMBER";
    return `${index + 1}. ${game.name} [${access}]: ${game.rules}`;
  }).join("\n");
}

export function gameGuideCount() {
  return GAME_GUIDE.length;
}
