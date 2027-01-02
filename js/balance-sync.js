export const SAVE_EVERY_MS = 30000;

export function cleanBalance(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

export function createBalanceSync({
  save,
  now = () => Date.now(),
  intervalMs = SAVE_EVERY_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id)
} = {}) {
  let lastSaved = null;
  let lastSaveAt = 0;
  let pending = null;
  let timer = null;
  let generation = 0;
  let chain = Promise.resolve();
  let extraDirty = false;

  function clearPendingTimer() {
    if (timer != null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function enqueue(task) {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  }

  function markSynced(balance) {
    const clean = cleanBalance(balance);
    lastSaved = clean;
    pending = clean;
    lastSaveAt = now();
    clearPendingTimer();
  }

  function hasUnsaved() {
    return extraDirty || (pending != null && lastSaved != null && pending !== lastSaved);
  }

  function markDirty() {
    extraDirty = true;
    schedule();
  }

  function schedule() {
    if (!hasUnsaved() || timer != null) return;
    const elapsed = lastSaveAt ? now() - lastSaveAt : intervalMs;
    const wait = Math.max(0, intervalMs - elapsed);
    timer = setTimer(() => {
      timer = null;
      flush().catch(() => {});
    }, wait);
  }

  function queue(balance) {
    pending = cleanBalance(balance);
    schedule();
  }

  async function persist(value, gen) {
    if (value === lastSaved && gen === generation && !extraDirty) return lastSaved;
    await save(value);
    if (gen !== generation) {
      if (lastSaved != null && lastSaved !== value) await save(lastSaved);
      return lastSaved;
    }
    lastSaved = value;
    lastSaveAt = now();
    extraDirty = false;
    return lastSaved;
  }

  function flush() {
    clearPendingTimer();
    const value = pending != null ? pending : lastSaved;
    const gen = generation;
    if (value == null || (!extraDirty && value === lastSaved)) return Promise.resolve(lastSaved);
    return enqueue(() => persist(value, gen));
  }

  function saveNow(balance) {
    const clean = cleanBalance(balance);
    generation += 1;
    pending = clean;
    lastSaved = clean;
    lastSaveAt = now();
    clearPendingTimer();
    const gen = generation;
    return enqueue(async () => {
      await save(clean);
      extraDirty = false;
      if (gen !== generation && lastSaved != null && lastSaved !== clean) {
        await save(lastSaved);
      }
      return lastSaved;
    });
  }

  return {
    markSynced,
    markDirty,
    queue,
    flush,
    saveNow,
    hasUnsaved,
    getLastSaved: () => lastSaved,
    getPending: () => pending
  };
}
