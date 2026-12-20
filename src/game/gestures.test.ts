import { describe, expect, it } from 'vitest'
import { GestureRecognizer } from './gestures'

// A 5×5 board of 40px cells.
const CELL = 40
const cellAt = (x: number, y: number) => {
  const c = Math.floor(x / CELL)
  const r = Math.floor(y / CELL)
  return r >= 0 && r < 5 && c >= 0 && c < 5 ? r * 5 + c : null
}
const centre = (cell: number) => ({ x: (cell % 5) * CELL + 20, y: Math.floor(cell / 5) * CELL + 20 })

function setup(logLock = false) {
  const log: string[] = []
  const g = new GestureRecognizer(
    {
      tap: (c) => log.push(`tap ${c}`),
      doubleTap: (c) => log.push(`double ${c}`),
      dragStart: (c) => log.push(`start ${c}`),
      dragEnter: (c) => log.push(`enter ${c}`),
      dragEnd: () => log.push('end'),
      lock: logLock ? (line, from, to) => log.push(`lock ${line} ${from} ${to}`) : undefined,
    },
    cellAt,
    { doubleTapMs: 300 },
  )
  const press = (cell: number, time: number, id = 1) => {
    g.down({ pointerId: id, ...centre(cell), time })
    g.up({ pointerId: id })
  }
  return { g, log, press }
}

describe('GestureRecognizer', () => {
  it('fires a tap immediately on pointer-down', () => {
    const { g, log } = setup()
    g.down({ pointerId: 1, ...centre(7), time: 0 })
    expect(log).toEqual(['tap 7'])
  })

  it('recognises a double tap within the interval', () => {
    const { log, press } = setup()
    press(7, 0)
    press(7, 250)
    expect(log).toEqual(['tap 7', 'double 7'])
  })

  it('treats slow or different-cell presses as separate taps', () => {
    const { log, press } = setup()
    press(7, 0)
    press(7, 400)
    press(8, 450)
    expect(log).toEqual(['tap 7', 'tap 7', 'tap 8'])
  })

  it('does not chain a third press into another double tap', () => {
    const { log, press } = setup()
    press(7, 0)
    press(7, 100)
    press(7, 200)
    expect(log).toEqual(['tap 7', 'double 7', 'tap 7'])
  })

  it('ignores jitter inside the start cell', () => {
    const { g, log } = setup()
    g.down({ pointerId: 1, x: 37, y: 20, time: 0 })
    g.move({ pointerId: 1, x: 42, y: 20, time: 10 }) // crosses into the next cell by 2px, under the slop
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 0'])
  })

  it('turns movement across cells into a drag that visits every crossed cell', () => {
    const { g, log } = setup()
    g.down({ pointerId: 1, ...centre(0), time: 0 })
    g.move({ pointerId: 1, ...centre(4), time: 16 }) // one fast swipe across the row
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 0', 'start 0', 'enter 1', 'enter 2', 'enter 3', 'enter 4', 'end'])
  })

  it('a drag cancels a pending double tap', () => {
    const { g, log, press } = setup()
    g.down({ pointerId: 1, ...centre(0), time: 0 })
    g.move({ pointerId: 1, ...centre(1), time: 10 })
    g.up({ pointerId: 1 })
    press(1, 100)
    expect(log.at(-1)).toBe('tap 1')
  })

  it('the second press of a double tap never starts a drag', () => {
    const { g, log, press } = setup()
    press(0, 0)
    g.down({ pointerId: 1, ...centre(0), time: 100 })
    g.move({ pointerId: 1, ...centre(3), time: 120 })
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 0', 'double 0'])
  })

  it('cancellation ends the drag and forgets the pending double tap', () => {
    const { g, log, press } = setup()
    g.down({ pointerId: 1, ...centre(0), time: 0 })
    g.move({ pointerId: 1, ...centre(1), time: 10 })
    g.cancel({ pointerId: 1 })
    expect(log.at(-1)).toBe('end')
    press(0, 50)
    expect(log.at(-1)).toBe('tap 0')
  })

  it('ignores a second finger and presses outside the grid', () => {
    const { g, log } = setup()
    g.down({ pointerId: 1, ...centre(0), time: 0 })
    expect(g.down({ pointerId: 2, ...centre(9), time: 5 })).toBe(false)
    g.move({ pointerId: 2, ...centre(12), time: 6 })
    g.up({ pointerId: 1 })
    expect(g.down({ pointerId: 3, x: 500, y: 500, time: 10 })).toBe(false)
    expect(log).toEqual(['tap 0'])
  })
})

