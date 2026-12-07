/**
 * 内置轻量分位参考表与口径解析。
 * 数值只用于给出「量级参考」，不是市场薪酬数据，也不用于薪酬公平性审计。
 */

export const DISCLAIMERS = Object.freeze([
  '本建议基于简化分位模型，不构成薪酬公平性审计。',
  '参考建议，不构成专业意见，最终决策由企业主/财务/法务确认。',
])

export const DEFAULT_SPREAD = 0.012

/** 岗位月薪中位数，基准为「二线城市 × 制造行业」。 */
export const DEFAULT_POSITION_BASE = Object.freeze({
  销售: 6000,
  客服: 5000,
  运营: 7000,
  行政: 5000,
  人事: 6000,
  会计: 6500,
  出纳: 5500,
  仓库管理员: 5000,
  司机: 6000,
  采购: 6500,
  生产主管: 9000,
  质检: 5500,
  技术员: 6500,
  工程师: 10000,
  设计师: 9000,
  店长: 7000,
  厨师: 6500,
  保安: 4000,
  保洁: 3500,
  普工: 4800,
  其他: 5500,
})

export const DEFAULT_CITY_FACTORS = Object.freeze({
  一线: 1.35,
  新一线: 1.15,
  二线: 1.0,
  三线: 0.85,
  其他: 0.75,
})

export const DEFAULT_INDUSTRY_FACTORS = Object.freeze({
  制造: 1.0,
  零售: 0.92,
  餐饮: 0.88,
  建筑: 1.05,
  物流: 0.95,
  互联网: 1.2,
  专业服务: 1.1,
  教育: 0.95,
  医疗: 1.05,
  其他: 1.0,
})

export const DEFAULT_GRADE_BANDS = Object.freeze({
  S: Object.freeze([80, 95]),
  A: Object.freeze([65, 85]),
  'B+': Object.freeze([50, 70]),
  B: Object.freeze([35, 60]),
  C: Object.freeze([20, 40]),
  D: Object.freeze([5, 20]),
})

const FIRST_TIER = ['北京', '上海', '深圳', '广州']
const NEW_FIRST_TIER = [
  '杭州', '成都', '武汉', '南京', '苏州', '西安', '重庆', '长沙',
  '天津', '郑州', '东莞', '宁波', '青岛', '合肥', '佛山',
]
const SECOND_TIER = [
  '厦门', '福州', '济南', '大连', '昆明', '沈阳', '哈尔滨', '长春',
  '石家庄', '太原', '南宁', '贵阳', '南昌', '温州', '无锡', '常州',
  '珠海', '中山', '惠州', '台州', '金华', '绍兴', '嘉兴', '泉州',
  '烟台', '潍坊', '徐州', '扬州', '盐城', '泰州', '洛阳', '襄阳',
  '宜昌', '芜湖', '唐山', '保定', '廊坊', '兰州', '乌鲁木齐', '呼和浩特',
  '海口', '汕头', '江门', '湛江', '淄博', '威海', '济宁', '临沂',
  '新乡', '南阳',
]
const THIRD_TIER = [
  '绵阳', '德阳', '宜宾', '泸州', '遵义', '柳州', '桂林', '湘潭',
  '株洲', '黄石', '十堰', '荆门', '孝感', '荆州', '黄冈', '咸宁',
  '大同', '长治', '临汾', '运城', '包头', '鄂尔多斯', '赤峰', '鞍山',
  '抚顺', '本溪', '丹东', '锦州', '营口', '吉林', '四平', '通化',
  '齐齐哈尔', '牡丹江', '大庆', '佳木斯', '秦皇岛', '邯郸', '邢台', '沧州',
  '承德', '张家口', '衡水', '晋城', '晋中', '忻州', '吕梁', '阳泉',
  '舟山', '衢州', '丽水', '湖州', '安庆', '蚌埠', '阜阳', '宿州',
  '六安', '亳州', '滁州', '马鞍山', '莆田', '三明', '南平', '龙岩',
  '宁德', '景德镇', '萍乡', '九江', '新余', '鹰潭', '赣州', '吉安',
  '宜春', '抚州', '上饶', '东营', '泰安', '日照', '德州', '聊城',
  '滨州', '菏泽', '枣庄', '开封', '平顶山', '安阳', '鹤壁', '焦作',
  '濮阳', '许昌', '漯河', '三门峡', '商丘', '信阳', '周口', '驻马店',
]

