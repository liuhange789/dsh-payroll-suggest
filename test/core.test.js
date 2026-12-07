import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_CITY_FACTORS,
  DEFAULT_GRADE_BANDS,
  DEFAULT_INDUSTRY_FACTORS,
  DEFAULT_POSITION_BASE,
  DISCLAIMERS,
  parseYears,
  resolveCity,
  resolveGrade,
  resolveIndustry,
  resolvePosition,
  resolveReference,
  yearsBonusPercent,
  yearsFactor,
} from '../src/core/reference.js'
import { buildSuggestion, buildSuggestReport, roundToHundred } from '../src/core/suggest.js'
import { parseEmployeesFromText } from '../src/core/importer.js'

const closeTo = (actual, expected) => Math.abs(actual - expected) < 1e-9

test('内置岗位表覆盖 21 个岗位且包含其他', () => {
  const positions = [
    '销售', '客服', '运营', '行政', '人事', '会计', '出纳', '仓库管理员',
    '司机', '采购', '生产主管', '质检', '技术员', '工程师', '设计师', '店长',
    '厨师', '保安', '保洁', '普工', '其他',
  ]
  for (const position of positions) {
    assert.ok(Number.isFinite(DEFAULT_POSITION_BASE[position]), `缺少岗位：${position}`)
  }
  assert.equal(Object.keys(DEFAULT_POSITION_BASE).length, 21)
})

test('绩效等级映射到分位区间，未知等级按 B 并提示', () => {
  assert.deepEqual([resolveGrade('S').low, resolveGrade('S').high], [80, 95])
  assert.deepEqual([resolveGrade('A').low, resolveGrade('A').high], [65, 85])
  assert.deepEqual([resolveGrade('B+').low, resolveGrade('B+').high], [50, 70])
  assert.deepEqual([resolveGrade('B').low, resolveGrade('B').high], [35, 60])
  assert.deepEqual([resolveGrade('C').low, resolveGrade('C').high], [20, 40])
  assert.deepEqual([resolveGrade('D').low, resolveGrade('D').high], [5, 20])
  assert.equal(resolveGrade('a').code, 'A')
  assert.equal(resolveGrade('b＋').code, 'B+')
  assert.equal(resolveGrade('c级').code, 'C')

  const unknown = resolveGrade('X')
  assert.equal(unknown.code, 'B')
  assert.deepEqual([unknown.low, unknown.high], [35, 60])
  assert.match(unknown.note, /未识别/)
  assert.match(unknown.note, /按 B/)

  const empty = resolveGrade('')
  assert.equal(empty.code, 'B')
  assert.match(empty.note, /未提供/)
})

test('城市档位系数覆盖一线/新一线/二线/三线与未收录城市', () => {
  for (const city of ['北京', '上海', '深圳', '广州']) {
    assert.equal(resolveCity(city).tier, '一线')
    assert.equal(resolveCity(city).factor, 1.35)
  }
  for (const city of ['杭州', '成都', '武汉', '南京', '苏州', '西安', '重庆', '长沙', '天津', '郑州', '东莞', '宁波', '青岛', '合肥', '佛山']) {
    assert.equal(resolveCity(city).tier, '新一线', `${city} 应为新一线`)
    assert.equal(resolveCity(city).factor, 1.15)
  }
  assert.equal(resolveCity('北京市').tier, '一线')
  assert.equal(resolveCity('杭州市').tier, '新一线')
  assert.equal(resolveCity('二线').factor, DEFAULT_CITY_FACTORS['二线'])
  assert.equal(resolveCity('三线').factor, 0.85)

  const unknown = resolveCity('某某县')
  assert.equal(unknown.tier, '其他')
  assert.equal(unknown.factor, 0.75)
  assert.match(unknown.note, /未收录/)

  const empty = resolveCity('')
  assert.equal(empty.tier, '二线')
  assert.equal(empty.factor, 1)
  assert.match(empty.note, /未提供城市/)
})

