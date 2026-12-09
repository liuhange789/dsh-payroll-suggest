import path from 'node:path'
import { readJson, writeJsonAtomic } from './jsonStore.js'
import { parseMoney } from './money.js'
import { parseYears } from './reference.js'

/** 磁盘为空时的默认值；load 时会重新克隆数组，避免多个 store 共享同一份空数组。 */
const EMPTY = { version: 1, employees: [] }

export class EmployeeStore {
  constructor(dataDir) {
    this.dataDir = dataDir
    this.file = path.join(dataDir, 'employees.json')
    this.data = { version: 1, employees: [] }
  }

  async load() {
    const loaded = await readJson(this.file, EMPTY)
    this.data = {
      version: 1,
      employees: Array.isArray(loaded?.employees) ? loaded.employees.slice() : [],
    }
    return this
  }

  async save() {
    await writeJsonAtomic(this.file, this.data)
  }

  allEmployees() {
    return this.data.employees.slice()
  }

  /** 以姓名为主键插入或更新员工。 */
  async upsertEmployees(rows) {
    let added = 0
    let updated = 0
    const skipped = []
    const byName = new Map(this.data.employees.map((employee) => [String(employee.name).toLowerCase(), employee]))
    const batchSeen = new Set()
    for (const row of rows) {
      const name = String(row?.name ?? '').trim()
      if (!name) {
        skipped.push({ row, reason: '姓名为空' })
        continue
      }
      const salary = parseMoney(row?.salary)
      if (!Number.isFinite(salary) || salary <= 0) {
        skipped.push({ row, reason: '当前薪资无效' })
        continue
      }
      const key = name.toLowerCase()
      if (batchSeen.has(key)) {
        skipped.push({ row, reason: `姓名重复：${name}` })
        continue
      }
      batchSeen.add(key)
      const existing = byName.get(key)
      const position = String(row?.position ?? '').trim()
      const grade = String(row?.grade ?? '').trim()
      const next = {
        id: existing?.id ?? `emp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        position: position || '其他',
        years: parseYears(row?.years),
        grade: grade || 'B',
        salary,
        city: String(row?.city ?? '').trim(),
        industry: String(row?.industry ?? '').trim(),
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      if (existing) {
        Object.assign(existing, next)
        updated += 1
      } else {
        this.data.employees.push(next)
        byName.set(key, next)
        added += 1
      }
    }
    await this.save()
    return { added, updated, skipped }
  }

  stats() {
    const totalSalary = this.data.employees.reduce((sum, employee) => sum + Number(employee.salary || 0), 0)
    return { count: this.data.employees.length, totalSalary }
  }
}
