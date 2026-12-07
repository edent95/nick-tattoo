// Nick Tattoo 後台 /edit 的服務端(Cloudflare Worker「nick-edit」)
// 登入(帳號密碼,KV 存 PBKDF2 雜湊)、讀內容、翻譯(Workers AI,不用 key)、上傳照片、發布(一次提交寫進 GitHub main)、查上線進度。
// 密鑰都在 Worker secrets:GITHUB_TOKEN(細粒度 PAT,只有 edent95/nick-tattoo 的 Contents 讀寫 + Actions 讀)、SESSION_SECRET。
// 仓库是公开的:这里不写任何密钥。部署:cd edit-worker && npx -y wrangler@4 deploy(不在 CI 里)。

const REPO = 'edent95/nick-tattoo';
const BRANCH = 'main';
const ALLOWED_ORIGINS = ['https://nick.tattoo', 'https://www.nick.tattoo'];
const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const SESSION_DAYS = 60;
const PBKDF2_ITER = 100000;
const TRANSLATE_PER_DAY = 100;
const AI_MODEL = '@cf/aisingapore/gemma-sea-lion-v4-27b-it';
const CJK = /[㐀-鿿]/;
const MARK = '在 /edit 發布';

// ------------------------------------------------------------------ 小工具與登入
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64 = (bytes) => { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const rand = (n = 24) => b64u(crypto.getRandomValues(new Uint8Array(n)));
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64u(salt), iterations: PBKDF2_ITER }, key, 256));
}
const safeEq = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

async function makeSession(env, username) {
  const body = b64u(enc.encode(JSON.stringify({ u: username, exp: Date.now() + SESSION_DAYS * 864e5 })));
  return `${body}.${await hmac(env.SESSION_SECRET, body)}`;
}
async function readSession(env, req) {
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const [body, sig] = tok.split('.');
  if (!body || !sig || !safeEq(sig, await hmac(env.SESSION_SECRET, body))) throw new HttpError(401, '請重新登入');
  const { u, exp } = JSON.parse(new TextDecoder().decode(fromB64u(body)));
  if (exp < Date.now()) throw new HttpError(401, '登录过期了，請重新登入');
  const user = await env.KV.get(`user:${u}`, 'json');
  if (!user || user.disabled) throw new HttpError(401, '這個帳號不能用了，請找 Eden');
  return { username: u, ...user };
}
const publicUser = (u) => ({ username: u.username, name: u.name, role: u.role || 'editor' });

// ------------------------------------------------------------------ GitHub
async function gh(env, path, init = {}, accept = 'application/vnd.github+json') {
  const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept, 'x-github-api-version': '2022-11-28',
      'user-agent': 'nick-edit', ...(init.body ? { 'content-type': 'application/json' } : {}) },
  });
  if (!r.ok) {
    console.log('github error', path, r.status, (await r.text()).slice(0, 300));
    throw new HttpError(r.status === 409 || r.status === 422 ? 409 : 502, `GitHub ${r.status}`);
  }
  if (r.status === 204) return null;
  return accept.includes('raw') ? r.text() : r.json();
}

async function loadContent(env) {
  return JSON.parse(await gh(env, `/contents/content.json?ref=${BRANCH}`, {}, 'application/vnd.github.raw+json'));
}

// 新照片只能寫到這裡
const UPLOAD = /^assets\/uploads\/(flash|work)\/[a-z0-9-]{3,60}\.jpg$/;

