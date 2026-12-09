import { formatMoneyPlain, parseMoney } from './money.js'
import {
  DISCLAIMERS,
  parseYears,
  resolveCity,
  resolveGrade,
  resolveIndustry,
  resolvePosition,
  resolveReference,
  yearsBonusPercent,
  yearsFactor,
} from './reference.js'

/** 金额四舍五入到 100 元。 */
export function roundToHundred(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.round(number / 100) * 100
}

function firstFilled(...values) {
  for (const value of values) {
    const text = String(value ?? '').trim()
    if (text) return text
  }
  return ''
}

function moneyText(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '未知'
  return `${formatMoneyPlain(number)}元`
}

function factorText(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(2) : '1.00'
}

function cityText(city) {
  const factor = `×${factorText(city.factor)}`
  if (!city.name || city.name === city.tier) return `${city.tier}${factor}`
  return `${city.name}/${city.tier}${factor}`
}

/**
 * 单人调薪建议。
 * 中位数 salary(p) = 岗位中位数 × 城市系数 × 行业系数 × (1 + (p-50) × spread) × 工龄加成。
 */
export function buildSuggestion(employee, options = {}) {
  const reference = options.reference ?? resolveReference(options.config)
  const city = resolveCity(firstFilled(employee?.city, options.defaultCity), reference.cityFactors)
  const industry = resolveIndustry(firstFilled(employee?.industry, options.defaultIndustry), reference.industryFactors)
  const position = resolvePosition(employee?.position, reference.positionBase)
  const grade = resolveGrade(employee?.grade, reference.gradeBands)
  const years = parseYears(employee?.years)
  const factor = yearsFactor(years)
  const median = position.base * city.factor * industry.factor
  const low = roundToHundred(median * (1 + (grade.low - 50) * reference.spread) * factor)
  const high = roundToHundred(median * (1 + (grade.high - 50) * reference.spread) * factor)

  const salary = parseMoney(employee?.salary)
  const hasSalary = Number.isFinite(salary) && salary > 0
  let verdict
  if (hasSalary && salary <= low * 0.9) {
    verdict = { code: 'low', label: '明显偏低，存在留人风险' }
  } else if (hasSalary && salary >= high * 1.1) {
    verdict = { code: 'high', label: '高于区间，建议冻结调薪或调整岗位' }
  } else {
    verdict = { code: 'within', label: '可按绩效微调' }
  }

  const salaryLabel = moneyText(hasSalary ? salary : Number.NaN)
  const verdictText = verdict.code === 'low'
    ? `当前薪资 ${salaryLabel}，低于区间下限 10% 以上，${verdict.label}`
    : verdict.code === 'high'
      ? `当前薪资 ${salaryLabel}，高于区间上限 10% 以上，${verdict.label}`
      : `当前薪资 ${salaryLabel}，在区间内，${verdict.label}`

  const parts = [
    `岗位中位数 ${formatMoneyPlain(position.base)}元/月`,
    cityText(city),
    `${industry.name}×${factorText(industry.factor)}`,
    `工龄 ${years} 年 +${yearsBonusPercent(years)}%`,
    `绩效 ${grade.label}`,
  ]
  for (const note of [position.note, city.note, industry.note, grade.note]) {
    if (note) parts.push(note)
  }
  parts.push(verdictText)
  const reason = parts.join('；')

  const name = String(employee?.name ?? '').trim()
  const line = `${name} | ${salaryLabel} | ${formatMoneyPlain(low)}–${formatMoneyPlain(high)}元 | ${reason}`

  return {
    name,
    salary: hasSalary ? salary : null,
    low,
    high,
    median,
    position,
    city,
    industry,
    grade,
    years,
    factor,
    verdict,
    reason,
    line,
  }
}

/** 生成整个员工清单的调薪建议报告，末尾固定带两句免责声明。 */
export function buildSuggestReport(store, options = {}) {
  const config = options.config ?? {}
  const reference = options.reference ?? resolveReference(config)
  const defaultCity = firstFilled(options.city, config.defaultCity)
  const defaultIndustry = firstFilled(options.industry, config.defaultIndustry)
  const employees = store.allEmployees()
  const cityInfo = resolveCity(defaultCity, reference.cityFactors)
  const industryInfo = resolveIndustry(defaultIndustry, reference.industryFactors)
  const items = employees.map((employee) => buildSuggestion(employee, { reference, defaultCity, defaultIndustry }))

  const counts = { low: 0, within: 0, high: 0 }
  for (const item of items) counts[item.verdict.code] += 1

  const lines = ['调薪建议']
  lines.push(`金额单位：人民币元/月。共 ${employees.length} 人。`)
  const cityDefaultText = defaultCity
    ? `${defaultCity}（${cityInfo.tier}×${factorText(cityInfo.factor)}）`
    : `未设置（按${cityInfo.tier}基准×${factorText(cityInfo.factor)}）`
  const industryDefaultText = defaultIndustry
    ? `${industryInfo.name}×${factorText(industryInfo.factor)}`
    : `未设置（按其他×${factorText(industryInfo.factor)}）`
  lines.push(`默认城市：${cityDefaultText} · 默认行业：${industryDefaultText}`)
  if (Array.isArray(options.ignored) && options.ignored.length) {
    lines.push(`已忽略未识别参数：${options.ignored.join('、')}`)
  }
  lines.push('')

  if (employees.length === 0) {
    lines.push('暂无员工数据。先用 /payroll-import 导入员工 CSV 或手工录入。')
  } else {
    lines.push(`分布：明显偏低 ${counts.low} 人 · 区间内 ${counts.within} 人 · 偏高 ${counts.high} 人`)
    lines.push('')
    for (const item of items) lines.push(item.line)
  }

  lines.push('')
  lines.push(...DISCLAIMERS)

  return { text: lines.join('\n'), items, counts, defaultCity, defaultIndustry }
}

/** 员工清单，不含任何调薪判断。 */
export function formatEmployeeList(store) {
  const employees = store.allEmployees()
  const lines = [`员工清单 · 共 ${employees.length} 人`, '']
  if (employees.length === 0) {
    lines.push('还没有员工数据。先用 /payroll-import 导入。')
  } else {
    for (const employee of employees) {
      lines.push(
        `${employee.name} | ${employee.position || '其他'} | ${parseYears(employee.years)} 年 | ${employee.grade || 'B'} | ${moneyText(employee.salary)} | ${employee.city || '默认城市'} | ${employee.industry || '默认行业'}`,
      )
    }
  }
  lines.push('')
  lines.push(...DISCLAIMERS)
  return lines.join('\n')
}
