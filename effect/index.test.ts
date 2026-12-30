import { deepStrictEqual, strictEqual, throws } from 'node:assert'
import type { Mock, TestContext } from 'node:test'
import { test } from 'node:test'

import type { WritableAtom } from '../atom/index.js'
import { atom } from '../atom/index.js'
import { effect } from './index.js'

function createTestData(ctx: TestContext): {
  $atom1: WritableAtom<number>
  $atom2: WritableAtom<number>
  $atom3: WritableAtom<number>
  atomsSumRef: { current: number }
  effectCleanupMock: Mock<() => void>
  runsRef: { current: number }
  unbind: () => void
} {
  let runsRef = { current: 0 }
  let atomsSumRef = { current: 0 }

  let $atom1 = atom(1)
  let $atom2 = atom(2)
  let $atom3 = atom(3)
  let effectCleanupMock = ctx.mock.fn()

  function effectFn(
    value1: number,
    value2: number,
    value3: number
  ): () => void {
    runsRef.current += 1
    atomsSumRef.current = value1 + value2 + value3

    return effectCleanupMock
  }

  let unbind = effect([$atom1, $atom2, $atom3], effectFn)

  return {
    $atom1,
    $atom2,
    $atom3,
    atomsSumRef,
    effectCleanupMock,
    runsRef,
    unbind
  }
}

test('Runs effect on the initial call with the proper atom values', ctx => {
  let { atomsSumRef, runsRef } = createTestData(ctx)

  strictEqual(runsRef.current, 1)
  strictEqual(atomsSumRef.current, 6)
})

test('Updates value on any atom change', ctx => {
  let { $atom1, $atom2, $atom3, atomsSumRef, runsRef } = createTestData(ctx)

  $atom1.set(5)
  strictEqual(runsRef.current, 2)
  strictEqual(atomsSumRef.current, 10)
  $atom2.set(10)
  strictEqual(runsRef.current, 3)
  strictEqual(atomsSumRef.current, 18)
  $atom3.set(15)
  strictEqual(runsRef.current, 4)
  strictEqual(atomsSumRef.current, 30)
})

test('Calls cleanup function before each run', ctx => {
  let { $atom1, effectCleanupMock } = createTestData(ctx)

  $atom1.set(10)
  strictEqual(effectCleanupMock.mock.calls.length, 1)
  $atom1.set(20)
  strictEqual(effectCleanupMock.mock.calls.length, 2)
})

test('Stops running effect when returned unsubscribe method called. Runs effect cleanup as well', ctx => {
  let { $atom1, effectCleanupMock, unbind } = createTestData(ctx)

  unbind()
  strictEqual(effectCleanupMock.mock.calls.length, 1)
  $atom1.set(30)
  strictEqual(effectCleanupMock.mock.calls.length, 1)
})

test('Supports listenable sources', () => {
  let value = 1
  let listeners = new Set<() => void>()
  let $source = {
    get: () => value,
    listen(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  let values: number[] = []

  let unbind = effect($source, current => {
    values.push(current)
  })
  value = 2
  for (let listener of listeners) listener()

  deepStrictEqual(values, [1, 2])
  unbind()
  strictEqual(listeners.size, 0)
})

test('Unsubscribes when the initial callback throws', ctx => {
  let first = atom(0)
  let second = atom(0)
  let error = new Error('initial effect failed')
  let callback = ctx.mock.fn(() => {
    throw error
  })
  let keepFirst = first.listen(() => {})

  throws(() => effect([first, second], callback), thrown => thrown === error)
  strictEqual(first.lc, 1)
  strictEqual(second.lc, 0)
  first.set(1)
  second.set(1)
  strictEqual(callback.mock.calls.length, 1)
  keepFirst()
})

test('Unsubscribes earlier sources when a later subscription throws', ctx => {
  let first = atom(0)
  let error = new Error('subscription failed')
  let second = {
    get: () => 0,
    listen(): never {
      throw error
    }
  }
  let callback = ctx.mock.fn()

  throws(() => effect([first, second], callback), thrown => thrown === error)
  strictEqual(first.lc, 0)
  first.set(1)
  strictEqual(callback.mock.calls.length, 0)
})

test('Calls cleanup only once on repeated unsubscribe', ctx => {
  let { effectCleanupMock, unbind } = createTestData(ctx)

  unbind()
  unbind()
  strictEqual(effectCleanupMock.mock.calls.length, 1)
})

test('Does not repeat cleanup when the callback throws on update', () => {
  let $atom = atom(0)
  let cleanups = 0
  let error = new Error('effect failed')
  let unbind = effect($atom, value => {
    if (value === 1) throw error
    return () => {
      cleanups += 1
    }
  })

  throws(() => {
    $atom.set(1)
  }, thrown => thrown === error)
  strictEqual(cleanups, 1)
  unbind()
  unbind()
  strictEqual(cleanups, 1)
})

test('Replaces and stops the poller after normalizing a saved interval', () => {
  let $interval = atom(250)
  let $tick = atom(0)
  let polls: number[] = []

  let cancel = effect($interval, ms => {
    if (ms < 1000) {
      $interval.set(1000)
      return
    }
    return $tick.listen(() => {
      polls.push(ms)
    })
  })

  $tick.set(1)
  deepStrictEqual(polls, [1000])
  $interval.set(2000)
  $tick.set(2)
  deepStrictEqual(polls, [1000, 2000])
  cancel()
  cancel()
  $interval.set(3000)
  $tick.set(3)
  deepStrictEqual(polls, [1000, 2000])
})

test('Immediately cleans up a superseded run and keeps the nested cleanup', () => {
  let $value = atom(0)
  let cleaned: number[] = []
  let cancel = effect($value, value => {
    if (value === 0) $value.set(1)
    return () => {
      cleaned.push(value)
    }
  })

  deepStrictEqual(cleaned, [0])
  cancel()
  cancel()
  deepStrictEqual(cleaned, [0, 1])
})

test('Cleans up nested setup when the initial run throws', () => {
  let $value = atom(0)
  let $tick = atom(0)
  let error = new Error('initial effect failed')

  throws(() => {
    effect($value, value => {
      if (value === 0) {
        $value.set(1)
        throw error
      }
      return $tick.listen(() => {})
    })
  }, thrown => thrown === error)
  strictEqual($value.lc, 0)
  strictEqual($tick.lc, 0)
})

test('Cleans up a run that cancels itself before returning', () => {
  let $value = atom(0)
  let cleanups = 0
  let cancel = effect($value, value => {
    if (value === 0) return
    cancel()
    return () => {
      cleanups += 1
    }
  })

  $value.set(1)
  strictEqual(cleanups, 1)
  cancel()
  strictEqual(cleanups, 1)
})