test('行业系数覆盖全部内置行业，未知行业按其他', () => {
  assert.equal(resolveIndustry('制造').factor, 1)
  assert.equal(resolveIndustry('零售').factor, 0.92)
  assert.equal(resolveIndustry('餐饮').factor, 0.88)
  assert.equal(resolveIndustry('建筑').factor, 1.05)
  assert.equal(resolveIndustry('物流').factor, 0.95)
  assert.equal(resolveIndustry('互联网').factor, 1.2)
  assert.equal(resolveIndustry('专业服务').factor, 1.1)
  assert.equal(resolveIndustry('教育').factor, 0.95)
  assert.equal(resolveIndustry('医疗').factor, 1.05)
  assert.equal(resolveIndustry('其他').factor, DEFAULT_INDUSTRY_FACTORS['其他'])
  assert.equal(resolveIndustry('制造业').name, '制造')
  assert.equal(resolveIndustry('IT').name, '互联网')

  const unknown = resolveIndustry('未知行业')
  assert.equal(unknown.name, '其他')
  assert.equal(unknown.factor, 1)
  assert.match(unknown.note, /未收录/)
})

test('岗位别名与未收录岗位', () => {
  assert.equal(resolvePosition('仓管').name, '仓库管理员')
  assert.equal(resolvePosition('财务').name, '会计')
  assert.equal(resolvePosition('操作工').name, '普工')
  assert.equal(resolvePosition('高级销售').name, '销售')

  const unknown = resolvePosition('无人机飞手')
  assert.equal(unknown.name, '其他')
  assert.equal(unknown.base, DEFAULT_POSITION_BASE['其他'])
  assert.match(unknown.note, /未收录/)
})

test('工龄每年 +2%，最多 +15%', () => {
  assert.ok(closeTo(yearsFactor(0), 1))
  assert.ok(closeTo(yearsFactor(3), 1.06))
  assert.ok(closeTo(yearsFactor(7.5), 1.15))
  assert.ok(closeTo(yearsFactor(10), 1.15))
  assert.ok(closeTo(yearsFactor(100), 1.15))
  assert.equal(yearsBonusPercent(3), 6)
  assert.equal(yearsBonusPercent(10), 15)
  assert.equal(yearsBonusPercent(100), 15)
  assert.equal(parseYears('3年'), 3)
  assert.equal(parseYears('工龄 4 年'), 4)
  assert.equal(parseYears('abc'), 0)
  assert.equal(parseYears(-2), 0)
})

test('区间金额四舍五入到 100 元', () => {
  assert.equal(roundToHundred(8630.52), 8600)
  assert.equal(roundToHundred(10385.88), 10400)
  assert.equal(roundToHundred(149), 100)
  assert.equal(roundToHundred(150), 200)
  assert.equal(roundToHundred(Number.NaN), 0)
})

test('默认口径下区间与理由包含全部要素', () => {
  const suggestion = buildSuggestion({
    name: '张三',
    position: '销售',
    years: 3,
    grade: 'A',
    salary: 9500,
    city: '杭州',
    industry: '制造',
  })

  assert.equal(suggestion.low, 8600)
  assert.equal(suggestion.high, 10400)
  assert.equal(suggestion.verdict.code, 'within')
  assert.match(suggestion.line, /^张三 \| 9,500元 \| 8,600–10,400元 \| /)
  assert.match(suggestion.reason, /岗位中位数 6,000元\/月/)
  assert.match(suggestion.reason, /杭州\/新一线×1\.15/)
  assert.match(suggestion.reason, /制造×1\.00/)
  assert.match(suggestion.reason, /工龄 3 年 \+6%/)
  assert.match(suggestion.reason, /绩效 A（P65–P85）/)
  assert.match(suggestion.reason, /在区间内，可按绩效微调/)
})

test('低薪、区间内、高薪三种理由', () => {
  const base = {
    name: '员工',
    position: '销售',
    years: 3,
    grade: 'A',
    city: '杭州',
    industry: '制造',
  }
  const low = buildSuggestion({ ...base, salary: 7500 })
  assert.equal(low.verdict.code, 'low')
  assert.match(low.reason, /低于区间下限 10% 以上，明显偏低，存在留人风险/)

  const within = buildSuggestion({ ...base, salary: 9500 })
  assert.equal(within.verdict.code, 'within')
  assert.match(within.reason, /在区间内，可按绩效微调/)

  const high = buildSuggestion({ ...base, salary: 12000 })
  assert.equal(high.verdict.code, 'high')
  assert.match(high.reason, /高于区间上限 10% 以上，高于区间，建议冻结调薪或调整岗位/)
})

