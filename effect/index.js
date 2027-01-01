export const effect = (stores, callback) => {
  if (!Array.isArray(stores)) stores = [stores]

  let unbinds = []
  let lastRunUnbind
  let runId = 0

  let runCleanup = () => {
    let cleanup = lastRunUnbind
    lastRunUnbind = undefined
    cleanup && cleanup()
  }

  let run = () => {
    let id = ++runId
    runCleanup()

    let values = stores.map(store => store.get())
    let cleanup = callback(...values)
    // A nested run or cancellation can supersede this callback.
    if (id === runId) {
      lastRunUnbind = cleanup
    } else if (cleanup) {
      cleanup()
    }
  }

  let unbind = () => {
    runId++
    unbinds.forEach(stop => stop())
    runCleanup()
  }

  try {
    for (let store of stores) unbinds.push(store.listen(run))
    run()
  } catch (error) {
    unbind()
    throw error
  }

  return unbind
}
