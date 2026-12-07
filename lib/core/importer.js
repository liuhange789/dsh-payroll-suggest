import { readFile, stat } from 'node:fs/promises'
import { parseCsv, pickAlias, rowsToObjects } from './csv.js'
import { parseMoney } from './money.js'
import { resolveUserPath } from './paths.js'

const ALIASES = {
  name: ['姓名', '名字', '员工', '员工姓名', 'name', 'employee', 'employee_name'],
  position: ['岗位', '职位', '职务', 'position', 'role', 'job', 'job_title'],
  years: ['工龄', '司龄', '年限', '工龄年', 'years', 'tenure'],
  grade: ['绩效', '绩效等级', '等级', 'grade', 'performance', 'performance_level'],
  salary: ['当前薪资', '薪资', '月薪', '工资', '现行薪资', '当前薪资元', '月薪元', 'salary', 'pay', 'current_salary'],
  city: ['城市', '工作城市', 'city'],
  industry: ['行业', '所属行业', 'industry'],
}

function positional(cells) {
  return {
    name: String(cells[0] ?? '').trim(),
    position: String(cells[1] ?? '').trim(),
    years: String(cells[2] ?? '').trim(),
    grade: String(cells[3] ?? '').trim(),
    salary: parseMoney(cells[4]),
    city: String(cells[5] ?? '').trim(),
    industry: String(cells[6] ?? '').trim(),
  }
}

function fromObject(object) {
  return {
    name: pickAlias(object, ALIASES.name),
    position: pickAlias(object, ALIASES.position),
    years: pickAlias(object, ALIASES.years),
    grade: pickAlias(object, ALIASES.grade),
    salary: parseMoney(pickAlias(object, ALIASES.salary)),
    city: pickAlias(object, ALIASES.city),
    industry: pickAlias(object, ALIASES.industry),
  }
}

/**
 * 支持三种输入：
 * 1. CSV / TSV（带表头，中英文列名均可）
 * 2. 手工「姓名|岗位|工龄|绩效|薪资|城市|行业」多行
 * 3. 无表头的 CSV，按上述列序解析
 */
export function parseEmployeesFromText(text) {
  const source = String(text ?? '').trim()
  if (!source) return []

  if (source.includes('|') || source.includes('｜')) {
    return source
      .split(/\r?\n|;/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.split(/[|｜]/).map((cell) => cell.trim()))
      .map((cells) => positional(cells))
  }

  const rows = parseCsv(source)
  if (rows.length === 0) return []
  const objects = rowsToObjects(rows)
  const hasHeader = objects.length > 0 && (
    pickAlias(objects[0], ALIASES.name) ||
    pickAlias(objects[0], ALIASES.position) ||
    pickAlias(objects[0], ALIASES.salary)
  )
  if (hasHeader) return objects.map((object) => fromObject(object))
  return rows.map((cells) => positional(cells))
}

export async function readImportSource(source, baseDir = process.cwd()) {
  const text = String(source ?? '').trim()
  if (!text) throw new Error('没有提供员工数据。请传 CSV 文件路径，或用「姓名|岗位|工龄|绩效|薪资|城市|行业」格式手工录入。')
  const candidate = resolveUserPath(text, baseDir)
  try {
    const info = await stat(candidate)
    if (info.isFile()) {
      const content = await readFile(candidate, 'utf8')
      return { records: parseEmployeesFromText(content), sourceType: 'csv', file: candidate }
    }
  } catch {
    // 不是文件，按手工文本处理。
  }
  return { records: parseEmployeesFromText(text), sourceType: 'inline', file: null }
}

export function importHelp() {
  return [
    '员工导入格式：',
    '  /payroll-import D:\\HR\\员工.csv',
    '  /payroll-import 张三|销售|3|A|8000|杭州|制造',
    '',
    'CSV 列名：姓名/name、岗位/position、工龄/years、绩效/grade、当前薪资/salary、城市/city、行业/industry。',
    '至少需要姓名和当前薪资；岗位缺失按「其他」，工龄按 0，绩效按 B。',
    '也支持直接粘贴多行，一行一名员工。',
  ].join('\n')
}
