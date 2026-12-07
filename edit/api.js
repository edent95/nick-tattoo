// 後台的介面層(真的):登入、讀內容、翻譯、上傳照片、發布都走 Worker nick-edit(源碼 edit-worker/)。
// 示意版在 api-demo.js(網址加 ?demo)。兩份對外的函數一樣,app.js 不用分。
(() => {
  const BASE = 'https://nick-edit.d-tytern.workers.dev';
  const TOKEN = 'nick-edit-token';
  const ME = 'nick-edit-me';

  async function call(path, { method = 'GET', json, body, headers = {} } = {}) {
    let r;
    try {
      r = await fetch(BASE + path, {
        method,
        headers: { ...(localStorage.getItem(TOKEN) ? { authorization: `Bearer ${localStorage.getItem(TOKEN)}` } : {}), ...(json ? { 'content-type': 'application/json' } : {}), ...headers },
        body: json ? JSON.stringify(json) : body,
      });
    } catch { throw new Error('連不上網路，請檢查一下再試'); }
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && !path.startsWith('/api/login') && !path.startsWith('/api/invite')) {
      API.logout(); location.reload();
      throw new Error(data.error || '請重新登入');
    }
    if (!r.ok) throw new Error(data.error || '出了點問題，請再試一次');
    return data;
  }
  const signIn = ({ token, me }) => { localStorage.setItem(TOKEN, token); localStorage.setItem(ME, JSON.stringify(me)); return me; };

  window.API = {
    demo: false,

    login: async (username, password) => signIn(await call('/api/login', { method: 'POST', json: { username, password } })),
    me() { try { return localStorage.getItem(TOKEN) && JSON.parse(localStorage.getItem(ME)); } catch { return null; } },
    logout() { localStorage.removeItem(TOKEN); localStorage.removeItem(ME); },
    invite: (token) => call(`/api/invite/${token}`),
    acceptInvite: async (token, password) => signIn(await call(`/api/invite/${token}`, { method: 'POST', json: { password } })),

    /** 直接讀 GitHub 上最新的一份(網站可能還在更新,不讀網站上的) */
    load: () => call('/api/content'),
    recent: () => call('/api/recent'),
    translate: (fields, from, to) => call('/api/translate', { method: 'POST', json: { fields, from, to } }),

    /** 照片:壓到長邊 1600、JPEG 82% */
    async prepareImage(file) {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
      return { url: URL.createObjectURL(blob), blob, before: file.size, after: blob.size };
    },

    /**
     * 發布:先逐張上傳照片,再把內容和照片一次提交到 main。
     * uploads = [{ id, kind: 'flash'|'work', url(預覽網址), blob }];內容裡的預覽網址換成正式路徑
     */
    async publish(next, uploads, summary, onProgress) {
      const images = [];
      const swap = new Map();
      let n = 0;
      for (const u of uploads) {
        onProgress(`正在上傳照片 ${++n} / ${uploads.length}…`);
        const { sha } = await call('/api/blob', { method: 'POST', body: u.blob, headers: { 'content-type': 'image/jpeg' } });
        const path = `assets/uploads/${u.kind}/${u.id}.jpg`;
        images.push({ path, sha });
        swap.set(u.url, `/${path}`);
      }
      const content = JSON.parse(JSON.stringify(next));
      for (const x of [...content.flashes, ...content.work]) if (swap.has(x.src)) x.src = swap.get(x.src);
      onProgress('正在送出改動…');
      const r = await call('/api/publish', { method: 'POST', json: { content, images, summary } });
      return { id: r.commit, content: r.content, swap };
    },
    async status(id) { return (await call(`/api/status?commit=${id}`)).state; },
  };
})();
