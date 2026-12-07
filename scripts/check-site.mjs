#!/usr/bin/env node
// PR 检查:这个站没有构建步骤,能静默坏掉的只有「引用的文件不存在」和「域名绑定被动了」。零依赖。
import fs from 'node:fs'

const problems = []
const html = fs.readFileSync('index.html', 'utf8')

// 1. index.html 里写死的本地文件都在
const refs = new Set([...html.matchAll(/(?:src|href)="((?!https?:|#|mailto:|tel:|data:)[^"$]+)"/g)].map((m) => m[1]))
for (const r of refs) if (!fs.existsSync(r)) problems.push(`index.html 引用的 ${r} 不存在`)

// 2. 作品图:WORK 数组里的每个名字都有对应的 jpg
const work = html.match(/const WORK=\[([\s\S]*?)\];/)
if (!work) problems.push('找不到 WORK 数组')
else for (const m of work[1].matchAll(/\['([^']+)'/g)) {
  if (!fs.existsSync(`assets/work/${m[1]}.jpg`)) problems.push(`作品图 assets/work/${m[1]}.jpg 不存在`)
}

// 3. Flash 图稿:数组长度、文件、页面上写的张数三处一致
const flash = html.match(/const FLASH=Array\.from\(\{length:(\d+)\}/)
if (!flash) problems.push('找不到 FLASH 数组')
else {
  const n = Number(flash[1])
  for (let i = 1; i <= n; i++) {
    const f = `assets/flash/sheet-${String(i).padStart(2, '0')}.jpg`
    if (!fs.existsSync(f)) problems.push(`Flash 图稿 ${f} 不存在`)
  }
  const onDisk = fs.readdirSync('assets/flash').filter((f) => /^sheet-\d+\.jpg$/.test(f)).length
  if (onDisk !== n) problems.push(`assets/flash 里有 ${onDisk} 张图稿,FLASH 数组写的是 ${n}`)
  if (!html.includes(`${n} sheets`)) problems.push(`页面文字里的张数不是「${n} sheets」`)
}

// 4. 两种语言成对:只写一种,另一种语言下那里是空的
const zh = (html.match(/ lang="zh-Hant"/g) || []).length - 1 // 减去 <html lang>
const en = (html.match(/ lang="en"/g) || []).length
if (zh !== en) problems.push(`中文块 ${zh} 个、英文块 ${en} 个,不成对`)

// 5. 域名绑定
if (fs.readFileSync('CNAME', 'utf8').trim() !== 'nick.tattoo') problems.push('CNAME 不是 nick.tattoo')

// 6. 工作文件不发布到 nick.tattoo:_config.yml 的 exclude 必须列着它们(2026-12-07 这份文件被写空过,日志上了线)
const cfg = fs.readFileSync('_config.yml', 'utf8')
for (const f of ['log.md', 'logs', 'AGENTS.md', 'scripts', 'package.json']) {
  if (!new RegExp(`^\\s+- ${f.replace('.', '\\.')}\\s*$`, 'm').test(cfg)) problems.push(`_config.yml 的 exclude 里没有 ${f},它会被发布到 nick.tattoo`)
}

if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join('\n')); process.exit(1) }
console.log(`✓ ${refs.size} 个本地引用、作品图、Flash 图稿、双语成对、CNAME 都对`)
