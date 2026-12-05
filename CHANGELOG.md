# 更新日志

## [1.5.0] - 2026-12-05

开源准备版本。

### 安全

- Markdown 渲染接入 DOMPurify，移除 AI 输出中的脚本、样式、iframe、事件属性
- 去掉会误删行内空格的 HTML 压缩正则
- 明确「API Key 只存本地、内容发送到用户自配 API」的隐私说明

### 新增

- 首次使用引导和隐私提示
- `PRIVACY.md`、`SECURITY.md`、`CONTRIBUTING.md`、`THIRD_PARTY_NOTICES.md`
- `npm run check` 本地检查脚本
- GitHub Actions：CI 检查和 tag 自动打包
- README 截图和完整安装/配置说明

### 变更

- 卡片与 Markdown 改为纯黑白：白底黑字，去掉灰色代码块和彩色高亮
- Markdown 容器换用唯一类名 `ai-md-body`，避免被站点样式污染
- 结果卡片停靠右侧，减少遮挡正文

## [1.4.0] - 2026-12-05

- 结果卡片全黑白化：黑底标题栏、白底内容、黑字、黑白按钮
- 划词按钮改为黑底白字

## [1.3.1] - 2026-12-05

- Markdown 内文字统一黑色，加粗恢复 700 字重
- 用内联样式兜底，防止站点主题把文字染灰

## [1.3.0] - 2026-12-05

- 修复 Markdown 与站点样式冲突（`markdown-body` 类名撞车）
- 去掉重复的 `pre-wrap` 和 106px 边距
- 修复切换 Markdown / 纯文本后排版不恢复

## [1.2.0] - 2026-12-05

- 重写系统提示词：先说是什么、补前置概念、术语解释、打比方、3-5 句
- 内容不足时明确说明，不硬猜
- 旧默认提示词自动迁移，自定义提示词不覆盖

## [1.1.0] - 2026-12-05

- 右键菜单改为一级「解释选中内容」
- 划词按钮改为「✦ 解释」胶囊
- DeepSeek 模型更新为 `deepseek-flash`（V4.1-Flash-1017）
- 自动迁移 `deepseek-chat` / `deepseek-reasoner`
- 关闭 DeepSeek 思考模式，缩短响应时间

## [1.0.0] - 2026-12-04

- 基于 [loopy_search](https://github.com/Ed1s0nZ/loopy_search) 的个人修改版
- 更换名称和图标
- 实现可用的划词浮动按钮
- 增加页面上下文和代码块抓取
- 默认接入 DeepSeek，精简提示词
