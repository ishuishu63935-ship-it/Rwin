/* RWIN site settings — edit this one file for Topmate, ads, and game access. */
window.RWIN_CONFIG = {
  siteName: "RWIN",
  siteUrl: "https://rwin.space",
  startingCoins: 10000,
  demoNotice: "Demo only, virtual coins, no real money",
  ageNotice: "18+ only. Play responsibly. This is a practice arcade with virtual coins.",

  freeGameIds: ["aviator", "color"],

  games: [
    { id: "color", name: "Colour Trading", icon: "🎨", file: "play/color.html", blurb: "Predict colour, number, or size with virtual coins.", free: true },
    { id: "aviator", name: "Aviator", icon: "✈️", file: "play/aviator.html", blurb: "Cash out before the practice flight crashes.", free: true },
    { id: "vortex", name: "Vortex Wheel", icon: "🌀", file: "play/vortex.html", blurb: "Spin the vortex and chase multipliers." },
    { id: "teenpatti", name: "3 Patti Deluxe", icon: "🃏", file: "play/teenpatti.html", blurb: "Classic three-card practice table." },
    { id: "dragon", name: "Dragon vs Tiger", icon: "🐉", file: "play/dragon.html", blurb: "Pick Dragon, Tiger, or Tie." },
    { id: "mines", name: "Cyber Mines", icon: "💣", file: "play/mines.html", blurb: "Open safe tiles and cash out in time." },
    { id: "rummy", name: "Rummy Pro", icon: "🎴", file: "play/rummy.html", blurb: "Make sets and declare a winning hand." },
    { id: "roulette", name: "Roulette", icon: "🎡", file: "play/roulette.html", blurb: "Bet colour, dozen, or a single number." },
    { id: "blackjack", name: "Blackjack 21", icon: "♠️", file: "play/blackjack.html", blurb: "Hit or stand against the dealer." },
    { id: "slots", name: "Mega Slots", icon: "🎰", file: "play/slots.html", blurb: "Spin three reels for a practice jackpot." },
    { id: "baccarat", name: "Baccarat", icon: "👑", file: "play/baccarat.html", blurb: "Player, Banker, or Tie." },
    { id: "andarbahar", name: "Andar Bahar", icon: "🅰️", file: "play/andarbahar.html", blurb: "Guess which side the matching card lands." },
    { id: "sevenup", name: "7 Up 7 Down", icon: "🎲", file: "play/sevenup.html", blurb: "Predict the dice total around seven." },
    { id: "hilow", name: "Hi-Lo Trader", icon: "📈", file: "play/hilow.html", blurb: "Call the next card higher or lower." },
    { id: "sicbo", name: "Sic Bo", icon: "🎯", file: "play/sicbo.html", blurb: "Bet small, big, or a triple." },
    { id: "coinflip", name: "Coin Flip", icon: "🪙", file: "play/coinflip.html", blurb: "Heads or tails, double or nothing." },
    { id: "fortune", name: "Fortune Wheel", icon: "🔮", file: "play/fortune.html", blurb: "Spin for a virtual-coin prize." },
    { id: "penalty", name: "Penalty Kick", icon: "⚽", file: "play/penalty.html", blurb: "Pick a corner and beat the keeper." },
    { id: "chicken", name: "Chicken Road", icon: "🐔", file: "play/chicken.html", blurb: "Cross lanes and cash out before a hit." },
    { id: "crypto", name: "Crypto Trader", icon: "📊", file: "play/crypto.html", blurb: "Call the 10-second practice candle." }
  ],

  /* Cloudflare Worker that claims pending Topmate memberships after login. */
  workerUrl: "https://rwin-membership.ishuishu63935.workers.dev",

  topmateProfile: "https://topmate.io/ishu_ishu10/",
  topmate: {
    starter: "https://topmate.io/ishu_ishu10/2436715",
    pro: "https://topmate.io/ishu_ishu10/2436784",
    elite: "https://topmate.io/ishu_ishu10/2436785"
  },

  plans: [
    { id: "starter", name: "RWIN Starter VIP Pass", priceLabel: "₹9", duration: "15 days", days: 15, topmateKey: "starter" },
    { id: "pro", name: "RWIN Pro VIP (6 Months)", priceLabel: "₹99", duration: "180 days", days: 180, topmateKey: "pro", featured: true },
    { id: "elite", name: "RWIN Elite VIP (1 Year)", priceLabel: "₹499", duration: "365 days", days: 365, topmateKey: "elite" }
  ],

  /* Firebase Cloud Functions. Deploy functions, then paste the live URLs if the defaults differ. */
  functions: {
    region: "us-central1",
    projectId: "rwin-e6021",
    redeemUrl: "https://us-central1-rwin-e6021.cloudfunctions.net/redeemMembershipCodeHttp",
    claimUrl: "https://us-central1-rwin-e6021.cloudfunctions.net/claimPaidMembershipHttp",
    resetUrl: "https://us-central1-rwin-e6021.cloudfunctions.net/resetMemberCoinsHttp"
  },

  /*
   * Adsterra units. Loaded only after we confirm the visitor is NOT a member.
   * Members never download these scripts.
   * Popunder / social-bar scripts run on lobby and account pages only, never on game tables.
   */
  ads: {
    enabled: true,
    popunderSrc: "https://afders.org/1/237dd88793ce90f3c53b33804e4b4123",
    socialSrc: "https://bicea.org/14/bd5b072ee8f470473a6ccb8004d444c1",
    nativeSrc: "https://bicea.org/21/da974e98abeef37a73e29cf3ea2e7e8a",
    nativeContainerId: "container-da974e98abeef37a73e29cf3ea2e7e8a",
    bannerKey: "139f71cb123e906385876b2b729184c5",
    bannerSrc: "https://bicea.org/22/139f71cb123e906385876b2b729184c5",
    smartlink: "https://arwf.org/4/f0d0717b04380ef0595807a79855ac72"
  }
};
