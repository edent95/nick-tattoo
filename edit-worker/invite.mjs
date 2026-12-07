#!/usr/bin/env node
// 給 /edit 開帳號 / 重設密碼:產生一次性連結,對方打開後自己設密碼(密碼不經過任何人)。
// 用法:node edit-worker/invite.mjs <帳號> "<顯示的名字>" [admin|editor]
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [username, name, role = 'editor'] = process.argv.slice(2);
if (!/^[a-z0-9._-]{3,30}$/.test(username || '') || !name || !['admin', 'editor'].includes(role)) {
  console.error('用法:node edit-worker/invite.mjs <帳號(小寫英文)> "<顯示的名字>" [admin|editor]');
  process.exit(1);
}
const token = randomBytes(24).toString('base64url');
const dir = path.dirname(fileURLToPath(import.meta.url));
execFileSync('npx', ['-y', 'wrangler@4', 'kv', 'key', 'put', '--binding', 'KV', '--remote', '--ttl', String(7 * 86400),
  `invite:${token}`, JSON.stringify({ username, name, role })], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`✓ ${name}(${username},${role})的設定密碼連結,7 天內有效、只能用一次:`);
console.log(`  https://nick.tattoo/edit/#/invite/${token}`);
