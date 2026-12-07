---
project: nick-tattoo
title: Nick Tattoo Studio 网站
status: in-progress
version: 1.0.0
updated: 2026-12-07
progress: 80
priority: medium
tags: [static-site, github-pages, tattoo, bilingual]
log_format: rag-v1
links:
  ui: https://nick.tattoo
  repo: https://github.com/edent95/nick-tattoo
milestones:
  - { name: "给仓库接 pull_request 检查(现在没有 CI,面板不会自动合并)", done: false }
---

# Nick Tattoo Studio 网站 开发日志

## 格式约定 (rag-v1)

> 这一节位于第一条 `## YYYY-MM-DD` 之前。解析器只从**第一个以完整日期开头的二级标题**
> 开始切条目,因此这段内容对解析器不可见,只服务于读原文的人和 agent。

**这份 log 是写给检索的,不是写给连读的。** 每条 `###` 条目都是一个独立的 RAG chunk,
被单独召回时必须自解释 —— 所以每条都重复主语、不使用「它/上述/前面那个」这类指代。

每条条目必填五栏(加标题),另有两栏可选:

| 栏 | 回答什么 | 怎么写 |
|---|---|---|
| 标题 | 这条是什么 | `类型(范围): 结论先行的一句话`,如 `fix(seo): GSC 按天比较截到最后定稿日`;类型用 `feat` `fix` `refactor` `ui` `perf` `docs` `config` `chore` `data` |
| `why` | **为什么改** —— 用户要的?撞上了什么?选了 A 没选 B 的理由 | 一两句;代码与 diff 里读不出的那部分 |
| `ripples` | **牵连到了什么** —— 谁的假设因此失效、以后必须一起改的东西 | 写清耦合方向;答不出写「无」,不许留空 |
| `verified` | 凭什么说这条是成立的 | 跑了什么命令、看到了什么 |
| `keywords` | 检索词,中英并列(代码是中英混写的) | 逗号分隔;写别人会拿来搜的词,不是凑数 |
| `learned` | **学到了什么、该去哪**:每条以去处标签开头 | 没有就写「无」,不许留空(脚本拒收空的) |
| `what`(可选) | diff 里**看不出**的做法要点 | 最多三句;**不抄 diff、不列文件清单**(`git show` 有) |
| `related`(可选) | 关联条目 ID | `E-…` |

条目 ID 规则:`E-<日期>-<当天序号>`,**由 `npm run log:append` 分配**,一经写下不再变更。

写 `ripples` 的判断标准 —— 问三个问题:改了这里,**谁的假设失效了**?**谁必须跟着改**?
**下次谁会因为不知道这件事而踩坑**?答不出就写 `无`,不要留空。

**追加条目必须用 `npm run log:append`。** 不要「读整个文件 → 拼接 → 整文件写回」:
这个仓库可能有多个写入方(你、用户、另一个 agent 会话),整文件写回会静默吃掉别人的条目。

**两级分块,不要混淆:**

- 按 `##`(天)聚合是给汇总用的粒度;
- **外部 RAG 索引请按 `###` 切块**,一条条目一个 chunk。按 `##` 切会把一整天糊成一块。
- 每天的条目数没有上限;条目多的日子不要合并写,宁可多开几条 `###`。

---
