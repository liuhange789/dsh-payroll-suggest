import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply, inject, name } from '../src/index.js'
import { DISCLAIMERS } from '../src/core/reference.js'

function mockCtx() {
  const commands = new Map()
  const tools = new Map()
  return {
    commands,
    tools,
    log() {},
    commandsApi: {
      register(definition) {
        commands.set(definition.name, definition)
        return () => commands.delete(definition.name)
      },
    },
    toolsApi: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
}

test('插件暴露 DSH 契约', () => {
  assert.equal(name, 'dsh-payroll-suggest')
  assert.deepEqual([...inject], ['tools', 'commands'])
})

test('注册命令与工具，并真实执行导入、建议、清单', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'payroll-suggest-host-'))
  try {
    const state = mockCtx()
    const ctx = { ...state, commands: state.commandsApi, tools: state.toolsApi }
    const dispose = apply(ctx, { dataDir: dir, defaultCity: '杭州', defaultIndustry: '制造' })

    assert.ok(state.commands.has('payroll-import'))
    assert.ok(state.commands.has('payroll-suggest'))
    assert.ok(state.commands.has('payroll-list'))
    assert.ok(state.tools.has('payroll_import'))
    assert.ok(state.tools.has('payroll_suggest'))

    const imported = await state.commands.get('payroll-import').handler({
      rawInput: '张三|销售|3|A|9500',
      agent: { workspace: { path: dir } },
    })
    assert.equal(imported.kind, 'success')
    assert.match(imported.text, /新增 1/)
    assert.match(imported.text, /手工录入/)

    const suggested = await state.commands.get('payroll-suggest').handler({ rawInput: '' })
    assert.equal(suggested.kind, 'success')
    assert.match(suggested.text, /张三 \| 9,500元 \| 8,600–10,400元 \|/)
    assert.match(suggested.text, /杭州（新一线×1\.15）/)
    assert.match(suggested.text, /制造×1\.00/)
    assert.match(suggested.text, /可按绩效微调/)
    assert.ok(suggested.text.includes(DISCLAIMERS[0]))
    assert.ok(suggested.text.includes(DISCLAIMERS[1]))

    const overridden = await state.commands.get('payroll-suggest').handler({ rawInput: '北京 互联网' })
    assert.equal(overridden.kind, 'success')
    assert.match(overridden.text, /北京（一线×1\.35）/)
    assert.match(overridden.text, /互联网×1\.20/)
    assert.match(overridden.text, /12,200–14,600元/)
    assert.ok(overridden.text.includes(DISCLAIMERS[0]))

    const csvFile = path.join(dir, 'employees.csv')
    await writeFile(
      csvFile,
      '姓名,岗位,工龄,绩效,当前薪资,城市,行业\n李四,客服,1,B+,6000,成都,零售\n',
      'utf8',
    )
    const csvImported = await state.tools.get('payroll_import').execute(
      { source: csvFile },
      { agent: { workspace: { path: dir } } },
    )
    assert.match(csvImported, /新增 1/)
    assert.match(csvImported, /来源文件/)

    const toolReport = await state.tools.get('payroll_suggest').execute({ city: '北京', industry: '互联网' }, {})
    assert.match(toolReport, /李四/)
    assert.match(toolReport, /5,400–6,700元/)
    assert.ok(toolReport.includes(DISCLAIMERS[0]))
    assert.ok(toolReport.includes(DISCLAIMERS[1]))

    const listed = await state.commands.get('payroll-list').handler({})
    assert.equal(listed.kind, 'success')
    assert.match(listed.text, /员工清单 · 共 2 人/)
    assert.match(listed.text, /李四/)

    assert.equal(typeof dispose, 'function')
    dispose()
    assert.equal(state.commands.size, 0)
    assert.equal(state.tools.size, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('无参数导入返回格式说明', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'payroll-suggest-host-'))
  try {
    const state = mockCtx()
    const ctx = { ...state, commands: state.commandsApi, tools: state.toolsApi }
    apply(ctx, { dataDir: dir })
    const result = await state.commands.get('payroll-import').handler({ rawInput: '' })
    assert.equal(result.kind, 'success')
    assert.match(result.text, /员工导入格式/)
    assert.match(result.text, /至少需要姓名和当前薪资/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
