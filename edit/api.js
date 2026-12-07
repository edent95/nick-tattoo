// 真後端還沒接上:等示意版確認後,這個檔案改成呼叫 Cloudflare Worker(介面和 api-demo.js 一樣)。
window.API = null;
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('app').innerHTML = '<p style="padding:40px 0">後台還在準備中。<a href="?demo">先看示意版 →</a></p>';
});
