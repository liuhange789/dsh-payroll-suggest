import { formatMoneyPlain } from '../core/money.js'
import { importHelp, readImportSource } from '../core/importer.js'
import { resolveDataDir } from '../core/paths.js'
import { matchCity, matchIndustry, resolveReference } from '../core/reference.js'
import { EmployeeStore } from '../core/store.js'
import { buildSuggestReport, formatEmployeeList } from '../core/suggest.js'

export const name = 'dsh-payroll-suggest'
export const inject = ['tools', 'commands']

function tool(ctx, definition) {
  return ctx.tools.register({
    name: definition.name,
    description: definition.description,
    parameters: definition.parameters,
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value ?? '') }],
    },
    async execute(args, exec) {
      return definition.execute(args ?? {}, exec)
    },
  })
}

function command(ctx, definition) {
  if (!ctx.commands || typeof ctx.commands.register !== 'function') return () => {}
  return ctx.commands.register({
    name: definition.name,
    description: definition.description,
    input: definition.input ? { hint: definition.input } : undefined,
    async handler(invocation) {
      try {
        const text = await definition.handler(String(invocation?.rawInput ?? ''), invocation)
        return { kind: 'success', text }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })
}

function workspaceOf(invocation) {
  return invocation?.agent?.workspace?.path ?? invocation?.agent?.cwd ?? process.cwd()
}

/** [城市] [行业] 位置不限，能识别的城市/行业优先，其余作为未识别参数。 */
function parseOverrides(rawInput, reference) {
  const tokens = String(rawInput ?? '').trim().split(/\s+/).filter(Boolean)
  let city = ''
  let industry = ''
  const ignored = []
  for (const token of tokens) {
    if (!city && matchCity(token, reference.cityFactors)) {
      city = token
      continue
    }
    if (!industry && matchIndustry(token, reference.industryFactors)) {
      industry = token
      continue
    }
    ignored.push(token)
  }
  return { city, industry, ignored }
}

export function apply(ctx, config = {}) {
  const dataDir = resolveDataDir('dsh-payroll-suggest', config.dataDir)
  const reference = resolveReference(config)
  const store = new EmployeeStore(dataDir)
  const ready = store.load().catch((error) => {
    ctx.log?.('error', `payroll-suggest 读取数据失败：${error.message}`)
    return store
  })
  const disposers = []

  const importSource = async (source, baseDir) => {
    await ready
    const { records, sourceType, file } = await readImportSource(source, baseDir)
    if (records.length === 0) throw new Error('没有解析到任何员工记录。' + importHelp())
    const result = await store.upsertEmployees(records)
    if (result.added + result.updated === 0) {
      const reason = result.skipped[0]?.reason ?? '没有可导入的员工行'
      throw new Error(`没有导入任何员工：${reason}。请检查姓名和当前薪资。`)
    }
    const total = records.reduce((sum, record) => {
      const value = Number(record.salary)
      return Number.isFinite(value) && value > 0 ? sum + value : sum
    }, 0)
    const lines = [
      `已导入 ${result.added + result.updated} 名员工（新增 ${result.added}，更新 ${result.updated}），本次月薪合计 ${formatMoneyPlain(total)}元。`,
    ]
    if (file) lines.push(`来源文件：${file}`)
    if (sourceType === 'inline') lines.push('来源：手工录入')
    if (result.skipped.length) {
      lines.push(`跳过 ${result.skipped.length} 行：`)
      for (const skipped of result.skipped.slice(0, 8)) {
        lines.push(`- ${skipped.reason}：${JSON.stringify(skipped.row).slice(0, 160)}`)
      }
    }
    lines.push('下一步：/payroll-suggest 生成调薪区间建议。')
    return lines.join('\n')
  }

  const suggest = async (rawInput) => {
    await ready
    const overrides = parseOverrides(rawInput, reference)
    return buildSuggestReport(store, {
      config,
      reference,
      city: overrides.city,
      industry: overrides.industry,
      ignored: overrides.ignored,
    })
  }

  disposers.push(command(ctx, {
    name: 'payroll-import',
    description: '导入员工信息（CSV 文件路径，或「姓名|岗位|工龄|绩效|薪资|城市|行业」手工录入）',
    input: 'CSV 路径或 姓名|岗位|工龄|绩效|薪资|城市|行业',
    handler: async (rawInput, invocation) => {
      if (!rawInput.trim()) return importHelp()
      return importSource(rawInput, workspaceOf(invocation))
    },
  }))

  disposers.push(command(ctx, {
    name: 'payroll-suggest',
    description: '按岗位、城市、行业、工龄和绩效生成调薪区间建议',
    input: '[城市] [行业]',
    handler: async (rawInput) => {
      const report = await suggest(rawInput)
      return report.text
    },
  }))

  disposers.push(command(ctx, {
    name: 'payroll-list',
    description: '列出已导入的员工清单',
    handler: async () => {
      await ready
      return formatEmployeeList(store)
    },
  }))

  if (ctx.tools && typeof ctx.tools.register === 'function') {
    disposers.push(tool(ctx, {
      name: 'payroll_import',
      description: '导入员工信息。source 可以是 CSV 文件绝对路径，或「姓名|岗位|工龄|绩效|薪资|城市|行业」多行文本。用于后续生成调薪区间建议，不执行任何薪资变更。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          source: { type: 'string', description: 'CSV 文件路径或手工录入文本' },
        },
        required: ['source'],
      },
      async execute(args, exec) {
        return importSource(String(args.source ?? ''), exec?.agent?.workspace?.path ?? process.cwd())
      },
    }))

    disposers.push(tool(ctx, {
      name: 'payroll_suggest',
      description: '按内置轻量分位参考表生成调薪区间建议：岗位中位数 × 城市系数 × 行业系数，再按绩效分位与工龄加成换算，输出「姓名 | 当前薪资 | 建议区间 | 建议理由」。只给参考，不执行任何变更。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          city: { type: 'string', description: '可选，覆盖默认城市，例如 北京 / 杭州 / 二线' },
          industry: { type: 'string', description: '可选，覆盖默认行业，例如 制造 / 零售 / 互联网' },
        },
      },
      async execute(args) {
        await ready
        const report = buildSuggestReport(store, {
          config,
          reference,
          city: args.city ?? '',
          industry: args.industry ?? '',
        })
        return report.text
      },
    }))
  }

  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // 释放是尽力而为。
      }
    }
  }
}
