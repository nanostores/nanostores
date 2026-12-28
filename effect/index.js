export const effect = (stores, callback) => {
  if (!Array.isArray(stores)) stores = [stores]

  let unbinds = []
  let lastRunUnbind

  let runCleanup = () => {
    let cleanup = lastRunUnbind
    lastRunUnbind = undefined
    cleanup && cleanup()
  }

  let run = () => {
    runCleanup()

    let values = stores.map(store => store.get())
    lastRunUnbind = callback(...values)
  }

  try {
    for (let store of stores) unbinds.push(store.listen(run))
    run()
  } catch (error) {
    unbinds.forEach(unbind => unbind())
    throw error
  }

  return () => {
    unbinds.forEach(unbind => unbind())
    runCleanup()
  }
}
