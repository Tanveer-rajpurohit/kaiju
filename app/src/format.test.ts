import { describe, expect, it } from 'vitest'
import { groupOf, kindOf } from './fileTypes'
import { count, date, folderOf, marked, placeOf, size, stemLength } from './format'

describe('size', () => {
  it.each([
    [0, '0 bytes'], [1, '1 byte'], [1023, '1,023 bytes'], [1024, '1 KB'], [1536, '1.5 KB'],
    [1024 ** 2 - 1, '1 MB'], [734 * 1024 ** 2, '734 MB'], [5.2 * 1024 ** 3, '5.2 GB'], [3000 * 1024 ** 4, '3,000 TB'],
  ])('%d is %s', (bytes, text) => expect(size(bytes)).toBe(text))
})

describe('date', () => {
  const now = new Date(2026, 11, 23, 15, 0).getTime()
  it('names today and yesterday', () => {
    expect(date(new Date(2026, 11, 23, 9, 5).getTime(), now)).toMatch(/^Today, /)
    expect(date(new Date(2026, 11, 22, 23, 59).getTime(), now)).toMatch(/^Yesterday, /)
    expect(date(new Date(2026, 11, 21).getTime(), now)).not.toMatch(/day,/)
  })
  it('does not call a future date today', () => expect(date(now + 60_000, now)).not.toMatch(/^Today/))
})

it('selects the name without its extension', () => {
  expect(stemLength('photo.jpg', false)).toBe(5)
  expect(stemLength('.env', false)).toBe(4)
  expect(stemLength('app.v2', true)).toBe(6)
})

it('names kinds in plain words', () => {
  expect(kindOf('a.PDF', 'file')).toBe('PDF document')
  expect(kindOf('a.png', 'file')).toBe('PNG image')
  expect(kindOf('a.xlsx', 'file')).toBe('Spreadsheet')
  expect(kindOf('a.xyz', 'file')).toBe('XYZ file')
  expect(groupOf('README')).toBe('other')
  expect(kindOf('.env', 'file')).toBe('File')
  expect(kindOf('x', 'folder')).toBe('Folder')
  expect(count(1, 'item')).toBe('1 item')
  expect(count(1200, 'item')).toBe('1,200 items')
})

it('says where an item is', () => {
  const home = 'C:\\Users\\me'
  expect(placeOf('C:\\Users\\me\\work\\docker\\a.yml', home)).toEqual(['Home', 'work', 'docker'])
  expect(placeOf('C:\\Users\\me\\a.yml', home)).toEqual(['Home'])
  expect(placeOf('C:\\Users\\melissa\\a.yml', home)).toEqual(['C:', 'Users', 'melissa'])
  expect(placeOf('/a.yml', '/home/me')).toEqual(['Computer'])
  expect(folderOf('C:\\a.txt')).toBe('C:\\')
  expect(folderOf('C:\\work\\a.txt')).toBe('C:\\work')
  expect(folderOf('/a.txt')).toBe('/')
})

it('marks the searched words', () => {
  expect(marked('My Docker file', 'docker my')).toEqual([
    { text: 'My', hit: true }, { text: ' ', hit: false }, { text: 'Docker', hit: true }, { text: ' file', hit: false },
  ])
  expect(marked('a', '')).toEqual([{ text: 'a', hit: false }])
})
