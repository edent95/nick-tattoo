// Nick Tattoo 網站後台 /edit:手機優先。四件事 = 四個大方塊:Flash 圖稿、作品照片、公告、文字資料。
// 每件事:改 → 預覽 → 發布 → 看到「已上線」。資料進出只經 window.API(api.js 真的 / api-demo.js 示意)。
(() => {
  if (!window.API) return;
  const app = document.getElementById('app');
  const SITE = 'https://nick.tattoo/';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const no = (i) => 'No. ' + String(i + 1).padStart(2, '0');

  let me = API.me();
  let saved = null;   // 網站上現在的內容
  let draft = null;   // 正在改的那份
  let recent = [];
  let F = {};         // 這一頁的流程狀態(哪一步、選了哪張…);換頁才清空
  let leaving = false;
  const uploads = new Map(); // 預覽網址 → 壓縮後的照片
  const localSrc = new Map(); // 剛發布的正式路徑 → 手機裡的預覽網址(網站更新完之前用)
  const pic = (src) => esc(localSrc.get(src) || src);

  const BADGE = { available: '可認領', claimed: '已認領', hidden: '已下架' };
  const HINT = {
    available: '網站上正常顯示，客人可以私訊認領。',
    claimed: '網站上還看得到，但蓋上「已認領」，別人就知道這張沒了。',
    hidden: '網站上看不到。之後隨時可以再上架。',
  };
  const TEXT = [
    ['hero', '首頁的一句話', '打開網站第一眼看到的那句。', 2],
    ['about', '關於 Nick', '一段一段寫，段落之間空一行。', 9],
    ['book', '預約說明', '「預約」那一節開頭的一句。', 3],
    ['place', '工作室地點的小字', '地址下面那一行。', 2],
  ];
  const PRESETS = ['本月檔期已滿，下個月的預約請先私訊。', '休息中，回來後會盡快回覆私訊。', '現在開放預約，歡迎私訊。'];

  const ICON = {
    flash: '<svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6z"/><path d="M9 15c2-5 4-7 6-8M9 11c1 1 2 1 3 0"/></svg>',
    work: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.5"/></svg>',
    notice: '<svg viewBox="0 0 24 24"><path d="M4 10v4h3l6 4V6L7 10z"/><path d="M17 9c1 1 1 5 0 6M19.5 7c2 2.5 2 7.5 0 10"/></svg>',
    text: '<svg viewBox="0 0 24 24"><path d="M5 5h14M12 5v14M9 19h6"/></svg>',
  };

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2800);
  }
  const route = () => location.hash.replace(/^#\/?/, '') || 'home';
  const dirty = () => JSON.stringify(draft) !== JSON.stringify(saved);

  // 中文欄位:半形標點換全形(只換緊跟在中文字後面的)
  const FW = { ',': '，', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；' };
  const fullwidth = (s) => s.replace(/([㐀-鿿　-〿＀-￯])\s*([,.?!:;])[ \t]*/g, (m, a, b) => a + FW[b]);
  const hasCJK = (s) => /[㐀-鿿]/.test(s);

  // WhatsApp:存成只有數字、含國碼(60…);畫面上顯示成 +60…
  const waNorm = (s) => { let d = String(s || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('0')) d = '60' + d.slice(1); return d.replace(/\D/g, ''); };
  const waShow = (d) => { if (!d) return ''; if (!d.startsWith('60')) return '+' + d; const r = d.slice(2); return r.length === 10 ? `+60 ${r.slice(0, 2)}-${r.slice(2, 6)} ${r.slice(6)}` : r.length === 9 ? `+60 ${r.slice(0, 2)}-${r.slice(2, 5)} ${r.slice(5)}` : '+' + d; };

  function setPath(path, value) {
    const keys = path.split('.');
    let o = draft;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys.at(-1)] = value;
  }

  /** 這次會發布哪些改動(給人看的句子) */
  function changes() {
    const out = [];
    const diffList = (key, label, extra) => {
      const old = new Map(saved[key].map((x) => [x.id, x]));
      const added = draft[key].filter((x) => !old.has(x.id));
      if (added.length) out.push(`新增 ${added.length} 張${label}`);
      draft[key].forEach((x, i) => { const o = old.get(x.id); if (o) extra(x, o, i); });
      const a = draft[key].filter((x) => old.has(x.id)).map((x) => x.id).join();
      const b = saved[key].map((x) => x.id).filter((id) => draft[key].some((x) => x.id === id)).join();
      if (a !== b) out.push(`調整了${label}的順序`);
    };
    diffList('flashes', ' Flash 圖稿', (x, o, i) => { if (x.status !== o.status) out.push(`Flash ${no(i)} 改成「${BADGE[x.status]}」`); });
    diffList('work', '作品照片', (x, o) => {
      if (x.title !== o.title) out.push(`作品「${o.title}」改名為「${x.title}」`);
      if (x.hidden !== o.hidden) out.push(`作品「${x.title}」${x.hidden ? '藏起來' : '重新顯示'}`);
    });
    for (const [k, label] of TEXT) {
      if (draft.text[k].zh !== saved.text[k].zh || draft.text[k].en !== saved.text[k].en) out.push(`改了「${label}」`);
    }
    if (JSON.stringify(draft.contact) !== JSON.stringify(saved.contact)) out.push('改了聯絡方式');
    const n = draft.notice, o = saved.notice;
    if (n.on && !o.on) out.push(`掛上公告：「${n.zh}」`);
    else if (!n.on && o.on) out.push('撤下公告');
    else if (n.on && (n.zh !== o.zh || n.en !== o.en || n.until !== o.until)) out.push(`改了公告：「${n.zh}」`);
    return out;
  }

  // ---------- 共用的畫面零件 ----------
  function top(title, { back = true, right = '' } = {}) {
    return `<header class="top"><div class="side">${back ? '<button class="icon-btn" data-act="back">‹ 返回</button>' : ''}</div>
      <h1>${esc(title)}</h1><div class="side">${right}</div></header>
      ${leaving ? '<div class="leave"><span>還有沒發布的改動。</span><button data-act="discard">放棄改動</button><button class="keep" data-act="stay">繼續改</button></div>' : ''}`;
  }
  const langSeg = (L) => `<div class="seg lang" role="group" aria-label="寫作語言">
      <button class="${L === 'zh' ? 'on' : ''}" data-act="lang" data-v="zh">寫中文</button>
      <button class="${L === 'en' ? 'on' : ''}" data-act="lang" data-v="en">Write in English</button></div>`;
  const bar = (inner) => `<div class="bar">${inner}</div>`;

  // ---------- 登入 ----------
  function login() {
    return `<form class="login" data-form="login">
      <p class="brand">NICK TATTOO</p><h2>網站管理</h2>
      ${API.demo ? '<p class="demo">示意版：隨便填帳號密碼都能進，改了不會動到網站。</p>' : ''}
      <div class="field"><label for="u">帳號</label><input class="input" id="u" name="u" autocomplete="username" autocapitalize="none" value="${API.demo ? 'nick' : ''}"></div>
      <div class="field"><label for="p">密碼</label><input class="input" id="p" name="p" type="password" autocomplete="current-password"></div>
      <button class="btn" type="submit">登入</button></form>`;
  }

  function inviteScreen() {
    if (F.err) return `<div class="login"><p class="brand">NICK TATTOO</p><h2>連結不能用了</h2><p class="lead">${esc(F.err)}</p><a class="btn" href="#/">去登入</a></div>`;
    if (!F.invite) return '<p class="loading">載入中…</p>';
    return `<form class="login" data-form="invite">
      <p class="brand">NICK TATTOO</p><h2>${esc(F.invite.name)}，設定密碼</h2>
      <p class="lead">你的帳號是 <b>${esc(F.invite.username)}</b>。設好密碼就直接進去，以後用帳號和這個密碼登入。</p>
      <div class="field"><label for="p">新密碼 <span class="opt">（至少 8 個字）</span></label><input class="input" id="p" name="p" type="password" autocomplete="new-password" minlength="8" required></div>
      <div class="field"><label for="p2">再打一次</label><input class="input" id="p2" name="p2" type="password" autocomplete="new-password" required></div>
      <button class="btn" type="submit">設定並進入</button></form>`;
  }

  // ---------- 首頁 ----------
  function home() {
    const f = saved.flashes;
    const avail = f.filter((x) => x.status === 'available').length;
    const claimed = f.filter((x) => x.status === 'claimed').length;
    const n = saved.notice;
    const noticeOn = n.on && !(n.until && n.until < today());
    const h = new Date().getHours();
    const hi = h < 12 ? '早安' : h < 18 ? '午安' : '晚安';
    const tile = (r, title, sub) => `<a class="tile" href="#/${r}"><span class="ico">${ICON[r]}</span><b>${title}</b><span>${esc(sub)}</span></a>`;
    const short = (s) => (s.length > 14 ? s.slice(0, 14) + '…' : s);
    const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    return `${top('網站管理', { back: false, right: '<button class="icon-btn" data-act="logout">登出</button>' })}
      ${API.demo ? '<p class="demo">示意版：改了不會動到網站</p>' : ''}
      <div class="hello"><h2>${hi}，${esc(me.name)}</h2><p>今天要改什麼？</p></div>
      <div class="tiles">
        ${tile('flash', 'Flash 圖稿', `${avail} 張可認領${claimed ? ` · ${claimed} 張已認領` : ''}`)}
        ${tile('work', '作品照片', `網站上 ${saved.work.filter((x) => !x.hidden).length} 張`)}
        ${tile('notice', '公告', noticeOn ? `掛著：${short(n.zh)}` : '目前沒有公告')}
        ${tile('text', '文字資料', '首頁、關於、預約說明')}
      </div>
      <a class="site-link" href="${SITE}" target="_blank" rel="noopener">打開網站看看 ↗</a>
      <p class="sec-title">最近發布</p>
      ${recent.length
        ? `<ul class="recent">${recent.map((r) => `<li><time>${fmt(r.at)}</time><span>${esc(r.summary.join('、'))}</span></li>`).join('')}</ul>`
        : '<p class="muted">還沒有。發布過的改動會列在這裡。</p>'}`;
  }

  // ---------- Flash 圖稿 ----------
  function flashScreen() {
    const list = draft.flashes;
    return `${top('Flash 圖稿')}
      <p class="lead">點一張圖：標「已認領」、下架或調順序。</p>
      <label class="add">＋ 上傳新圖稿<input type="file" accept="image/*" multiple data-add="flash" hidden></label>
      <div class="grid">${list.map((f, i) => `<button class="card st-${f.status}" data-act="sel" data-i="${i}">
        <span class="paper"><img src="${pic(f.src)}" alt="" loading="lazy"></span>
        <span class="meta"><span>${no(i)}</span><span class="tag ${f.new ? 'new' : f.status}">${f.new ? '新上傳' : BADGE[f.status]}</span></span></button>`).join('')}</div>
      ${F.sel != null ? flashDrawer(F.sel) : dirty() ? reviewBar() : ''}`;
  }
  function flashDrawer(i) {
    const f = draft.flashes[i];
    return `<div class="scrim" data-act="close"></div>
      <div class="drawer" role="dialog" aria-label="Flash ${no(i)}">
        <div class="d-head"><img src="${pic(f.src)}" alt=""><div><b>Flash ${no(i)}</b><span>${f.new ? '新上傳，還沒發布' : '網站上現在：' + BADGE[saved.flashes.find((x) => x.id === f.id)?.status]}</span></div></div>
        <p class="label">這張圖稿</p>
        <div class="seg">${Object.keys(BADGE).map((s) => `<button class="${f.status === s ? 'on' : ''}" data-act="fstatus" data-v="${s}">${BADGE[s]}</button>`).join('')}</div>
        <p class="hint">${HINT[f.status]}</p>
        ${moveRow(i, draft.flashes.length)}
        ${f.new ? '<button class="danger" data-act="remove">移除這張</button>' : ''}
        <button class="btn" data-act="close">完成</button>
      </div>`;
  }
  const moveRow = (i, n) => `<p class="label">位置（第 ${i + 1} / ${n} 張）</p><div class="row2">
      <button class="ghost-btn" data-act="move" data-d="-1" ${i === 0 ? 'disabled' : ''}>← 往前</button>
      <button class="ghost-btn" data-act="move" data-d="1" ${i === n - 1 ? 'disabled' : ''}>往後 →</button></div>`;
  const reviewBar = () => bar(`<span class="count">${changes().length} 項改動</span><button class="btn" data-act="review">預覽並發布 →</button>`);

  // ---------- 作品照片 ----------
  function workScreen() {
    const list = draft.work;
    return `${top('作品照片')}
      <p class="lead">點一張照片：改標題、藏起來或調順序。網站上照這個順序排，前 8 張最顯眼。</p>
      <label class="add">＋ 上傳作品照<input type="file" accept="image/*" multiple data-add="work" hidden></label>
      <div class="grid sq">${list.map((w, i) => `<button class="card ${w.hidden ? 'st-hidden' : ''}" data-act="sel" data-i="${i}">
        <span class="photo"><img src="${pic(w.src)}" alt="" loading="lazy"></span>
        <span class="meta"><span class="t">${esc(w.title) || '<em>還沒寫標題</em>'}</span>${w.new ? '<span class="tag new">新上傳</span>' : w.hidden ? '<span class="tag hidden">藏起來</span>' : ''}</span></button>`).join('')}</div>
      ${F.sel != null ? workDrawer(F.sel) : dirty() ? reviewBar() : ''}`;
  }
  function workDrawer(i) {
    const w = draft.work[i];
    return `<div class="scrim" data-act="close"></div>
      <div class="drawer" role="dialog" aria-label="作品照片">
        <div class="d-head"><img src="${pic(w.src)}" alt=""><div><b>${esc(w.title) || '新作品'}</b><span>${w.new ? '新上傳，還沒發布' : '第 ' + (i + 1) + ' 張'}</span></div></div>
        <div class="field"><label for="wt">標題</label><p class="hint">花 · 位置，例如 Peony · Back。中英文網站都顯示這一句。</p>
          <input class="input" id="wt" data-bind="work.${i}.title" value="${esc(w.title)}" placeholder="Peony · Back"></div>
        <p class="label">網站上</p>
        <div class="seg"><button class="${!w.hidden ? 'on' : ''}" data-act="wshow" data-v="show">顯示</button><button class="${w.hidden ? 'on' : ''}" data-act="wshow" data-v="hide">藏起來</button></div>
        ${moveRow(i, draft.work.length)}
        ${w.new ? '<button class="danger" data-act="remove">移除這張</button>' : ''}
        <button class="btn" data-act="close">完成</button>
      </div>`;
  }

  // ---------- 文字資料 ----------
  function textScreen() {
    if (F.step === 'preview') return textPreview();
    const L = F.lang || 'zh';
    return `${top('文字資料')}
      <section class="pv">
        <h3>聯絡方式</h3>
        <p class="hint">不用翻譯。空著的那項網站上就不顯示。</p>
        <div class="field"><label for="c-wa">WhatsApp 號碼</label><p class="hint">例如 012-345 6789，會自動加上馬來西亞國碼。</p>
          <input class="input" id="c-wa" type="tel" inputmode="tel" autocomplete="tel" data-bind="contact.whatsapp" value="${esc(waShow(draft.contact.whatsapp))}" placeholder="012-345 6789"></div>
        <div class="field"><label for="c-em">Email</label>
          <input class="input" id="c-em" type="email" inputmode="email" autocomplete="email" autocapitalize="none" data-bind="contact.email" value="${esc(draft.contact.email)}" placeholder="name@example.com"></div>
        <div class="field"><label for="c-ig">Instagram 帳號</label><p class="hint">預約與認領的按鈕都會連到這個帳號。</p>
          <input class="input" id="c-ig" autocapitalize="none" data-bind="contact.instagram" value="${esc(draft.contact.instagram)}" placeholder="nick.ink_"></div>
        <div class="field"><label for="c-ar">地區（英文）</label><p class="hint">預約那一節的大字，不要寫詳細地址。</p>
          <input class="input" id="c-ar" data-bind="contact.area" value="${esc(draft.contact.area)}" placeholder="Pandan Perdana, Kuala Lumpur"></div>
      </section>
      ${langSeg(L)}
      <p class="lead">下面幾段只寫一種語言就好，另一種會自動翻譯，發布前可以再改。</p>
      ${TEXT.map(([k, label, hint, rows]) => `<div class="field"><label for="t-${k}">${label}</label><p class="hint">${hint}</p>
        <textarea class="input" id="t-${k}" rows="${rows}" data-bind="text.${k}.${L}" lang="${L === 'zh' ? 'zh-Hant' : 'en'}">${esc(draft.text[k][L])}</textarea></div>`).join('')}
      ${bar(`<button class="btn" data-act="translate" data-v="text" ${F.busy ? 'disabled' : ''}>${F.busy ? '翻譯中…' : '下一步：預覽 →'}</button>`)}`;
  }
  function textPreview() {
    return `${top('預覽')}
      <p class="lead">英文 / 中文是機器翻的，看一下意思對不對，可以直接改。</p>
      ${F.changed.map((k) => { const [, label] = TEXT.find((t) => t[0] === k); const rows = k === 'about' ? 8 : 3; return `<section class="pv">
        <h3>${label}</h3>
        <label>中文</label><textarea class="input" rows="${rows}" lang="zh-Hant" data-bind="text.${k}.zh">${esc(draft.text[k].zh)}</textarea>
        <label>English</label><textarea class="input" rows="${rows}" lang="en" data-bind="text.${k}.en">${esc(draft.text[k].en)}</textarea></section>`; }).join('')}
      ${bar('<button class="btn" data-act="publish">發布到網站</button>')}`;
  }

  // ---------- 公告 ----------
  function noticeScreen() {
    if (F.step === 'preview') return noticePreview();
    const n = draft.notice, L = F.lang || 'zh';
    const changed = dirty();
    return `${top('公告')}
      <p class="lead">掛在網站最上面的一行字，例如檔期滿了、休息幾天。</p>
      <button class="switch ${n.on ? 'on' : ''}" data-act="non" role="switch" aria-checked="${n.on}"><i></i><span>${n.on ? '網站上要掛公告' : '不掛公告'}</span></button>
      ${n.on ? `
        <p class="label">常用的</p>
        <div class="chips">${PRESETS.map((p) => `<button class="chip" data-act="preset" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div>
        ${langSeg(L)}
        <div class="field"><label for="nt">公告內容</label>
          <textarea class="input" id="nt" rows="3" data-bind="notice.${L}" lang="${L === 'zh' ? 'zh-Hant' : 'en'}" placeholder="${L === 'zh' ? '例如：12 月檔期已滿' : 'e.g. December is fully booked'}">${esc(n[L])}</textarea></div>
        <div class="field"><label for="nu">自動撤下的日期 <span class="opt">（可不填）</span></label>
          <p class="hint">過了這天公告自己消失；不填就一直掛著。</p>
          <input class="input" id="nu" type="date" min="${today()}" data-bind="notice.until" value="${esc(n.until)}"></div>`
        : ''}
      ${n.on
        ? bar(`<button class="btn" data-act="translate" data-v="notice" ${F.busy ? 'disabled' : ''}>${F.busy ? '翻譯中…' : '下一步：翻譯並預覽 →'}</button>`)
        : changed ? bar('<button class="btn" data-act="review">撤下公告 →</button>') : ''}`;
  }
  function noticePreview() {
    const n = draft.notice;
    return `${top('預覽')}
      <p class="lead">網站最上面會長這樣：</p>
      <div class="nb-wrap"><div class="nb"><i></i><span lang="zh-Hant">${esc(n.zh)}</span></div><div class="nb"><i></i><span lang="en">${esc(n.en)}</span></div></div>
      <p class="muted">${n.until ? `${n.until} 之後自動撤下。` : '會一直掛著，要撤下時回來關掉。'}</p>
      <section class="pv"><label>中文</label><textarea class="input" rows="2" lang="zh-Hant" data-bind="notice.zh" data-live>${esc(n.zh)}</textarea>
        <label>English</label><textarea class="input" rows="2" lang="en" data-bind="notice.en" data-live>${esc(n.en)}</textarea></section>
      ${bar('<button class="btn" data-act="publish">發布到網站</button>')}`;
  }

  // ---------- 確認 / 發布中 ----------
  function confirmScreen() {
    return `${top('確認發布')}
      <p class="lead">這些改動會一起發布到網站：</p>
      <ul class="changes">${changes().map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      ${bar('<button class="btn" data-act="publish">發布到網站</button>')}`;
  }
  function publishing() {
    const st = ['上傳照片', '送出改動', '網站更新中', '已上線'];
    const done = F.stage === 3;
    return `${top(done ? '完成' : '發布中', { back: false })}
      <ol class="prog">${st.map((s, i) => `<li class="${i < F.stage || done ? 'done' : i === F.stage ? 'now' : ''}"><i></i><span>${s}</span></li>`).join('')}</ol>
      <p class="pmsg">${done ? '網站已經更新好了' : esc(F.msg)}</p>
      ${done
        ? `<a class="btn" href="${SITE}" target="_blank" rel="noopener">打開網站看看 ↗</a><a class="btn ghost" href="#/">回首頁</a>
           ${API.demo ? '<p class="muted center">示意版：網站其實沒有變。</p>' : ''}`
        : F.stage >= 2 ? '<p class="muted center">改動已經送出，離開這頁也沒關係，網站會自己更新完。</p>' : '<p class="muted center">請先不要關掉這頁。</p>'}`;
  }
  function errorScreen() {
    return `${top('沒有發布成功', { back: false })}
      <p class="lead">${esc(F.err)}</p>
      <button class="btn" data-act="publish">再試一次</button><a class="btn ghost" href="#/">回首頁</a>`;
  }

  // ---------- 動作 ----------
  async function doPublish() {
    const list = changes();
    if (!list.length) { toast('沒有改動'); return; }
    const clean = JSON.parse(JSON.stringify(draft, (k, v) => (k === 'new' ? undefined : v)));
    const ups = [...draft.flashes.map((x) => ['flash', x]), ...draft.work.map((x) => ['work', x])].filter(([, x]) => x.new).map(([kind, x]) => ({ id: x.id, kind, url: x.src, blob: uploads.get(x.src) }));
    F = { step: 'publishing', stage: ups.length ? 0 : 1, msg: '準備中…' };
    render();
    try {
      const r = await API.publish(clean, ups, list, (m) => { F.msg = m; F.stage = /上傳/.test(m) ? 0 : 1; render(); });
      for (const [url, path] of r.swap || []) localSrc.set(path, url);
      saved = r.content; draft = structuredClone(saved); recent = await API.recent().catch(() => recent);
      F.stage = 2; F.msg = '網站更新中，大約一分鐘…'; render();
      for (;;) {
        const s = await API.status(r.id);
        if (s === 'live') break;
        if (s === 'failed') throw new Error('改動已經存好了，但網站這次沒有更新成功。請把這個畫面截圖傳給 Eden。');
        await sleep(3000);
      }
      F.stage = 3; render();
    } catch (e) {
      F = { step: 'error', err: e.message || '網路好像斷了，再試一次。' };
      render();
    }
  }

  async function translateStep(kind) {
    const L = F.lang || 'zh', O = L === 'zh' ? 'en' : 'zh';
    const fields = {};
    if (kind === 'text') {
      const ct = draft.contact;
      ct.whatsapp = waNorm(ct.whatsapp); ct.email = ct.email.trim(); ct.instagram = ct.instagram.trim().replace(/^@/, ''); ct.area = ct.area.trim();
      if (ct.whatsapp && !/^\d{8,15}$/.test(ct.whatsapp)) { toast('WhatsApp 號碼好像不對，例如 012-345 6789'); return; }
      if (ct.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ct.email)) { toast('Email 格式不對'); return; }
      if (!/^[A-Za-z0-9._]{1,30}$/.test(ct.instagram)) { toast('Instagram 帳號只能有英文、數字、點和底線'); return; }
      if (!ct.area || hasCJK(ct.area)) { toast('地區請用英文寫'); return; }
      for (const [k, label] of TEXT) {
        let v = draft.text[k][L].trim();
        if (!v) { toast(`「${label}」不能空著`); return; }
        if (L === 'zh') v = fullwidth(v);
        if (L === 'en' && hasCJK(v)) { toast(`英文的「${label}」裡有中文字`); return; }
        draft.text[k][L] = v;
        if (v !== saved.text[k][L]) fields[k] = v;
      }
      if (!Object.keys(fields).length) {
        if (!dirty()) { toast('還沒改任何東西'); render(); return; }
        F.step = 'confirm'; render(); scrollTo(0, 0); return; // 只改了聯絡方式:不用翻譯,直接確認
      }
    } else {
      let v = draft.notice[L].trim();
      if (!v) { toast('公告內容還是空的'); return; }
      if (L === 'zh') v = fullwidth(v);
      draft.notice[L] = v;
      if (v !== saved.notice[L] || !draft.notice[O]) fields.notice = v;
    }
    F.busy = true; render();
    try {
      if (Object.keys(fields).length) {
        const r = await API.translate(fields, L, O);
        for (const [k, t] of Object.entries(r)) { if (kind === 'text') draft.text[k][O] = t; else draft.notice[O] = t; }
      }
      F.changed = kind === 'text' ? Object.keys(fields) : null;
      F.step = 'preview';
    } catch (e) {
      toast(e.message || '翻譯失敗，可以切到另一種語言自己寫。');
    }
    F.busy = false; render(); scrollTo(0, 0);
  }

  async function addFiles(files, kind) {
    const key = kind === 'flash' ? 'flashes' : 'work';
    toast('照片處理中…');
    for (const file of files) {
      const p = await API.prepareImage(file);
      uploads.set(p.url, p.blob);
      const id = `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      draft[key].unshift(kind === 'flash' ? { id, src: p.url, status: 'available', new: true } : { id, src: p.url, title: '', hidden: false, new: true });
    }
    toast(`加了 ${files.length} 張，記得按「預覽並發布」`);
    if (kind === 'work') F.sel = 0;
    render();
  }

  function listOf() { return route() === 'flash' ? draft.flashes : draft.work; }

  app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    const v = t.dataset.v;
    const act = t.dataset.act;
    if (act === 'back') {
      if (F.step === 'preview' || F.step === 'confirm') { F.step = null; render(); return; }
      if (dirty() && !leaving) { leaving = true; render(); scrollTo(0, 0); return; }
      location.hash = '#/';
    } else if (act === 'discard') { location.hash = '#/'; }
    else if (act === 'stay') { leaving = false; render(); }
    else if (act === 'logout') { API.logout(); me = null; saved = null; render(); }
    else if (act === 'sel') { F.sel = Number(t.dataset.i); render(); }
    else if (act === 'close') {
      const w = route() === 'work' && draft.work[F.sel];
      if (w && !w.title.trim()) { toast('先寫一個標題'); document.getElementById('wt')?.focus(); return; }
      F.sel = null; render();
    }
    else if (act === 'fstatus') { draft.flashes[F.sel].status = v; render(); }
    else if (act === 'wshow') { draft.work[F.sel].hidden = v === 'hide'; render(); }
    else if (act === 'move') {
      const arr = listOf(), j = F.sel + Number(t.dataset.d);
      [arr[F.sel], arr[j]] = [arr[j], arr[F.sel]]; F.sel = j; render();
    }
    else if (act === 'remove') { listOf().splice(F.sel, 1); F.sel = null; render(); }
    else if (act === 'review') {
      const untitled = draft.work.findIndex((w) => !w.title.trim());
      if (untitled >= 0 && route() === 'work') { F.sel = untitled; render(); toast('這張還沒寫標題'); return; }
      F.step = 'confirm'; render(); scrollTo(0, 0);
    }
    else if (act === 'publish') { doPublish(); }
    else if (act === 'lang') { F.lang = v; render(); }
    else if (act === 'translate') { translateStep(v); }
    else if (act === 'non') { draft.notice.on = !draft.notice.on; render(); }
    else if (act === 'preset') { draft.notice.zh = v; draft.notice.en = ''; F.lang = 'zh'; render(); }
  });
  app.addEventListener('input', (e) => {
    const b = e.target.dataset.bind;
    if (!b) return;
    setPath(b, e.target.value);
    if (e.target.hasAttribute('data-live')) { // 預覽裡改字,上面的公告樣子跟著變
      document.querySelectorAll('.nb span').forEach((s) => { s.textContent = draft.notice[s.lang === 'en' ? 'en' : 'zh']; });
    }
  });
  app.addEventListener('change', (e) => {
    const kind = e.target.dataset.add;
    if (kind && e.target.files.length) addFiles([...e.target.files], kind);
  });
  app.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button');
    if (e.target.dataset.form === 'invite') {
      if (fd.get('p') !== fd.get('p2')) { toast('兩次打的密碼不一樣'); return; }
      btn.disabled = true; btn.textContent = '設定中…';
      try { me = await API.acceptInvite(inviteToken(), fd.get('p')); history.replaceState(null, '', location.pathname + location.search); render(true); }
      catch (err) { toast(err.message); btn.disabled = false; btn.textContent = '設定並進入'; }
      return;
    }
    btn.disabled = true; btn.textContent = '登入中…';
    try { me = await API.login(fd.get('u').trim(), fd.get('p')); render(true); }
    catch (err) { toast(err.message || '登入失敗'); btn.disabled = false; btn.textContent = '登入'; }
  });

  const inviteToken = () => (location.hash.match(/^#\/invite\/([\w-]{20,})$/) || [])[1];
  async function render(nav = false) {
    const tok = inviteToken();
    if (tok) {
      if (nav) { F = {}; app.innerHTML = inviteScreen(); try { F.invite = await API.invite(tok); } catch (e) { F.err = e.message; } }
      app.innerHTML = inviteScreen(); return;
    }
    if (!me) { app.innerHTML = login(); return; }
    if (!saved) {
      app.innerHTML = '<p class="loading">載入中…</p>';
      saved = await API.load(); recent = await API.recent();
      saved.contact ||= { whatsapp: '', email: '', instagram: 'nick.ink_', area: 'Pandan Perdana, Kuala Lumpur' }; // 舊內容沒有這塊
      draft = structuredClone(saved);
    }
    if (nav) { F = {}; leaving = false; draft = structuredClone(saved); scrollTo(0, 0); }
    const screens = { home, flash: flashScreen, work: workScreen, text: textScreen, notice: noticeScreen };
    app.innerHTML = F.step === 'publishing' ? publishing() : F.step === 'error' ? errorScreen()
      : F.step === 'confirm' ? confirmScreen() : (screens[route()] || home)();
    document.body.classList.toggle('lock', F.sel != null);
  }

  window.addEventListener('hashchange', () => render(true));
  render(true);
})();
