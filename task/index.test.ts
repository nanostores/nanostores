import { equal, throws } from 'node:assert'
import { test } from 'node:test'

import { allTasks, cleanTasks, startTask, task } from '../index.js'

test('waits no tasks', async () => {
  await allTasks()
})

test('waits for nested tasks', async () => {
  let track = ''

  async function taskA(): Promise<void> {
    let end = startTask()
    await Promise.resolve()
    taskB()
    track += 'a'
    end()
  }

  async function taskB(): Promise<void> {
    let result = await task(async () => {
      await Promise.resolve()
      track += 'b'
      return 5
    })
    equal(result, 5)
  }

  taskA()
  await allTasks()
  equal(track, 'ab')
})

test('ignores repeated completion of the same task', async () => {
  let endFirst = startTask()
  let endSecond = startTask()
  let finished = false
  let waiting = allTasks().then(() => {
    finished = true
  })

  try {
    endFirst()
    endFirst()
    await Promise.resolve()
    equal(finished, false)

    endSecond()
    await waiting
    equal(finished, true)
  } finally {
    cleanTasks()
  }
})

test('ignores completions from before cleanTasks', async () => {
  let endOldTask = startTask()
  cleanTasks()

  let endCurrentTask = startTask()
  let finished = false
  let waiting = allTasks().then(() => {
    finished = true
  })

  endOldTask()
  await Promise.resolve()
  equal(finished, false)

  endCurrentTask()
  await waiting
  equal(finished, true)
})

test('resolves waiters when tasks are cleaned', async () => {
  let endOldTask = startTask()
  let finished = false
  let waiting = allTasks().then(() => {
    finished = true
  })

  cleanTasks()
  await Promise.resolve()
  equal(finished, true)

  endOldTask()
  await waiting
})

test('ends task on error', async () => {
  let error = Error('test(')
  let catched: Error | undefined
  try {
    await task(async () => {
      await Promise.resolve()
      throw error
    })
  } catch (e) {
    if (e instanceof Error) catched = e
  }
  equal(catched, error)
  await allTasks()
})

test('returns synchronous task value', async () => {
  try {
    equal(await task(() => 5), 5)
  } finally {
    cleanTasks()
  }
})

test('ends task on synchronous error', async () => {
  let error = Error('test')
  try {
    throws(() => {
      task(() => {
        throw error
      })
    }, error)

    let ended = false
    allTasks().then(() => {
      ended = true
    })
    await Promise.resolve()
    equal(ended, true)
  } finally {
    cleanTasks()
  }
})