/** 和 scripts/check-site.mjs 同一套規矩;前端的檢查只是體驗,這裡才是防線 */
function checkContent(c, exists) {
  const bad = [];
  const ids = new Set();
  const img = (where, src) => {
    if (typeof src !== 'string' || !/^\/assets\/[\w./-]+\.(jpe?g|png|webp)$/.test(src)) bad.push(`${where} 的圖片路徑不對`);
    else if (!exists(src.slice(1))) bad.push(`${where} 的圖片不存在`);
  };
  const uniq = (where, id) => { if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || ids.has(id)) bad.push(`${where} 的編號不對`); ids.add(id); };
  if (!c || typeof c !== 'object') throw new HttpError(400, '內容格式不對');
  if (!Array.isArray(c.flashes) || c.flashes.length > 200) bad.push('Flash 清單不對');
  else c.flashes.forEach((f, i) => { uniq(`Flash 第 ${i + 1} 張`, f.id); img(`Flash 第 ${i + 1} 張`, f.src); if (!['available', 'claimed', 'hidden'].includes(f.status)) bad.push(`Flash 第 ${i + 1} 張的狀態不對`); });
  if (!Array.isArray(c.work) || c.work.length > 200) bad.push('作品清單不對');
  else c.work.forEach((w, i) => {
    uniq(`作品第 ${i + 1} 張`, w.id); img(`作品第 ${i + 1} 張`, w.src);
    if (typeof w.title !== 'string' || !w.title.trim() || w.title.length > 80) bad.push(`作品第 ${i + 1} 張的標題不對`);
    if (typeof w.hidden !== 'boolean') bad.push(`作品第 ${i + 1} 張的顯示設定不對`);
  });
  for (const k of ['hero', 'about', 'book', 'place']) {
    const t = c.text?.[k];
    if (typeof t?.zh !== 'string' || typeof t?.en !== 'string' || !t.zh.trim() || !t.en.trim()) bad.push(`文字「${k}」中英要都有`);
    else if (CJK.test(t.en)) bad.push(`文字「${k}」的英文裡有中文`);
    else if (t.zh.length > 3000 || t.en.length > 4000) bad.push(`文字「${k}」太長了`);
  }
  const n = c.notice;
  if (!n || typeof n.on !== 'boolean' || typeof n.zh !== 'string' || typeof n.en !== 'string' || typeof n.until !== 'string') bad.push('公告格式不對');
  else {
    if (n.on && (!n.zh.trim() || !n.en.trim())) bad.push('公告中英文要都寫');
    if (CJK.test(n.en)) bad.push('公告的英文裡有中文');
    if (n.zh.length > 200 || n.en.length > 300) bad.push('公告太長了');
    if (n.until && !/^\d{4}-\d\d-\d\d$/.test(n.until)) bad.push('公告的撤下日期不對');
  }
  // 聯絡方式:舊版內容沒有這一塊時用網站原本的值
  const k = { whatsapp: '', email: '', instagram: 'nick.ink_', area: 'Pandan Perdana, Kuala Lumpur', ...(c.contact && typeof c.contact === 'object' ? c.contact : {}) };
  for (const f of ['whatsapp', 'email', 'instagram', 'area']) if (typeof k[f] !== 'string') bad.push('聯絡方式格式不對');
  if (!bad.length) {
    k.whatsapp = k.whatsapp.trim(); k.email = k.email.trim(); k.instagram = k.instagram.trim().replace(/^@/, ''); k.area = k.area.trim();
    if (k.whatsapp && !/^\d{8,15}$/.test(k.whatsapp)) bad.push('WhatsApp 號碼要含國碼、只有數字，例如 60123456789');
    if (k.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k.email)) bad.push('Email 格式不對');
    if (!/^[A-Za-z0-9._]{1,30}$/.test(k.instagram)) bad.push('Instagram 帳號格式不對');
    if (!k.area || k.area.length > 60 || CJK.test(k.area)) bad.push('地區要用英文寫，60 字以內');
  }
  if (bad.length) throw new HttpError(400, bad.slice(0, 3).join('、'));
  // 只留認得的欄位:前端多帶的東西不寫進網站
  return {
    notice: { on: n.on, zh: n.zh.trim(), en: n.en.trim(), until: n.until },
    flashes: c.flashes.map(({ id, src, status }) => ({ id, src, status })),
    work: c.work.map(({ id, src, title, hidden }) => ({ id, src, title: title.trim(), hidden })),
    text: Object.fromEntries(['hero', 'about', 'book', 'place'].map((t) => [t, { zh: c.text[t].zh.trim(), en: c.text[t].en.trim() }])),
    contact: { whatsapp: k.whatsapp, email: k.email, instagram: k.instagram, area: k.area },
  };
}

async function publish(env, user, { content, images = [], summary = [], test = false }) {
  if (!Array.isArray(images) || images.length > 30) throw new HttpError(400, '照片太多了，一次最多 30 張');
  if (!Array.isArray(summary)) throw new HttpError(400, '格式不對');
  const imgTree = images.map((im) => {
    if (!UPLOAD.test(im?.path || '') || !/^[0-9a-f]{40}$/.test(im?.sha || '')) throw new HttpError(400, '照片資料不完整');
    return { path: im.path, mode: '100644', type: 'blob', sha: im.sha };
  });
  const lines = summary.map((s) => String(s).replace(/\s+/g, ' ').slice(0, 160)).slice(0, 30);
  const msg = `content: ${(lines.join('；') || '更新內容').slice(0, 100)}${test ? ' [test]' : ''}\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n由 ${user.name}(${user.username})${MARK}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await gh(env, `/git/ref/heads/${BRANCH}`);
    const head = await gh(env, `/git/commits/${ref.object.sha}`);
    const all = await gh(env, `/git/trees/${head.tree.sha}?recursive=1`);
    const paths = new Set(all.tree.map((t) => t.path));
    const clean = checkContent(content, (p) => paths.has(p) || images.some((im) => im.path === p));
    const tree = [...imgTree, { path: 'content.json', mode: '100644', type: 'blob', content: `${JSON.stringify(clean, null, 2)}\n` }];
    const t = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
    const c = await gh(env, '/git/commits', { method: 'POST', body: JSON.stringify({ message: msg, tree: t.sha, parents: [ref.object.sha],
      author: { name: user.name, email: `${user.username}@edit.nick.tattoo` } }) });
    try {
      await gh(env, `/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
      return { commit: c.sha, content: clean };
    } catch (e) { if (e.status !== 409) throw e; } // main 剛好被別人推進了:重來
  }
  throw new HttpError(409, '網站剛好在更新，請再按一次發布');
}