function buildCityTiers() {
  const map = {}
  const groups = [
    ['一线', FIRST_TIER],
    ['新一线', NEW_FIRST_TIER],
    ['二线', SECOND_TIER],
    ['三线', THIRD_TIER],
  ]
  for (const [tier, cities] of groups) {
    for (const city of cities) {
      if (!map[city]) map[city] = tier
    }
  }
  return map
}

export const CITY_TIERS = Object.freeze(buildCityTiers())

const POSITION_ALIASES = {
  业务员: '销售',
  销售员: '销售',
  销售代表: '销售',
  客户经理: '销售',
  客服专员: '客服',
  运营专员: '运营',
  行政专员: '行政',
  人事专员: '人事',
  HR: '人事',
  财务: '会计',
  出纳员: '出纳',
  仓管: '仓库管理员',
  仓库: '仓库管理员',
  库管: '仓库管理员',
  驾驶员: '司机',
  采购员: '采购',
  车间主管: '生产主管',
  品检: '质检',
  质量检验: '质检',
  研发工程师: '工程师',
  平面设计: '设计师',
  厨师长: '厨师',
  保安员: '保安',
  保洁员: '保洁',
  操作工: '普工',
  工人: '普工',
}

const INDUSTRY_ALIASES = {
  制造业: '制造',
  工厂: '制造',
  生产: '制造',
  零售业: '零售',
  门店: '零售',
  商超: '零售',
  餐饮业: '餐饮',
  饭店: '餐饮',
  建筑业: '建筑',
  工程: '建筑',
  施工: '建筑',
  物流业: '物流',
  运输: '物流',
  快递: '物流',
  仓储: '物流',
  IT: '互联网',
  it: '互联网',
  软件: '互联网',
  电商: '互联网',
  咨询: '专业服务',
  律师: '专业服务',
  培训: '教育',
  学校: '教育',
  医院: '医疗',
  医药: '医疗',
}

function cleanText(value) {
  return String(value ?? '').replace(/\u3000/g, ' ').trim()
}

export function cleanCityName(value) {
  return cleanText(value).replace(/城市$/, '').replace(/市$/, '').replace(/\s+/g, '')
}

function cleanPositionName(value) {
  return cleanText(value).replace(/\s+/g, '').replace(/岗位$/, '')
}

function cleanIndustryName(value) {
  return cleanText(value).replace(/\s+/g, '').replace(/行业$/, '')
}

/** 返回命中的城市档位名，未收录返回 null。 */
export function matchCity(input, factors = DEFAULT_CITY_FACTORS) {
  const cleaned = cleanCityName(input)
  if (!cleaned) return null
  if (Object.hasOwn(factors, cleaned)) return cleaned
  const tier = CITY_TIERS[cleaned]
  if (tier && Object.hasOwn(factors, tier)) return tier
  return null
}

export function resolveCity(input, factors = DEFAULT_CITY_FACTORS) {
  const raw = cleanText(input)
  if (!raw) {
    return { name: '', tier: '二线', factor: Number(factors['二线'] ?? 1), note: '未提供城市，按二线基准' }
  }
  const tier = matchCity(raw, factors)
  if (tier) return { name: cleanCityName(raw), tier, factor: Number(factors[tier]), note: '' }
  return { name: raw, tier: '其他', factor: Number(factors['其他'] ?? 0.75), note: `城市「${raw}」未收录，按其他档` }
}

export function resolvePosition(input, bases = DEFAULT_POSITION_BASE) {
  const raw = cleanText(input)
  if (!raw) return { name: '其他', base: Number(bases['其他'] ?? 5500), note: '未提供岗位，按其他处理' }
  const cleaned = cleanPositionName(raw)
  let key = ''
  if (Object.hasOwn(bases, cleaned)) key = cleaned
  else if (POSITION_ALIASES[cleaned] && Object.hasOwn(bases, POSITION_ALIASES[cleaned])) key = POSITION_ALIASES[cleaned]
  if (key) return { name: key, base: Number(bases[key]), note: '' }
  const fuzzy = Object.keys(bases).find((candidate) => candidate !== '其他' && cleaned.includes(candidate))
  if (fuzzy) return { name: fuzzy, base: Number(bases[fuzzy]), note: '' }
  return { name: '其他', base: Number(bases['其他'] ?? 5500), note: `岗位「${raw}」未收录，按其他处理` }
}

