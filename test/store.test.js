import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { EmployeeStore } from '../src/core/store.js'

async function withStore(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'payroll-suggest-'))
  try {
    const store = await new EmployeeStore(dir).load()
    await fn(store, dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('按姓名去重并持久化 JSON', async () => {
  await withStore(async (store) => {
    const first = await store.upsertEmployees([
      { name: '张三', position: '销售', years: 3, grade: 'A', salary: 9500, city: '杭州', industry: '制造' },
      { name: '李四', position: '客服', years: 1, grade: 'B+', salary: 6000, city: '成都', industry: '零售' },
    ])
    assert.equal(first.added, 2)
    assert.equal(first.updated, 0)

    const second = await store.upsertEmployees([
      { name: '张三', position: '销售', years: 4, grade: 'S', salary: 11000, city: '杭州', industry: '制造' },
    ])
    assert.equal(second.added, 0)
    assert.equal(second.updated, 1)
    assert.equal(store.allEmployees().length, 2)

    const zhang = store.allEmployees().find((employee) => employee.name === '张三')
    assert.equal(zhang.salary, 11000)
    assert.equal(zhang.years, 4)
    assert.equal(zhang.grade, 'S')

    const raw = JSON.parse(await readFile(path.join(store.dataDir, 'employees.json'), 'utf8'))
    assert.equal(raw.version, 1)
    assert.equal(raw.employees.length, 2)

    const reloaded = await new EmployeeStore(store.dataDir).load()
    assert.equal(reloaded.allEmployees().length, 2)
    assert.equal(reloaded.allEmployees().find((employee) => employee.name === '张三').salary, 11000)
  })
})

test('不合法行会被跳过并给出原因', async () => {
  await withStore(async (store) => {
    const result = await store.upsertEmployees([
      { name: '', position: '销售', salary: 8000 },
      { name: '甲', position: '销售', salary: 0 },
      { name: '乙', position: '销售', salary: '不是金额' },
      { name: '丙', position: '销售', salary: '8000元' },
    ])
    assert.equal(result.added, 1)
    assert.equal(result.skipped.length, 3)
    assert.equal(result.skipped[0].reason, '姓名为空')
    assert.equal(result.skipped[1].reason, '当前薪资无效')
    assert.equal(store.allEmployees()[0].name, '丙')
  })
})

test('保留自定义岗位与原始绩效写法，交给建议阶段解析', async () => {
  await withStore(async (store) => {
    await store.upsertEmployees([
      { name: '丁', position: '电商运营', years: '2', grade: 'Z', salary: '1.2万', city: '', industry: '' },
    ])
    const employee = store.allEmployees()[0]
    assert.equal(employee.position, '电商运营')
    assert.equal(employee.grade, 'Z')
    assert.equal(employee.salary, 12000)
    assert.equal(employee.years, 2)
  })
})

test('allEmployees 返回副本，不共享空数组常量', async () => {
  await withStore(async (store, dir) => {
    assert.notEqual(store.allEmployees(), store.allEmployees())
    store.allEmployees().push({ name: '幽灵' })
    assert.equal(store.allEmployees().length, 0)

    const other = await new EmployeeStore(dir).load()
    assert.notEqual(store.allEmployees(), other.allEmployees())
    store.allEmployees().push({ name: '幽灵' })
    assert.equal(other.allEmployees().length, 0)
  })
})

test('stats 统计人数与月薪合计', async () => {
  await withStore(async (store) => {
    await store.upsertEmployees([
      { name: '张三', position: '销售', salary: 8000 },
      { name: '李四', position: '客服', salary: 6000 },
    ])
    assert.deepEqual(store.stats(), { count: 2, totalSalary: 14000 })
  })
})
