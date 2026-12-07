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

- **两种语言都写在标记里**:`<p lang="zh-Hant">` 与 `<p lang="en">` 成对出现,切换只是隐藏其中一种。只写一种,另一种语言下那里就是空的。
- **大改版之前先备份**:把 `index.html` 复制成 `index.vN-<名字>.html`(已 gitignore)。用户常会要求退回旧版。
- **作品图与 Flash 图稿走同一个放大层**(`openLb(i, 集合, alt 后缀)`):加新的图集要传自己的集合,否则放大出来的是作品图。
- **Flash 图稿**:文件在 `assets/flash/sheet-NN.jpg`(904×1280),张数写在 `index.html` 的 `FLASH` 数组长度与「8 sheets」文字两处,增减要一起改。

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