describe('GestureRecognizer with actOnRelease', () => {
  function setupRelease() {
    const log: string[] = []
    const g = new GestureRecognizer(
      {
        tap: (c) => log.push(`tap ${c}`),
        doubleTap: (c) => log.push(`double ${c}`),
        dragStart: (c) => log.push(`start ${c}`),
        dragEnter: (c) => log.push(`enter ${c}`),
        dragEnd: () => log.push('end'),
      },
      cellAt,
      { doubleTapMs: 300, actOnRelease: true },
    )
    return { g, log }
  }

  it('fires a tap on release, not on press', () => {
    const { g, log } = setupRelease()
    g.down({ pointerId: 1, ...centre(7), time: 0 })
    expect(log).toEqual([])
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 7'])
  })

  it('fires the double tap on the second release, timed press to press', () => {
    const { g, log } = setupRelease()
    g.down({ pointerId: 1, ...centre(7), time: 0 })
    g.up({ pointerId: 1 })
    g.down({ pointerId: 1, ...centre(7), time: 280 })
    expect(log).toEqual(['tap 7'])
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 7', 'double 7'])
  })

  it('marks the start cell as soon as a press becomes a drag', () => {
    const { g, log } = setupRelease()
    g.down({ pointerId: 1, ...centre(0), time: 0 })
    g.move({ pointerId: 1, ...centre(2), time: 16 })
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 0', 'start 0', 'enter 1', 'enter 2', 'end'])
  })

  it('drops the unfired tap when the gesture is cancelled', () => {
    const { g, log } = setupRelease()
    g.down({ pointerId: 1, ...centre(7), time: 0 })
    g.cancel({ pointerId: 1 })
    expect(log).toEqual([])
  })
})

describe('GestureRecognizer press and release', () => {
  it('brackets a gesture: press before its first action, release after its last', () => {
    for (const actOnRelease of [false, true]) {
      const log: string[] = []
      const g = new GestureRecognizer(
        {
          tap: (c) => log.push(`tap ${c}`),
          doubleTap: (c) => log.push(`double ${c}`),
          dragStart: (c) => log.push(`start ${c}`),
          dragEnter: (c) => log.push(`enter ${c}`),
          dragEnd: () => log.push('end'),
          press: () => log.push('press'),
          release: () => log.push('release'),
        },
        cellAt,
        { actOnRelease },
      )
      g.down({ pointerId: 1, ...centre(0), time: 0 })
      g.move({ pointerId: 1, ...centre(1), time: 16 })
      g.up({ pointerId: 1 })
      expect(log).toEqual(['press', 'tap 0', 'start 0', 'enter 1', 'end', 'release'])
    }
  })
})

describe('GestureRecognizer drag lock', () => {
  const at = (cell: number, dx = 0, dy = 0) => ({ pointerId: 1, x: centre(cell).x + dx, y: centre(cell).y + dy, time: 0 })

  it("keeps to the row its first two cells share, though the finger drifts off it or the board", () => {
    const { g, log } = setup(true)
    g.down(at(5))
    g.move(at(6))
    // Down into the next row, then below the board, while moving right.
    g.move(at(7, 0, 30))
    g.move(at(8, 0, 200))
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 5', 'start 5', 'lock row 5 6', 'enter 6', 'enter 7', 'enter 8', 'end'])
  })

  it('keeps to a column the same way', () => {
    const { g, log } = setup(true)
    g.down(at(1))
    g.move(at(6))
    g.move(at(11, 30, 0))
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 1', 'start 1', 'lock column 1 6', 'enter 6', 'enter 11', 'end'])
  })

  it('stays free when the second cell is diagonal', () => {
    const { g, log } = setup(true)
    g.down(at(0))
    g.move(at(6))
    g.move(at(7))
    g.move(at(12))
    g.up({ pointerId: 1 })
    expect(log).toEqual(['tap 0', 'start 0', 'enter 6', 'enter 7', 'enter 12', 'end'])
  })
})