test('未知绩效等级在理由中提示并按 B 计算', () => {
  const suggestion = buildSuggestion({
    name: '赵六',
    position: '客服',
    years: 0,
    grade: 'Z',
    salary: 6000,
    city: '成都',
    industry: '零售',
  })
  assert.equal(suggestion.grade.code, 'B')
  assert.match(suggestion.reason, /绩效等级「Z」未识别，按 B 处理/)
  assert.match(suggestion.reason, /绩效 B（P35–P60）/)
})

test('config 可覆盖岗位、城市、行业、等级与 spread', () => {
  const reference = resolveReference({
    positionBase: { 销售: 10000 },
    cityFactors: { 二线: 1.1 },
    industryFactors: { 制造: 2 },
    gradeBands: { B: [50, 50] },
    spread: 0,
  })
  const suggestion = buildSuggestion(
    { name: '钱七', position: '销售', years: 0, grade: 'B', salary: 22000, city: '二线', industry: '制造' },
    { reference },
  )
  assert.equal(suggestion.low, 22000)
  assert.equal(suggestion.high, 22000)
  assert.equal(suggestion.verdict.code, 'within')
  assert.match(suggestion.reason, /岗位中位数 10,000元\/月/)
  assert.match(suggestion.reason, /二线×1\.10/)
  assert.match(suggestion.reason, /制造×2\.00/)
})

test('报告末尾始终包含两句免责声明（含空清单）', () => {
  const report = buildSuggestReport({ allEmployees: () => [] }, { config: {} })
  assert.match(report.text, /暂无员工数据/)
  assert.ok(report.text.includes(DISCLAIMERS[0]))
  assert.ok(report.text.includes(DISCLAIMERS[1]))
  assert.ok(report.text.trimEnd().endsWith(DISCLAIMERS[1]))

  const populated = buildSuggestReport(
    {
      allEmployees: () => [
        { name: '张三', position: '销售', years: 3, grade: 'A', salary: 9500, city: '杭州', industry: '制造' },
      ],
    },
    { config: { defaultCity: '杭州', defaultIndustry: '制造' } },
  )
  assert.ok(populated.text.includes(DISCLAIMERS[0]))
  assert.ok(populated.text.includes(DISCLAIMERS[1]))
  assert.match(populated.text, /杭州（新一线×1\.15）/)
  assert.equal(populated.counts.within, 1)
})

test('CSV 与手工格式解析员工', () => {
  const csv = [
    '姓名,岗位,工龄,绩效,当前薪资,城市,行业',
    '张三,销售,3,A,"9,500",杭州,制造',
    '李四,客服,1,B+,6000,成都,零售',
  ].join('\n')
  const rows = parseEmployeesFromText(csv)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].name, '张三')
  assert.equal(rows[0].salary, 9500)
  assert.equal(rows[0].city, '杭州')
  assert.equal(rows[1].grade, 'B+')

  const english = 'name,position,years,grade,salary,city,industry\n王五,工程师,8,S,20000,北京,互联网\n'
  const englishRows = parseEmployeesFromText(english)
  assert.equal(englishRows[0].name, '王五')
  assert.equal(englishRows[0].salary, 20000)
  assert.equal(englishRows[0].industry, '互联网')

  const manual = '赵六|出纳|2|C|5200|西安|建筑\n孙七｜行政｜5｜S｜8800｜佛山｜教育'
  const manualRows = parseEmployeesFromText(manual)
  assert.equal(manualRows.length, 2)
  assert.equal(manualRows[0].name, '赵六')
  assert.equal(manualRows[0].salary, 5200)
  assert.equal(manualRows[1].name, '孙七')
  assert.equal(manualRows[1].city, '佛山')
})

test('默认表常量未被解析过程污染', () => {
  resolveGrade('X')
  resolveCity('某某县')
  resolveIndustry('未知行业')
  assert.equal(DEFAULT_GRADE_BANDS.B[0], 35)
  assert.equal(DEFAULT_CITY_FACTORS['其他'], 0.75)
  assert.equal(DEFAULT_INDUSTRY_FACTORS['其他'], 1)
})
