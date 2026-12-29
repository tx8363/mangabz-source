# Mangabz 漫画源（Venera / Venera-Next）

针对 `https://www.mangabz.com/` 编写的漫画源，支持搜索、探索、题材分类、漫画详情、完整章节目录与章节图片阅读。

## 一键导入（源仓库 JSON 地址）

在 Venera / Venera-Next 的「漫画源 → 添加来源」粘贴下面任意一个地址，预览出现 **Mangabz 1.0.0** 后勾选安装：

- jsDelivr（国内较快）：`https://cdn.jsdelivr.net/gh/tx8363/mangabz-source@main/index.json`
- GitHub Raw：`https://raw.githubusercontent.com/tx8363/mangabz-source/main/index.json`

## 直接导入 JS 脚本

在「漫画源 → 添加来源」粘贴脚本地址，或从文件导入本仓库的 `mangabz.js`：

- `https://cdn.jsdelivr.net/gh/tx8363/mangabz-source@main/mangabz.js`
- `https://raw.githubusercontent.com/tx8363/mangabz-source/main/mangabz.js`

## 文件说明

| 文件 | 用途 |
| --- | --- |
| `mangabz.js` | 漫画源脚本本体 |
| `index.json` | 源仓库清单（`fileName` 相对路径指向同目录的 `mangabz.js`） |

## 功能

- **搜索**：漫画名 / 作者名，支持翻页。
- **探索**：人气、更新、完结三个分页列表。
- **分类**：题材（全部/热血/恋爱/校园/冒险/科幻/生活/悬疑/魔法/运动）+ 状态（全部/连载中/完结）+ 排序（人气/更新时间）。
- **详情**：标题、封面、作者、状态、题材、简介、完整章节目录。
- **阅读**：解析章节页签名变量，从 `chapterimage.ashx` 解码每页图片地址，自动附带站点要求的 Referer 请求头。
- **兼容性**：`minAppVersion = "1.4.0"`，旧版 Venera 与 Venera-Next 均可加载。

## 说明

- 本仓库仅提供阅读器扩展规则，不存储任何漫画内容，所有图片与文字均来自原站点。
- 站点改版或换域名时可能需要更新脚本内的 `base` 地址或选择器。
