/* Runs before game scripts so the last known coin balance is ready. */
(function () {
  document.documentElement.classList.add("rwin-booting");
  try {
    var bal = localStorage.getItem("rwin_balance");
    if (bal == null || bal === "") {
      localStorage.setItem("rwin_balance", "10000");
      localStorage.setItem("rwin_coins", "10000");
    }
  } catch (e) {}
})();
