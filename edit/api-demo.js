// 後台的「示意版」介面(網址加 ?demo):讀 content.json,發布只存在這個分頁裡,不會改到網站。
// 接上真正的服務時只換 api.js,app.js 不動。
(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const KEY = 'nick-edit-demo';
  let content = null;
  let recent = [];

  // 已有的中英對照:改舊文字時,示意翻譯就用真的
  const known = new Map();
  const learn = (c) => {
    for (const v of Object.values(c.text)) { known.set(v.zh, v); known.set(v.en, v); }
    if (c.notice.zh) { known.set(c.notice.zh, c.notice); known.set(c.notice.en, c.notice); }
  };
  const PRESETS = {
    '本月檔期已滿，下個月的預約請先私訊。': 'This month is fully booked. DM to book for next month.',
    '休息中，回來後會盡快回覆私訊。': 'Taking a short break. DMs will be answered when I am back.',
    '現在開放預約，歡迎私訊。': 'Bookings are open. Send a DM anytime.',
  };

  window.API = {
    demo: true,

    async login(username, password) {
      await wait(500);
      if (!username || !password) throw new Error('請填帳號和密碼');
      const me = { username, name: username.toLowerCase() === 'nick' ? 'Nick' : username };
      sessionStorage.setItem('nick-me', JSON.stringify(me));
      return me;
    },
    me() { try { return JSON.parse(sessionStorage.getItem('nick-me')); } catch { return null; } },
    logout() { sessionStorage.removeItem('nick-me'); },
    async invite() { await wait(300); return { username: 'nick', name: 'Nick' }; },
    async acceptInvite(token, password) { return this.login('nick', password); },

    async load() {
      if (!content) {
        const saved = sessionStorage.getItem(KEY);
        if (saved) ({ content, recent } = JSON.parse(saved));
        else content = await (await fetch('/content.json', { cache: 'no-store' })).json();
        if (!content.contact) content.contact = { whatsapp: '', email: '', instagram: 'nick.ink_', area: 'Pandan Perdana, Kuala Lumpur' };
        learn(content);
      }
      return structuredClone(content);
    },
    async recent() { return recent; },

    /** { 欄位: 文字 } 從 from 翻成 to → { 欄位: 譯文 } */
    async translate(fields, from, to) {
      await wait(1100);
      const out = {};
      for (const [k, text] of Object.entries(fields)) {
        if (!text) { out[k] = ''; continue; }
        const hit = known.get(text);
        if (hit) { out[k] = hit[to]; continue; }
        const preset = Object.entries(PRESETS).find(([zh, en]) => (from === 'zh' ? zh : en) === text);
        if (preset) { out[k] = from === 'zh' ? preset[1] : preset[0]; continue; }
        // 示意譯文不放中文,免得被「英文欄不能有中文」的檢查擋下
        out[k] = to === 'en' ? `(Sample English translation of your text, ${text.length} chars)` : '(示意翻譯：正式版會由翻譯模型產生)';
      }
      return out;
    },

    /** 手機裡選的照片:壓到長邊 1600、JPEG 82% */
    async prepareImage(file) {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
      return { url: URL.createObjectURL(blob), blob, before: file.size, after: blob.size };
    },

    /** 發布:示意版只存在這個分頁 */
    async publish(next, uploads, summary, onProgress) {
      for (let i = 0; i < uploads.length; i++) { onProgress(`正在上傳照片 ${i + 1} / ${uploads.length}…`); await wait(500); }
      onProgress('正在送出改動…'); await wait(700);
      content = structuredClone(next);
      learn(content);
      recent = [{ at: Date.now(), by: this.me()?.name || '', summary }, ...recent].slice(0, 12);
      try { sessionStorage.setItem(KEY, JSON.stringify({ content, recent })); } catch {}
      console.log('[示意] 會提交:', summary, next);
      return { id: String(Date.now()), content: structuredClone(content) };
    },
    async status(id) {
      await wait(400);
      return Date.now() - Number(id) > 5000 ? 'live' : 'building';
    },
  };
})();
