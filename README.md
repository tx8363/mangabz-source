# Mangabz 漫画源（Venera / Venera-Next）

针对 `https://www.mangabz.com/` 编写的漫画源，支持搜索、探索、题材分类、详情、完整章节目录与章节图片阅读。

## 一键导入

- **源仓库 JSON（推荐用 GitHub Raw，实时不缓存）**：`https://raw.githubusercontent.com/tx8363/mangabz-source/main/index.json`
- 源仓库 JSON（jsDelivr，国内较快，但 `@main` 有缓存延迟）：`https://cdn.jsdelivr.net/gh/tx8363/mangabz-source@main/index.json`
- 直接导入脚本：`https://raw.githubusercontent.com/tx8363/mangabz-source/main/mangabz.js`

导入步骤（MyComic / MyDouyin）：漫画 → 漫源管理 → 订阅漫源仓库 (index.json) → 粘贴上面的 index.json 地址 → 添加仓库 → 在 Mangabz 条目上点「安装」。
（Venera / Venera-Next：设置 → 漫画源 → 添加来源 → 粘贴地址 → 安装。）

## 自动更新（不需要手工维护）

仓库内置了自动更新工具 `auto-update/`，以后站点改版只需要：

1. 修改仓库根目录的 `mangabz.js`（版本号不用管，脚本会自动 +1；想自己指定新版本号也行）。
2. 在仓库目录运行任意一个：
   - `auto-update\自动更新.bat`（双击，最简单）
   - `node auto-update/auto-update.mjs`
3. 脚本会自动：探测可用代理/网络 → 内容有变化则递增版本号（`mangabz.js` 与 `index.json` 两处一致）→ 提交并 push 到 GitHub `main` → 刷新 jsDelivr 缓存 → 校验 GitHub 上的内容 → 同步到本机 MyComic 的已安装源。

`auto-update/静默启动看门狗.vbs` 会启动一个隐藏看门狗（`watch-update.ps1`）：每次开机自动运行，之后每 5 秒检查一次，发现 `mangabz.js` / `index.json` / `README.md` 被改动就自动执行上面的流程。运行日志在 `auto-update/auto-update.log`。

## 文件说明

| 文件 | 用途 |
| --- | --- |
| `mangabz.js` | 漫画源脚本本体（模块入口） |
| `index.json` | 源仓库清单（`fileName` 相对路径指向同目录的 `mangabz.js`） |
| `auto-update/` | 自动更新工具（Node 脚本 + 双击 bat + 看门狗） |

## 功能

- **搜索**：漫画名 / 作者名，支持翻页。
- **探索**：人气、更新、完结三个分页列表。
- **分类**：题材（全部/热血/恋爱/校园/冒险/科幻/生活/悬疑/魔法/运动）+ 状态（全部/连载中/完结）+ 排序（人气/更新时间）。
- **详情**：标题、封面、作者、状态、题材、简介、完整章节目录。
- **阅读**：解析章节页签名变量，从 `chapterimage.ashx` 解码每页图片地址，自动附带站点要求的 Referer 请求头。
- **兼容性**：`minAppVersion = "1.4.0"`，旧版 Venera 与 Venera-Next 均可加载。

## 说明

- 本仓库仅提供阅读器扩展规则，不存储任何漫画内容，所有图片与文字均来自原站点。
- 站点改版或换域名时，更新 `mangabz.js` 后运行自动更新即可，不需要手工改 `index.json`。

<!-- watcher-encoding-test -->
