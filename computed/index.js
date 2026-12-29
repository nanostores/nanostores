import { atom, nanostoresGlobal } from '../atom/index.js'
import { clean } from '../clean-stores/index.js'
import { onMount } from '../lifecycle/index.js'
import { warn } from '../warn/index.js'

let computedStore = (stores, cb, batched) => {
  if (!Array.isArray(stores)) stores = [stores]

  let previousArgs
  let currentEpoch
  let set = () => {
    if (currentEpoch === nanostoresGlobal.epoch) return
    currentEpoch = nanostoresGlobal.epoch
    let args
    let value
    try {
      args = stores.map($store => $store.get())
      if (previousArgs?.every((arg, i) => stores[i].eq(arg, args[i]))) {
        return
      }
      value = cb(...args)
    } catch (error) {
      // Do not cache a failed computation: the next read must retry it
      // instead of returning the previous value until a store changes.
      previousArgs = undefined
      currentEpoch = undefined
      throw error
    }
    previousArgs = args
    if (value && value.then && value.t) {
      if (process.env.NODE_ENV !== 'production') {
        warn(
          'Use @nanostores/async for async computed. We will remove Promise support in computed() in Nano Stores 2.0'
        )
      }
      value.then(asyncValue => {
        if (previousArgs === args) {
          // Prevent a stale set
          $computed.set(asyncValue)
        }
      })
    } else {
      $computed.set(value)
      currentEpoch = nanostoresGlobal.epoch
    }
  }
  let $computed = atom()
  let get = $computed.get
  $computed.get = () => {
    set()
    return get()
  }

  if (process.env.NODE_ENV !== 'production') {
    let cleanComputed = $computed[clean]
    $computed[clean] = () => {
      previousArgs = undefined
      currentEpoch = undefined
      $computed.value = undefined
      cleanComputed()
    }
  }

  let timer
  let run = batched
    ? () => {
        clearTimeout(timer)
        timer = setTimeout(set)
      }
    : set

  onMount($computed, () => {
    let unbinds = stores.map($store => $store.listen(run))
    set()
    return () => {
      for (let unbind of unbinds) unbind()
    }
  })

  return $computed
}

/* @__NO_SIDE_EFFECTS__ */
export const computed = (stores, fn) => computedStore(stores, fn)

/* @__NO_SIDE_EFFECTS__ */
export const batched = (stores, fn) => computedStore(stores, fn, true)
