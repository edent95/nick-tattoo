# AGENTS.md

> 动这个仓库之前,把这一页读完。这里只写**会让你踩坑的事实**,不重复 README。

## 0. 三十秒了解

Nick Tattoo Studio(吉隆坡 Pandan Perdana)的单页静态站,中英双语,没有构建步骤。

```
index.html(HTML + CSS + JS 全在一个文件) + assets/  →  推到 main  →  GitHub Pages  →  https://nick.tattoo
```

**三件必须先知道的事:**

1. **合并进 main 就是上线,而且合并是自动的。** GitHub Pages 直接发布 main,没有预发环境;PR 检查全过,面板就自动合并(用户 2026-12-07 定)。要用户先看的改动开草稿 PR。
2. **仓库是公开的。** 日志、AGENTS.md 谁都看得到:不写客户资料、价格、私人信息。`_config.yml` 的 `exclude` 让这些工作文件不出现在 nick.tattoo 上,新增工作文件要加进去。
3. **`CNAME` 不要动**(绑定 nick.tattoo;删掉域名就断)。

## 1. 开工前读

| # | 文件 | 读它是为了 |
|---|---|---|
| 1 | 本文件 | 硬约束与坑 |
| 2 | `index.html` | 整个站 |
| 3 | `log.md` + `logs/entries/` | 改动史,重点读 `ripples` |

接手任务前先搜:`grep -rn "<关键词>" log.md logs/entries/`

## 2. 起预览

```bash
node /Users/MacBookPro/Developer/Project/personal-dashboard/scripts/wt.mjs preview <worktree 目录>
```

照 `.worktree-preview.json` 用 `python3 -m http.server` 起在空闲端口。直接双击 index.html 也能看,但字体与懒加载表现会和线上略有不同。

## 3. 硬约束:违反不会报错,只会静默出错

- **作品、Flash 图稿、四段文字、公告都在根目录 `content.json`**,`index.html` 载入后读它来画(标记里的文字只是读不到时的备用)。改作品 / 图稿 / 这几段文字**改 content.json,不要改 index.html**。
- **Nick 的后台 `/edit` 会直接提交到 main**(Worker 用 GitHub 通行证写 `content.json` 和 `assets/uploads/`,不走 PR)。所以本地分支开工前先 `git fetch`;改 `content.json` 的格式时,下面四处必须一起改,否则后台发布会被拒或网站读不到:
  `edit-worker/src/index.js` 的 `checkContent`(后台的防线,只留认得的栏位)、`scripts/check-site.mjs`(PR 检查)、`index.html` 的 `renderWork / renderFlashes / renderText / renderNotice`、`edit/app.js`(后台界面)。
- **两种语言都写在标记里**:`<p lang="zh-Hant">` 与 `<p lang="en">` 成对出现,切换只是隐藏其中一种。只写一种,另一种语言下那里就是空的。
- **大改版之前先备份**:把 `index.html` 复制成 `index.vN-<名字>.html`(已 gitignore)。用户常会要求退回旧版。

## 3.1 后台 /edit(给 Nick)

```
nick.tattoo/edit(edit/,手机优先)──▶ Worker nick-edit(edit-worker/,Cloudflare)──▶ GitHub main ──▶ Pages 上线
                                      ├─ 登录:KV 存 PBKDF2 哈希,会话 60 天,错 8 次锁 15 分钟
                                      ├─ 翻译:Workers AI(不用 key),每天 ≤100 次
                                      └─ 发布:content.json + 新照片一次提交,作者 = 后台用户
```

- 网址加 `?demo` = 示意版(`edit/api-demo.js`),什么都不发出去。
- **开账号 / 重设密码**:`node edit-worker/invite.mjs <账号> "<名字>" [admin|editor]` 打印一次性链接(7 天),对方自己设密码。agent 不替人设、不经手密码。
- **Worker 不在 CI 里**:改了 `edit-worker/` 要手动 `cd edit-worker && npx -y wrangler@4 deploy`。
- 密钥(`npx -y wrangler@4 secret put <名字>`,值不进仓库、不进对话):`GITHUB_TOKEN` = 细粒度通行证 `nick-edit`(只有 edent95/nick-tattoo 的 Contents 读写 + Actions 只读,不过期)、`SESSION_SECRET` = 随机值。
- 新照片存 `assets/uploads/{flash,work}/<id>.jpg`(Worker 的 `UPLOAD` 正则只准写这里)。

## 4. 改完怎么自证

```bash
npm run check   # 本地引用的文件都在、作品图与 Flash 图稿齐、中英成对、CNAME 没动、日志没重号
```

同一条命令就是 PR 上的检查(`.github/workflows/ci.yml`,跑在 ubuntu-latest;公开仓库不上 M1)。
它查不出版面问题:起预览后截桌面 1280 / 手机 390 两档,确认没有横向溢出、控制台没有报错、放大层能开能翻页(技能 `preview-selfcheck`)。

## 5. 改完必须补日志

非平凡改动用 `npm run log:append < entry.md` 追加一条(必填 why / ripples / verified / keywords / learned,格式见 `log.md` 开头)。
条目一条一个文件写进 `logs/entries/`,不要手改、不要整文件写回 `log.md`。`home.html` 是产物,已 gitignore。

## 6. 已知的坑

| 现象 | 真相 |
|---|---|
| PR 检查过了就被合并、站也跟着更新 | 用户 2026-12-07 定:这个仓库走面板自动合并。检查全过 = 自动合并 = 上线,所以**没看过预览的改动先开草稿 PR** |
| `wt.mjs preview` 说认不出怎么起 | 那个分支早于 `.worktree-preview.json` 加入,从最新 main 起分支 |

## 7. 还没做的

见 `log.md` frontmatter 的 `milestones`。
