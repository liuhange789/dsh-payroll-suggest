import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseEmployeesFromText, readImportSource } from '../src/core/importer.js'
import { parseMoney } from '../src/core/money.js'
import { buildSuggestion } from '../src/core/suggest.js'
import { EmployeeStore } from '../src/core/store.js'
import { apply } from '../src/index.js'

async function tempDir() {
  return mkdtemp(path.join(os.tmpdir(), 'payroll-edge-'))
}

test('empty and header-only employee CSV are rejected clearly', async () => {
  assert.deepEqual(parseEmployeesFromText(''), [])
  assert.throws(() => parseEmployeesFromText('姓名,岗位,当前薪资\n'), /只有表头/)
})

test('employee CSV missing salary names the missing column', () => {
  assert.throws(() => parseEmployeesFromText('姓名,岗位,工龄\n张三,销售,3\n'), /缺少必要列：当前薪资/)
})

test('salary supports Chinese units, thousands separators and negatives', () => {
  assert.equal(parseMoney('1.2万'), 12000)
  assert.equal(parseMoney('9,500元'), 9500)
  assert.equal(parseMoney('￥8000'), 8000)
  assert.equal(parseMoney('(1,000)元'), -1000)
  assert.ok(Number.isNaN(parseMoney('面议')))
})

test('duplicate employee names in one file keep the first and report the duplicate', async () => {
  const dir = await tempDir()
  try {
    const store = await new EmployeeStore(dir).load()
    const result = await store.upsertEmployees([
      { name: '张三', salary: 8000 },
      { name: '张三 ', salary: 20000 },
    ])
    assert.equal(result.added, 1)
    assert.equal(result.skipped.length, 1)
    assert.match(result.skipped[0].reason, /姓名重复/)
    assert.equal(store.allEmployees()[0].salary, 8000)
    // Re-importing in a later batch updates rather than duplicates.
    const again = await store.upsertEmployees([{ name: '张三', salary: 9000 }])
    assert.equal(again.updated, 1)
    assert.equal(store.allEmployees().length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('large employee CSV imports without quadratic slowdown', async () => {
  const rows = ['姓名,岗位,当前薪资']
  for (let index = 0; index < 5000; index += 1) rows.push(`员工${index},销售,${5000 + index}`)
  const records = parseEmployeesFromText(rows.join('\n'))
  assert.equal(records.length, 5000)
  const dir = await tempDir()
  try {
    const store = await new EmployeeStore(dir).load()
    const started = Date.now()
    const result = await store.upsertEmployees(records)
    const elapsed = Date.now() - started
    assert.equal(result.added, 5000)
    assert.ok(elapsed < 5000, `upsert took ${elapsed}ms`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Chinese file names, quoted paths and GBK-encoded CSV are readable', async () => {
  const dir = await tempDir()
  try {
    const file = path.join(dir, '2026年 员工 花名册.csv')
    await writeFile(file, '姓名,岗位,当前薪资\n张三,销售,9500\n', 'utf8')
    assert.equal((await readImportSource(file, dir)).records[0].name, '张三')
    assert.equal((await readImportSource(`"${file}"`, dir)).records[0].salary, 9500)

    const gbk = Buffer.from([
      0xd0, 0xd5, 0xc3, 0xfb, 0x2c, 0xb8, 0xda, 0xce, 0xbb, 0x2c, 0xb5, 0xb1, 0xc7, 0xb0, 0xd0, 0xbd, 0xd7, 0xca, 0x0a,
      0xcd, 0xf5, 0xce, 0xe5, 0x2c, 0xcf, 0xfa, 0xca, 0xdb, 0x2c, 0x38, 0x30, 0x30, 0x30, 0x0a,
    ])
    const gbkFile = path.join(dir, 'gbk.csv')
    await writeFile(gbkFile, gbk)
    const decoded = await readImportSource(gbkFile, dir)
    assert.equal(decoded.records[0].name, '王五')
    assert.equal(decoded.records[0].salary, 8000)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a missing CSV path is reported instead of being parsed as inline text', async () => {
  const dir = await tempDir()
  try {
    await assert.rejects(() => readImportSource('D:\\不存在的目录\\员工.csv', dir), /文件不存在/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('import of only-invalid rows returns a readable error, not a fake success', async () => {
  const dir = await tempDir()
  try {
    const commands = new Map()
    const ctx = {
      log() {},
      commands: { register: (definition) => { commands.set(definition.name, definition); return () => {} } },
      tools: { register: () => () => {} },
    }
    apply(ctx, { dataDir: dir })
    const result = await commands.get('payroll-import').handler({ rawInput: '|销售|3|A|面议' })
    assert.equal(result.kind, 'error')
    assert.match(result.text, /没有导入任何员工/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('zero or negative salary never produces a suggestion', () => {
  const suggestion = buildSuggestion({ name: '甲', position: '销售', years: 1, grade: 'B', salary: 0, city: '杭州', industry: '制造' })
  assert.equal(suggestion.salary, null)
  assert.match(suggestion.line, /未知/)
})
