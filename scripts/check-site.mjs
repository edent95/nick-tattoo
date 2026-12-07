#!/usr/bin/env node
// PR 检查:这个站没有构建步骤,能静默坏掉的只有「引用的文件不存在」和「域名绑定被动了」。零依赖。
import fs from 'node:fs'

const problems = []
const html = fs.readFileSync('index.html', 'utf8')

// 1. index.html 里写死的本地文件都在
const refs = new Set([...html.matchAll(/(?:src|href)="((?!https?:|#|mailto:|tel:|data:)[^"$]+)"/g)].map((m) => m[1]))
for (const r of refs) if (!fs.existsSync(r)) problems.push(`index.html 引用的 ${r} 不存在`)

// 2. content.json(後台 /edit 寫的那份):格式、圖片都在、中英都有、英文裡沒有中文
const CJK = /[㐀-鿿]/
let c
try { c = JSON.parse(fs.readFileSync('content.json', 'utf8')) } catch (e) { problems.push(`content.json 讀不了:${e.message}`) }
if (c) {
  const img = (where, src) => {
    if (typeof src !== 'string' || !/^\/assets\/[\w./-]+\.(jpe?g|png|webp)$/.test(src)) problems.push(`${where} 的圖片路徑不對:${src}`)
    else if (!fs.existsSync(src.slice(1))) problems.push(`${where} 的圖片 ${src} 不存在`)
  }
  const ids = new Set()
  const uniq = (where, id) => { if (typeof id !== 'string' || !id || ids.has(id)) problems.push(`${where} 的 id 重複或空的:${id}`); ids.add(id) }
  if (!Array.isArray(c.flashes)) problems.push('content.json 沒有 flashes')
  else c.flashes.forEach((f, i) => {
    uniq(`flashes[${i}]`, f.id); img(`flashes[${i}]`, f.src)
    if (!['available', 'claimed', 'hidden'].includes(f.status)) problems.push(`flashes[${i}] 的狀態不對:${f.status}`)
  })
  if (!Array.isArray(c.work)) problems.push('content.json 沒有 work')
  else c.work.forEach((w, i) => {
    uniq(`work[${i}]`, w.id); img(`work[${i}]`, w.src)
    if (typeof w.title !== 'string' || !w.title.trim()) problems.push(`work[${i}] 沒有標題`)
    if (typeof w.hidden !== 'boolean') problems.push(`work[${i}] 的 hidden 不是 true / false`)
  })
  for (const k of ['hero', 'about', 'book', 'place']) {
    const t = c.text?.[k]
    if (!t?.zh?.trim() || !t?.en?.trim()) problems.push(`text.${k} 中英要都有`)
    else if (CJK.test(t.en)) problems.push(`text.${k} 的英文裡有中文`)
  }
  const k = c.contact
  if (!k || typeof k !== 'object') problems.push('content.json 沒有 contact')
  else {
    if (k.whatsapp && !/^\d{8,15}$/.test(k.whatsapp)) problems.push(`WhatsApp 號碼格式不對(只放數字、含國碼):${k.whatsapp}`)
    if (k.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k.email)) problems.push(`Email 格式不對:${k.email}`)
    if (!/^[A-Za-z0-9._]{1,30}$/.test(k.instagram || '')) problems.push(`Instagram 帳號格式不對:${k.instagram}`)
    if (!k.area?.trim() || k.area.length > 60 || CJK.test(k.area)) problems.push('地區要寫、英文、60 字以內')
  }
  const n = c.notice
  if (!n || typeof n.on !== 'boolean') problems.push('notice 格式不對')
  else {
    if (n.on && (!n.zh?.trim() || !n.en?.trim())) problems.push('公告開著,但中英文沒寫齊')
    if (n.en && CJK.test(n.en)) problems.push('公告的英文裡有中文')
    if (n.until && !/^\d{4}-\d\d-\d\d$/.test(n.until)) problems.push(`公告的撤下日期格式不對:${n.until}`)
  }
}

// 4. 两种语言成对:只写一种,另一种语言下那里是空的
const zh = (html.match(/ lang="zh-Hant"/g) || []).length - 1 // 减去 <html lang>
const en = (html.match(/ lang="en"/g) || []).length
if (zh !== en) problems.push(`中文块 ${zh} 个、英文块 ${en} 个,不成对`)

// 5. 域名绑定
if (fs.readFileSync('CNAME', 'utf8').trim() !== 'nick.tattoo') problems.push('CNAME 不是 nick.tattoo')

// 6. 工作文件不发布到 nick.tattoo:_config.yml 的 exclude 必须列着它们(2026-12-07 这份文件被写空过,日志上了线)
const cfg = fs.readFileSync('_config.yml', 'utf8')
for (const f of ['log.md', 'logs', 'AGENTS.md', 'scripts', 'package.json', 'edit-worker']) {
  if (!new RegExp(`^\\s+- ${f.replace('.', '\\.')}\\s*$`, 'm').test(cfg)) problems.push(`_config.yml 的 exclude 里没有 ${f},它会被发布到 nick.tattoo`)
}

if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join('\n')); process.exit(1) }
console.log(`✓ ${refs.size} 个本地引用、content.json(Flash ${c.flashes.length} 张、作品 ${c.work.length} 张、文字、公告)、双语成对、CNAME 都对`)
