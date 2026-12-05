# 安全策略

## 支持范围

只维护最新版本。请先确认问题能在最新代码上复现。

## 报告安全问题

**不要开公开 Issue。**

请使用 GitHub 的 [Private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)（仓库 Security 标签页 → Report a vulnerability），或直接联系仓库维护者。

报告里请包含：

- 受影响的版本 / commit
- 复现步骤或 PoC
- 影响范围（例如能否读取页面数据、能否执行脚本、能否泄露 API Key）
- 你建议的修复方式（可选）

## 重点关注

- AI 返回内容中的 XSS（Markdown 渲染、链接、图片）
- 页面上下文抓取是否越界读取敏感输入框
- API Key 是否可能被页面脚本读取
- 权限是否被滥用（尤其是 `proxy`、`<all_urls>`）
- 依赖（`marked`、`DOMPurify`）的已知漏洞

## 设计约束

- API Key 只存在 `chrome.storage.local`
- 不加载远程代码
- AI 输出先经 DOMPurify，再插入页面
- 不把页面内容发送到开发者服务器