async function status(env, commit) {
  if (!/^[0-9a-f]{40}$/.test(commit || '')) throw new HttpError(400, 'commit?');
  const r = await gh(env, `/actions/runs?head_sha=${commit}&per_page=10`);
  const run = r.workflow_runs.find((x) => x.name === 'pages build and deployment');
  if (!run || run.status !== 'completed') return { state: 'building' };
  return { state: run.conclusion === 'success' ? 'live' : 'failed', url: run.html_url };
}

async function recent(env) {
  const list = await gh(env, `/commits?sha=${BRANCH}&path=content.json&per_page=20`);
  return list.filter((c) => c.commit.message.includes(MARK) && !/\[test\]/.test(c.commit.message.split('\n')[0])).slice(0, 12).map((c) => ({
    at: Date.parse(c.commit.author.date),
    by: c.commit.author.name,
    summary: c.commit.message.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)),
  }));
}

// ------------------------------------------------------------------ 翻譯
const LANG = { zh: 'Traditional Chinese (as used by Chinese Malaysians, written in Traditional characters)', en: 'English' };
const RULES = `This is the website of Nick Tattoo Studio, a private tattoo studio in Pandan Perdana, Kuala Lumpur. Nick is the tattoo artist; the voice is calm, simple and warm.
- Keep the meaning, tone and length. Do not add claims, prices or promises.
- Keep these words in English inside Chinese text, exactly as written: Nick, Flash, Brushwork, Fine line, Freehand, Instagram, DM, @nick.ink_, Pandan Perdana, Kuala Lumpur.
- Vocabulary: 私訊 = DM / message; 認領 = claim; 預約 = booking / book; 檔期 = booking slots / schedule; 紋身 = tattoo; 紋身師 = tattoo artist; 工作室 = studio; 圖稿 = design / flash sheet.
- English output must contain NO Chinese characters at all.
- Chinese output uses Traditional characters and full-width punctuation (，。：；！？「」).
- Keep line breaks (\\n) and blank lines exactly.`;

async function ai(env, prompt) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await env.AI.run(env.AI_MODEL || AI_MODEL, { messages: [
        { role: 'system', content: 'You are a careful professional translator. Reply with JSON only, no explanations, no code fences.' },
        { role: 'user', content: prompt }], max_tokens: 3000, temperature: 0.2 });
      const resp = r?.response ?? r?.choices?.[0]?.message?.content ?? '';
      return typeof resp === 'string' ? resp : JSON.stringify(resp);
    } catch (e) { console.log('ai error', e.message); if (attempt) throw new HttpError(502, '翻譯服務出錯了，請再試一次'); }
  }
  return '';
}

async function translate(env, { fields, from, to }) {
  if (!fields || typeof fields !== 'object' || !LANG[from] || !LANG[to] || from === to) throw new HttpError(400, '翻譯參數不對');
  const keys = Object.keys(fields).filter((k) => String(fields[k] || '').trim());
  const out = Object.fromEntries(Object.keys(fields).map((k) => [k, '']));
  if (!keys.length) return out;
  if (JSON.stringify(fields).length > 8000) throw new HttpError(400, '一次要翻譯的字太多了');
  const day = `ai:${new Date().toISOString().slice(0, 10)}`;
  const used = +(await env.KV.get(day)) || 0;
  if (used >= TRANSLATE_PER_DAY) throw new HttpError(429, '今天的自動翻譯次數用完了，可以切到另一種語言自己寫，或明天再試');
  await env.KV.put(day, String(used + 1), { expirationTtl: 3 * 86400 });
  const src = Object.fromEntries(keys.map((k) => [k, String(fields[k])]));
  const prompt = `Translate every value of the JSON object below from ${LANG[from]} into ${LANG[to]}.
Rules:
${RULES}
Return a JSON object with exactly the same keys.
Input:
${JSON.stringify(src, null, 1)}`;
  let got;
  for (let attempt = 0; attempt < 2 && !got; attempt++) {
    const text = await ai(env, prompt);
    try { const m = text.match(/\{[\s\S]*\}/); got = JSON.parse(m ? m[0] : text); } catch { console.log('ai unparsable', text.slice(0, 300)); }
    if (got && to === 'en' && keys.some((k) => CJK.test(String(got[k] ?? '')))) got = null; // 英文裡混了中文:再來一次
  }
  if (!got) throw new HttpError(502, '翻譯結果讀不懂，請再試一次');
  for (const k of keys) out[k] = String(got[k] ?? '').trim();
  return out;
}

