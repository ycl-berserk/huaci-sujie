# 划词速解 (SelectExplain)

选中网页上的文字，点一下，得到一段用大白话讲清楚的 AI 解释。为阅读 HTML/CSS/JS 教程、MDN 文档和技术博客设计。

Select text on any page and get a concise, plain-language AI explanation. Built for reading web-dev tutorials.

![截图](docs/screenshot.png)

## 特点

- **选中即出现按钮**：选区右侧浮出「✦ 解释」，点一下直接出结果，不需要二级菜单
- **自动带上下文**：页面标题、选中位置附近的正文（约 2600 字）、所在代码块（约 2200 字），避免只看到一个词就瞎猜
- **大白话提示词**：先说「这是什么、解决什么问题」，术语随手解释，能打比方就打比方，控制在 3-5 句
- **默认 DeepSeek V4.1 Flash**：`deepseek-flash`；划词后旁边有「联网」开关，默认关闭，需要时再开。也可以换成任何 OpenAI 兼容接口
- **联网来源**：联网回答会在底部列出来源链接，方便核对
- **黑白卡片**：白底黑字，Markdown 样式与站点隔离，暗色页面里也不会白底白字
- **安全渲染**：AI 返回的 HTML 先经 DOMPurify 清理，再插入页面
- **可追问、可复制、有历史记录**；支持自定义提示词和提示词模板
- **快捷键**：选中后 `Alt + A`
- **右键菜单**：选中 → 右键 →「解释选中内容」

## 安装

### Chrome / Edge 开发者模式

1. 下载或克隆本仓库
2. 打开 `chrome://extensions/`（Edge 是 `edge://extensions/`）
3. 打开「开发者模式」
4. 点「加载已解压的扩展程序」，选择本仓库目录
5. 点扩展图标 → 设置 → 填 API Key → 保存
6. **刷新正在阅读的网页**（内容脚本只在页面加载时注入）

> 修改代码后，在扩展卡片上点 ↻，再刷新网页。

## 配置

默认已经填好 DeepSeek 的地址和模型，只需要填 Key：

- API 地址：`https://api.deepseek.com/chat/completions`
- 模型：`deepseek-flash`（DeepSeek-V4.1-Flash-1017）
- Key：<https://platform.deepseek.com/api_keys>

也可以换成其他兼容 OpenAI Chat Completions 的服务：

| 服务 | API 地址 | 模型示例 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/chat/completions` | `deepseek-flash` / `deepseek-v4-pro` |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | 按 OpenRouter 的模型名 |
| Ollama | `http://localhost:11434/v1/chat/completions` | `qwen2.5:7b` 等本地模型 |

模型不在下拉框里时，选「自定义」手动填模型名。

### 联网搜索

划词后，选区右侧除了「解释」还有一个「联网」开关，**默认关闭**：

- 不点「联网」直接解释：不联网，thinking 关闭，速度最快
- 点一下「联网」变成黑底，再点「解释」：调用 DeepSeek `deepseek_web_search`，同时开启 thinking
- 每次解释后开关会自动回到关闭，避免下一次误联网
- 结果卡片底部也有「联网重答」，可以直接用联网重跑当前问题
- 目前仅 DeepSeek V4.1 Flash（`deepseek-flash`）支持；换成其他模型或服务商会按普通模式回答
- 搜索和抓取本身不计费，只消耗模型 token；回答底部的「来源」来自 API 返回的 citations

### 提示词

设置页的「默认提示词」会拼在选中文字前面，决定回答风格。默认是：

> 用大白话解释我选中的内容：先用一句话说清它是什么、解决什么问题，需要前置概念就先用半句补上；术语要顺手解释，能打比方就打比方；再说明它在这里的作用，控制在 3-5 句。不要复述原文；如果只是一个词，按它在当前页面里的意思解释，不要背词典；信息不足时先说明能判断到什么程度，不要硬猜。

想更短就把「3-5 句」改成「1-2 句」。

## 隐私

**扩展没有自己的服务器。** 选中文字、页面标题、附近正文和代码块会直接发送到你自己配置的 API 地址；开启联网搜索时，模型还会把搜索词发给 DeepSeek 执行搜索。API Key 只保存在本机 `chrome.storage.local`，不会上传到其他地方，也没有埋点统计。

离开这台电脑前，可以在设置里清空 Key，或直接卸载扩展。

详见 [PRIVACY.md](PRIVACY.md)。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存设置、API Key、提示词和历史记录 |
| `contextMenus` | 右键菜单「解释选中内容」 |
| `scripting` | 内容脚本未注入时按需注入 |
| `tabs` | 向当前标签页发送消息 |
| `clipboardWrite` | 复制解释结果 |
| `alarms` | 定期清理历史记录 |
| `<all_urls>` | 在任意网页显示划词按钮，并请求你配置的 API |

本仓库保留了原项目的备忘录、编码/解码和发包工具。它们和划词解释无关；如果你只需要核心功能，可以删除对应标签页和相关代码。

## 开发

无构建步骤，原生 JS + Manifest V3。

```bash
npm run check   # 检查 JS 语法、manifest 和资源文件
```

目录结构：

```
manifest.json     扩展清单
background.js     右键菜单、快捷键、API 请求、模型/提示词迁移
content.js        选区检测、上下文抓取、结果卡片、Markdown 渲染
content.css       注入页面的样式
popup.html/js     设置、备忘录、提示词、对话、历史、小工具
history.html/js   历史记录页
marked.min.js     Markdown 解析（MIT）
purify.min.js     HTML 清理（Apache-2.0 / MPL-2.0）
images/           图标
scripts/check.mjs 本地检查脚本
```

## 已知限制

- 解释是一次性返回，不是流式输出
- 选区在 iframe、Shadow DOM 或输入框里时不会触发按钮
- 页面上下文最多约 2600 字，代码块约 2200 字；超长内容会截断
- 解释质量取决于你配置的模型；AI 可能出错，重要内容请自行核对
- API 费用由使用者自己承担

## 致谢

本项目基于 [Ed1s0nZ/loopy_search](https://github.com/Ed1s0nZ/loopy_search)（MIT）修改，已更换名称、图标和交互，重做了上下文抓取与 Markdown 渲染。

第三方依赖：

- [marked](https://github.com/markedjs/marked) — MIT
- [DOMPurify](https://github.com/cure53/DOMPurify) — Apache-2.0 / MPL-2.0

完整许可见 [LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## License

MIT
