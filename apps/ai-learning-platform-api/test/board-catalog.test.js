import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indianBoards, boardSources } from '../src/db/indian-boards.js'

test('India catalog covers national, state, specialist and open boards with traceable sources', () => {
  const codes = new Set(indianBoards.map((board) => board.code))
  assert.equal(codes.size, indianBoards.length)
  assert.equal(
    new Set(indianBoards.map((board) => board.name.toLowerCase())).size,
    indianBoards.length,
  )
  for (const board of indianBoards) {
    assert.ok(
      board.code.length <= 30 &&
        board.name.length <= 200 &&
        board.short_name.length <= 80,
    )
    assert.ok(Object.values(boardSources).includes(board.source_url))
    assert.ok(!/relations|^Q\d+$|test board/i.test(board.name))
  }
  // States/UTs with their own awarding boards in the reviewed source catalog.
  for (const state of [
    'AP',
    'AS',
    'BR',
    'CG',
    'DL',
    'GA',
    'GJ',
    'HR',
    'HP',
    'JK',
    'JH',
    'KA',
    'KL',
    'MH',
    'MP',
    'MN',
    'ML',
    'MZ',
    'NL',
    'OD',
    'PB',
    'RJ',
    'SK',
    'TG',
    'TN',
    'TR',
    'UP',
    'UK',
    'WB',
  ]) {
    assert.ok(
      indianBoards.some((board) => board.code.startsWith(`${state}_`)),
      state,
    )
  }
  for (const code of [
    'CBSE',
    'CISCE',
    'NIOS',
    'MSRVSSB',
    'BSB',
    'AP_OPEN',
    'AS_ASSEB_I',
    'AS_ASSEB_II',
    'BR_SANSKRIT',
    'UP_MADARSA',
    'TG_BIE',
    'WB_OPEN',
    'CAMBRIDGE',
    'IB',
  ])
    assert.ok(codes.has(code), code)
})