// ------------------------------------------------------------------ 路由
async function route(req, env) {
  const url = new URL(req.url);
  const p = url.pathname;
  const body = async () => { try { return await req.json(); } catch { throw new HttpError(400, '格式不對'); } };

  if (p === '/api/login' && req.method === 'POST') {
    const { username, password } = await body();
    const name = String(username || '').trim().toLowerCase();
    const failKey = `fail:${name}`;
    const fails = +(await env.KV.get(failKey)) || 0;
    if (fails >= 8) throw new HttpError(429, '密碼錯太多次了，請 15 分鐘後再試');
    const user = await env.KV.get(`user:${name}`, 'json');
    if (!user || user.disabled || !safeEq(await hashPassword(String(password || ''), user.salt), user.hash)) {
      await env.KV.put(failKey, String(fails + 1), { expirationTtl: 900 });
      throw new HttpError(401, '帳號或密碼不對');
    }
    await env.KV.delete(failKey);
    return { token: await makeSession(env, name), me: publicUser({ username: name, ...user }) };
  }
  const inv = p.match(/^\/api\/invite\/([\w-]{20,})$/);
  if (inv) {
    const data = await env.KV.get(`invite:${inv[1]}`, 'json');
    if (!data) throw new HttpError(404, '這個連結已經用過或過期了，請找 Eden 要一個新的');
    if (req.method === 'GET') return { username: data.username, name: data.name };
    if (req.method === 'POST') {
      const { password } = await body();
      if (String(password || '').length < 8) throw new HttpError(400, '密碼至少 8 個字');
      const old = await env.KV.get(`user:${data.username}`, 'json');
      const salt = rand(16);
      const user = { ...(old || {}), name: data.name, role: data.role || old?.role || 'editor', salt, hash: await hashPassword(password, salt), disabled: false, since: old?.since || new Date().toISOString() };
      await env.KV.put(`user:${data.username}`, JSON.stringify(user));
      await env.KV.delete(`invite:${inv[1]}`);
      return { token: await makeSession(env, data.username), me: publicUser({ username: data.username, ...user }) };
    }
  }

  const user = await readSession(env, req);
  if (p === '/api/me') return publicUser(user);
  if (p === '/api/content') return loadContent(env);
  if (p === '/api/recent') return recent(env);
  if (p === '/api/translate' && req.method === 'POST') return translate(env, await body());
  if (p === '/api/blob' && req.method === 'POST') {
    const type = req.headers.get('content-type') || '';
    if (!/^image\/jpeg$/.test(type)) throw new HttpError(400, '只收照片');
    const buf = await req.arrayBuffer();
    if (buf.byteLength > 6e6) throw new HttpError(413, '照片太大');
    const r = await gh(env, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: b64(buf), encoding: 'base64' }) });
    return { sha: r.sha };
  }
  if (p === '/api/publish' && req.method === 'POST') {
    const b = await body();
    if (b.test && user.role !== 'admin') throw new HttpError(403, 'no');
    return publish(env, user, b);
  }
  if (p === '/api/status') return status(env, url.searchParams.get('commit'));
  if (p === '/api/health' && user.role === 'admin') {
    const repo = await gh(env, '').catch((e) => ({ error: e.message }));
    const used = +(await env.KV.get(`ai:${new Date().toISOString().slice(0, 10)}`)) || 0;
    return { model: env.AI_MODEL || AI_MODEL, translationsToday: `${used} / ${TRANSLATE_PER_DAY}`, repo: repo.full_name || repo, push: repo.permissions?.push };
  }
  throw new HttpError(404, 'not found');
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    const okOrigin = ALLOWED_ORIGINS.includes(origin) || LOCAL_ORIGIN.test(origin);
    const cors = okOrigin ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400', vary: 'origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    if (origin && !okOrigin) return new Response('forbidden', { status: 403 });
    try {
      return Response.json(await route(req, env), { headers: { ...cors, 'cache-control': 'no-store' } });
    } catch (e) {
      const st = e.status || 500;
      if (st === 500) console.log('error', e.stack || e.message);
      return Response.json({ error: st === 500 ? '出了點問題，請再試一次' : e.message }, { status: st, headers: cors });
    }
  },
};