/** 返回命中的行业名，未收录返回 null。 */
export function matchIndustry(input, factors = DEFAULT_INDUSTRY_FACTORS) {
  const cleaned = cleanIndustryName(input)
  if (!cleaned) return null
  if (Object.hasOwn(factors, cleaned)) return cleaned
  const alias = INDUSTRY_ALIASES[cleaned]
  if (alias && Object.hasOwn(factors, alias)) return alias
  const fuzzy = Object.keys(factors).find((candidate) => candidate !== '其他' && cleaned.includes(candidate))
  return fuzzy ?? null
}

export function resolveIndustry(input, factors = DEFAULT_INDUSTRY_FACTORS) {
  const raw = cleanText(input)
  if (!raw) return { name: '其他', factor: Number(factors['其他'] ?? 1), note: '未提供行业，按其他处理' }
  const key = matchIndustry(raw, factors)
  if (key) return { name: key, factor: Number(factors[key]), note: '' }
  return { name: '其他', factor: Number(factors['其他'] ?? 1), note: `行业「${raw}」未收录，按其他处理` }
}

function normalizeBand(value, fallback) {
  let low
  let high
  if (Array.isArray(value)) {
    low = Number(value[0])
    high = Number(value[1])
  } else if (value && typeof value === 'object') {
    low = Number(value.low)
    high = Number(value.high)
  }
  if (!Number.isFinite(low) || !Number.isFinite(high) || low > high) return [fallback[0], fallback[1]]
  return [Math.max(0, low), Math.min(100, high)]
}

function makeGrade(code, band, note) {
  const [low, high] = band
  return { code, low, high, label: `${code}（P${low}–P${high}）`, note }
}

export function resolveGrade(input, bands = DEFAULT_GRADE_BANDS) {
  const fallback = normalizeBand(bands.B ?? DEFAULT_GRADE_BANDS.B, [35, 60])
  const raw = cleanText(input)
  if (!raw) return makeGrade('B', fallback, '未提供绩效等级，按 B 处理')
  const cleaned = raw.replace(/＋/g, '+').replace(/\s+/g, '').replace(/级$/, '').toUpperCase()
  const key = Object.keys(bands).find((candidate) => String(candidate).toUpperCase() === cleaned)
  if (!key) return makeGrade('B', fallback, `绩效等级「${raw}」未识别，按 B 处理`)
  return makeGrade(key, normalizeBand(bands[key], fallback), '')
}

export function parseYears(input) {
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? input : 0
  const raw = cleanText(input).replace(/工龄|司龄/g, '').replace(/年/g, '')
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function yearsFactor(input) {
  return 1 + Math.min(parseYears(input) * 0.02, 0.15)
}

export function yearsBonusPercent(input) {
  return Math.min(parseYears(input) * 2, 15)
}

export function resolveReference(config = {}) {
  const overrides = config && typeof config === 'object' ? config : {}
  const positionBase = {
    ...DEFAULT_POSITION_BASE,
    ...(overrides.positionBase && typeof overrides.positionBase === 'object' ? overrides.positionBase : {}),
  }
  const cityFactors = {
    ...DEFAULT_CITY_FACTORS,
    ...(overrides.cityFactors && typeof overrides.cityFactors === 'object' ? overrides.cityFactors : {}),
  }
  const industryFactors = {
    ...DEFAULT_INDUSTRY_FACTORS,
    ...(overrides.industryFactors && typeof overrides.industryFactors === 'object' ? overrides.industryFactors : {}),
  }
  const gradeBands = {
    ...DEFAULT_GRADE_BANDS,
    ...(overrides.gradeBands && typeof overrides.gradeBands === 'object' ? overrides.gradeBands : {}),
  }
  const spreadValue = Number(overrides.spread)
  const spread = Number.isFinite(spreadValue) && spreadValue > 0 ? spreadValue : DEFAULT_SPREAD
  return { positionBase, cityFactors, industryFactors, gradeBands, spread }
}
