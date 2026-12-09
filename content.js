// 全局变量
let aiSearchResult = null;
let aiSearchButton = null;
let selectedText = '';
let selectionContext = ''; // 选中位置附近的页面内容
let rawResult = ''; // 存储原始结果文本
let currentCitations = []; // 当前回答的联网来源
let isMarkdownMode = true; // 默认使用Markdown模式
let currentSearchId = null; // 当前搜索的ID
let conversationHistory = []; // 存储对话历史

// 默认配置：开箱即用 DeepSeek
const DEFAULT_API_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_MODEL = 'deepseek-flash';
const DEFAULT_PROMPT = '用大白话解释我选中的内容：先用一句话说清它是什么、解决什么问题，需要前置概念就先用半句补上；术语要顺手解释，能打比方就打比方；再说明它在这里的作用，控制在 3-5 句。不要复述原文；如果只是一个词，按它在当前页面里的意思解释，不要背词典；信息不足时先说明能判断到什么程度，不要硬猜。';

// 生成唯一ID
function generateId() {
  return 'search_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// 初始化时读取用户设置
chrome.storage.local.get({
  useMarkdown: true
}, function(items) {
  isMarkdownMode = items.useMarkdown;
});

// 创建划词按钮
function createAISearchButton() {
  // 如果按钮已存在，先移除旧的按钮
  if (aiSearchButton) {
    if (aiSearchButton.parentNode) {
      aiSearchButton.parentNode.removeChild(aiSearchButton);
    }
    aiSearchButton = null;
  }

  // 外层容器：解释 + 联网开关
  const wrapper = document.createElement('div');
  wrapper.className = 'ai-search-actions';

  // 解释按钮
  const button = document.createElement('div');
  button.className = 'ai-search-button';
  button.title = '解释选中内容（Alt+A）';
  button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l1.9 6.1 6.1 1.9-6.1 1.9L12 18.2l-1.9-6.1L4 10.2l6.1-1.9L12 2.2z" fill="#fff"/></svg><span>解释</span>';

  // 添加波纹效果
  button.addEventListener('mousedown', function(e) {
    // 阻止默认行为，避免点击按钮时清空页面选区
    e.preventDefault();
    e.stopPropagation();
    this.style.transform = 'scale(0.95)';
  });

  button.addEventListener('mouseup', function(e) {
    this.style.transform = 'scale(1.1)';
  });

  button.addEventListener('mouseleave', function(e) {
    this.style.transform = '';
  });

  button.addEventListener('click', handleAISearchButtonClick);

  wrapper.appendChild(button);
  document.body.appendChild(wrapper);

  // 更新全局变量
  aiSearchButton = wrapper;

  return wrapper;
}


// 处理划词按钮点击事件
function handleAISearchButtonClick(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }

  // 扩展被重载/移动后，旧页面里的内容脚本会失联；先给出明确提示
  if (!chrome.runtime || !chrome.runtime.id) {
    createAISearchResultWindow();
    showErrorState('扩展已更新', '请刷新当前页面（Ctrl+F5）后再试。');
    hideAISearchButton();
    return;
  }

  if (selectedText) {
    // 确保选中的文本保留换行符
    selectedText = selectedText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // 第一次解释始终不联网；需要联网时用结果卡片里的「联网重答」
    searchWithAI(selectedText);
  }
  hideAISearchButton();
}

// 显示划词按钮（贴在选区右侧，避开 Edge 的迷你菜单）
function showAISearchButton(rect) {
  const button = createAISearchButton();
  const width = button.offsetWidth || 72;
  const height = button.offsetHeight || 30;
  const gap = 8;
  const viewportRight = window.scrollX + window.innerWidth;
  const viewportBottom = window.scrollY + window.innerHeight;

  let left = rect.right + window.scrollX + gap;
  if (left + width > viewportRight - 4) {
    left = rect.left + window.scrollX - width - gap;
  }
  if (left < window.scrollX + 4) {
    left = viewportRight - width - 8;
  }

  let top = rect.top + window.scrollY + (rect.height - height) / 2;
  top = Math.min(Math.max(window.scrollY + 4, top), viewportBottom - height - 8);

  button.style.left = `${left}px`;
  button.style.top = `${top}px`;
}

// 隐藏划词按钮
function hideAISearchButton() {
  if (aiSearchButton && aiSearchButton.parentNode) {
    aiSearchButton.parentNode.removeChild(aiSearchButton);
    aiSearchButton = null;
  }
}

// 抓取选中位置附近的页面内容，供模型判断语境
function buildPageContext(text) {
  try {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return '';

    const range = sel.getRangeAt(0);
    let node = range.commonAncestorContainer;
    if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
    if (!node || !node.closest) return '';

    const chunks = [];
    const title = (document.title || '').trim();
    if (title) chunks.push('页面标题：' + title.slice(0, 160));

    // 选中的是代码时，把整个代码块带上
    const codeEl = node.closest('pre, code');
    if (codeEl) {
      let code = (codeEl.innerText || '').trim();
      if (code) {
        if (code.length > 2200) code = code.slice(0, 2200) + '\n…（已截断）';
        chunks.push('选中文字所在的代码块：\n' + code);
      }
    }

    // 最近的正文容器，围绕选中位置截取一段
    const container = node.closest('article, main, [role="main"], .markdown-body, .post, .entry-content, .article-content, section') || document.body;
    let section = (container.innerText || '').replace(/\r/g, '');
    section = section.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (section.length > 2600) {
      const needle = (text || '').trim().slice(0, 40);
      const at = needle ? section.indexOf(needle) : -1;
      if (at > -1) {
        const start = Math.max(0, at - 900);
        section = (start > 0 ? '…' : '') + section.slice(start, start + 2600) + '…';
      } else {
        section = section.slice(0, 2600) + '…';
      }
    }
    if (section) chunks.push('选中位置附近的内容：\n' + section);

    return chunks.join('\n\n');
  } catch (error) {
    console.debug('读取页面上下文失败:', error);
    return '';
  }
}

// 选中文字后显示划词按钮
document.addEventListener('mouseup', function(e) {  if (e.target && e.target.closest) {
    if (e.target.closest('.ai-search-result, .ai-search-actions, .ai-translation-options, input, textarea, [contenteditable="true"]')) {
      return;
    }
  }

  // 等浏览器先完成选区更新
  setTimeout(function() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) {
      hideAISearchButton();
      return;
    }

    let text = sel.toString().trim();
    if (!text || text.length < 2) {
      hideAISearchButton();
      return;
    }
    if (text.length > 6000) {
      text = text.slice(0, 6000) + '\n…（已截断）';
    }

    selectedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    selectionContext = buildPageContext(selectedText);

    const range = sel.getRangeAt(0);
    const rects = Array.from(range.getClientRects()).filter(r => r.width || r.height);
    const rect = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) {
      hideAISearchButton();
      return;
    }

    showAISearchButton(rect);
  }, 10);
}, true);

// 点击别处时收起按钮
document.addEventListener('mousedown', function(e) {
  if (e.target && e.target.closest && e.target.closest('.ai-search-actions')) return;
  hideAISearchButton();
}, true);

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') hideAISearchButton();
});

// 添加继续提问区域的样式
function addContinueAskStyles() {
  // 检查是否已经添加过样式
  if (document.querySelector('#ai-continue-ask-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'ai-continue-ask-styles';
  style.textContent = `
    .ai-continue-ask-area {
      padding: 10px 15px;
      border-top: 1px solid #eee;
      display: flex;
      gap: 10px;
      align-items: center;
      background: #f8f9fa;
    }
    
    .ai-continue-ask-input {
      flex: 1;
      height: 36px;
      padding: 8px 12px;
      border: 1px solid #ddd;
      border-radius: 4px;
      resize: none;
      font-size: 14px;
      line-height: 20px;
      background: white;
      overflow: hidden;
      box-sizing: border-box;
      -webkit-resize: none;  /* Safari 和 Chrome */
      -moz-resize: none;    /* Firefox */
      appearance: none;     /* 移除默认外观 */
    }
    
    .ai-continue-ask-input:focus {
      outline: none;
      border-color: #1a73e8;
      box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.2);
    }
    
    .ai-continue-ask-button {
      width: 80px;
      padding: 8px 0;
      background-color: #1a73e8;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      transition: background-color 0.2s;
      height: 36px;
      white-space: nowrap;
      text-align: center;
      box-sizing: border-box;
    }
    
    .ai-continue-ask-button:hover {
      background-color: #1557b0;
    }
    
    .ai-continue-ask-button:active {
      transform: scale(0.98);
    }
  `;
  document.head.appendChild(style);
}

// 创建AI搜索结果窗口
function createAISearchResultWindow() {
  // 确保样式已添加
  addContinueAskStyles();
  addResizeStyles();

  // 如果已存在旧窗口，先保存其位置并安全移除
  let oldTop, oldLeft, oldWidth, oldHeight;
  if (aiSearchResult) {
    try {
      const rect = aiSearchResult.getBoundingClientRect();
      // 窗口是 position:fixed，应该用视口坐标
      oldTop = rect.top;
      oldLeft = rect.left;
      oldWidth = rect.width;
      oldHeight = rect.height;
      
      // 检查节点是否真的在文档中
      if (document.body.contains(aiSearchResult)) {
        document.body.removeChild(aiSearchResult);
      }
    } catch (e) {
      console.error('移除旧窗口时出错:', e);
    }
    aiSearchResult = null;
  }

  // 创建新窗口
  const newWindow = document.createElement('div');
  newWindow.className = 'ai-search-result';
  
  // 使用保存的位置或默认位置
  if (oldTop !== undefined && oldLeft !== undefined) {
    newWindow.style.top = oldTop + 'px';
    newWindow.style.left = oldLeft + 'px';
    if (oldWidth) newWindow.style.width = oldWidth + 'px';
    if (oldHeight) newWindow.style.height = oldHeight + 'px';
  } else {
    // 默认停靠在右侧，尽量不挡住正在阅读的正文
    const panelWidth = Math.min(480, Math.max(320, window.innerWidth - 32));
    const panelHeight = Math.min(460, Math.max(300, window.innerHeight - 48));
    newWindow.style.width = panelWidth + 'px';
    newWindow.style.height = panelHeight + 'px';
    newWindow.style.top = '24px';
    newWindow.style.left = Math.max(16, window.innerWidth - panelWidth - 24) + 'px';
  }
  
  aiSearchResult = newWindow;
  
  // 添加调整大小的把手
  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'ai-search-result-resize-handle';
  
  // 实现调整大小的功能
  let isResizing = false;
  let startX, startY, startWidth, startHeight;
  
  resizeHandle.addEventListener('mousedown', function(e) {
    isResizing = true;
    startX = e.clientX;
    startY = e.clientY;
    startWidth = aiSearchResult.offsetWidth;
    startHeight = aiSearchResult.offsetHeight;
    
    // 防止拖动时选中文本
    e.preventDefault();
    document.body.style.userSelect = 'none';
  });
  
  document.addEventListener('mousemove', function(e) {
    if (!isResizing) return;
    
    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;
    
    // 计算新的宽度和高度，设置最小值
    const newWidth = Math.max(300, startWidth + deltaX);
    const newHeight = Math.max(200, startHeight + deltaY);
    
    // 更新窗口大小
    aiSearchResult.style.width = newWidth + 'px';
    aiSearchResult.style.height = newHeight + 'px';
  });
  
  document.addEventListener('mouseup', function() {
    if (isResizing) {
      isResizing = false;
      document.body.style.userSelect = '';
    }
  });
  
  // 创建基础结构
  const header = document.createElement('div');
  header.className = 'ai-search-result-header';
  
  const title = document.createElement('span');
  title.textContent = '划词速解';
  header.appendChild(title);
  
  const closeButton = document.createElement('span');
  closeButton.className = 'ai-search-result-close';
  closeButton.textContent = '×';
  closeButton.addEventListener('click', hideAISearchResultWindow);
  header.appendChild(closeButton);
  
  // 添加拖动功能
  let isDragging = false;
  let startTop;
  let startLeft;

  header.addEventListener('mousedown', function(e) {
    if (e.target === closeButton) return;
    
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    const rect = aiSearchResult.getBoundingClientRect();
    
    // 如果有transform，先移除并设置实际位置
    if (aiSearchResult.style.transform) {
      aiSearchResult.style.transform = 'none';
      aiSearchResult.style.top = rect.top + 'px';
      aiSearchResult.style.left = rect.left + 'px';
    }
    
    startTop = rect.top;
    startLeft = rect.left;
    
    // 防止拖动时选中文本
    e.preventDefault();
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    
    e.preventDefault();
    
    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;
    
    // 计算新位置
    const newTop = startTop + deltaY;
    const newLeft = startLeft + deltaX;
    
    // 确保窗口不会被拖出视窗
    const maxTop = window.innerHeight - aiSearchResult.offsetHeight;
    const maxLeft = window.innerWidth - aiSearchResult.offsetWidth;
    
    aiSearchResult.style.top = Math.max(0, Math.min(newTop, maxTop)) + 'px';
    aiSearchResult.style.left = Math.max(0, Math.min(newLeft, maxLeft)) + 'px';
  });

  document.addEventListener('mouseup', function() {
    isDragging = false;
    // 恢复文本选择功能
    document.body.style.userSelect = '';
  });
  
  // 创建内容区域
  const content = document.createElement('div');
  content.className = 'ai-search-result-content';
  
  // 创建继续提问区域
  const continueAskArea = document.createElement('div');
  continueAskArea.className = 'ai-continue-ask-area';
  
  const continueAskInput = document.createElement('textarea');
  continueAskInput.className = 'ai-continue-ask-input';
  continueAskInput.placeholder = '继续提问...';
  
  // 添加回车发送功能
  continueAskInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const newQuestion = this.value.trim();
      if (newQuestion) {
        // 保留用户输入中的换行符
        const formattedQuestion = newQuestion.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const contextPrompt = `基于之前的对话内容：\n${rawResult}\n\n新的问题：${formattedQuestion}`;
        this.value = '';
        // 显示加载状态
        showLoadingState('正在思考中...');
        searchWithAI(contextPrompt);
      }
    }
  });
  
  const continueAskButton = document.createElement('button');
  continueAskButton.className = 'ai-continue-ask-button';
  continueAskButton.textContent = '发送';
  continueAskButton.addEventListener('click', function() {
    const newQuestion = continueAskInput.value.trim();
    if (newQuestion) {
      // 保留用户输入中的换行符
      const formattedQuestion = newQuestion.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const contextPrompt = `基于之前的对话内容：\n${rawResult}\n\n新的问题：${formattedQuestion}`;
      continueAskInput.value = '';
      // 显示加载状态
      showLoadingState('正在思考中...');
      searchWithAI(contextPrompt);
    }
  });
  
  continueAskArea.appendChild(continueAskInput);
  continueAskArea.appendChild(continueAskButton);
  
  // 创建底部功能栏
  const footer = document.createElement('div');
  footer.className = 'ai-search-result-footer';
  
  const actions = document.createElement('div');
  actions.className = 'ai-search-result-actions';
  
  // 添加格式切换
  const formatToggle = document.createElement('div');
  formatToggle.className = 'ai-search-result-format-toggle';
  
  const markdownLabel = document.createElement('label');
  const markdownInput = document.createElement('input');
  markdownInput.type = 'radio';
  markdownInput.name = 'format';
  markdownInput.checked = isMarkdownMode;
  markdownInput.addEventListener('change', function() {
    if (this.checked) {
      isMarkdownMode = true;
      updateResultContent(rawResult);
    }
  });
  markdownLabel.appendChild(markdownInput);
  markdownLabel.appendChild(document.createTextNode('MD'));
  
  const plainTextLabel = document.createElement('label');
  const plainTextInput = document.createElement('input');
  plainTextInput.type = 'radio';
  plainTextInput.name = 'format';
  plainTextInput.checked = !isMarkdownMode;
  plainTextInput.addEventListener('change', function() {
    if (this.checked) {
      isMarkdownMode = false;
      updateResultContent(rawResult);
    }
  });
  plainTextLabel.appendChild(plainTextInput);
  plainTextLabel.appendChild(document.createTextNode('纯文本'));
  
  formatToggle.appendChild(markdownLabel);
  formatToggle.appendChild(plainTextLabel);
  actions.appendChild(formatToggle);
  
  // 点赞/踩按钮
  const ratingGroup = document.createElement('div');
  ratingGroup.className = 'ai-search-result-rating-group';
  
  const likeButton = document.createElement('button');
  likeButton.className = 'ai-search-result-action-button like-btn';
  likeButton.textContent = '有用';
  likeButton.title = '有用';
  likeButton.addEventListener('click', function() {
    rateResult(1);
    likeButton.classList.add('active');
    dislikeButton.classList.remove('active');
  });
  
  const dislikeButton = document.createElement('button');
  dislikeButton.className = 'ai-search-result-action-button dislike-btn';
  dislikeButton.textContent = '没用';
  dislikeButton.title = '没用';
  dislikeButton.addEventListener('click', function() {
    rateResult(-1);
    dislikeButton.classList.add('active');
    likeButton.classList.remove('active');
  });
  
  ratingGroup.appendChild(likeButton);
  ratingGroup.appendChild(dislikeButton);
  actions.appendChild(ratingGroup);
  
  // 联网重答按钮
  const webSearchButton = document.createElement('button');
  webSearchButton.className = 'ai-search-result-action-button';
  webSearchButton.textContent = '联网重答';
  webSearchButton.title = '用联网搜索重新回答';
  webSearchButton.addEventListener('click', function() {
    if (!selectedText) return;
    searchWithAI(selectedText, null, { webSearch: true });
  });
  actions.appendChild(webSearchButton);

  // 复制按钮
  const copyButton = document.createElement('button');
  copyButton.className = 'ai-search-result-action-button';
  copyButton.textContent = '复制';
  copyButton.addEventListener('click', function() {
    navigator.clipboard.writeText(rawResult).then(function() {
      copyButton.textContent = '已复制';
      setTimeout(function() {
        copyButton.textContent = '复制';
      }, 2000);
    });
  });
  
  actions.appendChild(copyButton);
  footer.appendChild(actions);
  
  // 添加所有元素到窗口
  aiSearchResult.appendChild(header);
  aiSearchResult.appendChild(content);
  aiSearchResult.appendChild(continueAskArea);
  aiSearchResult.appendChild(footer);
  aiSearchResult.appendChild(resizeHandle);
  
  document.body.appendChild(aiSearchResult);
  
  // 显示结果窗口
  aiSearchResult.style.display = 'block';
  
  return content;
}

// 转义为纯文本，用于没有 sanitizer 时的安全回退
function escapeHtmlText(str) {
  return String(str).replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// 渲染联网来源
function renderCitations(container) {
  if (!currentCitations || currentCitations.length === 0) return;

  const box = document.createElement('div');
  box.className = 'ai-search-result-sources';

  const title = document.createElement('div');
  title.className = 'ai-search-result-sources-title';
  title.textContent = '来源';
  box.appendChild(title);

  const list = document.createElement('ul');
  currentCitations.forEach(function(citation) {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = citation.url;
    link.textContent = citation.title || citation.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    li.appendChild(link);
    list.appendChild(li);
  });
  box.appendChild(list);

  container.appendChild(box);
}

// 更新结果内容
async function updateResultContent(result) {
  if (!result) {
    console.debug('结果为空，显示错误提示');
    showErrorState('内容为空', '抱歉，未能获取到有效的响应内容');
    return;
  }

  const content = aiSearchResult.querySelector('.ai-search-result-content');
  if (!content) {
    console.debug('找不到内容容器，显示错误提示');
    showErrorState('显示错误', '内容显示区域加载失败');
    return;
  }

  try {
    if (isMarkdownMode) {
      // 使用 marked 解析 markdown，支持表格等GFM语法
      let htmlContent = '';
      if (window.marked && window.DOMPurify) {
        // 确保换行符被正确处理
        result = result.replace(/\r\n/g, '\n'); // 统一换行符
        htmlContent = window.marked.parse(result);
        // AI 输出不可信：只保留安全的 Markdown 结构，去掉脚本、样式和事件属性
        htmlContent = window.DOMPurify.sanitize(htmlContent, {
          FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'object', 'embed', 'svg', 'math', 'video', 'audio'],
          FORBID_ATTR: ['style'],
          ALLOW_DATA_ATTR: false
        });
        
        // 修复：处理Markdown渲染后的多余换行问题
        // 1. 移除段落之间可能存在的多余空行
        htmlContent = htmlContent.replace(/<p>\s*<\/p>/g, '');
        htmlContent = htmlContent.replace(/^\s*<p>/, '<p>');
        htmlContent = htmlContent.replace(/<\/p>\s*$/, '</p>');
        htmlContent = htmlContent.replace(/<\/p>\s*<p>/g, '</p><p>');
        // 2. 移除代码块和其他元素之间可能存在的多余空行
        htmlContent = htmlContent.replace(/<\/pre>\s*<p>/g, '</pre><p>');
        htmlContent = htmlContent.replace(/<\/p>\s*<pre>/g, '</p><pre>');
        // 3. 处理列表和段落之间的空行
        htmlContent = htmlContent.replace(/<\/ul>\s*<p>/g, '</ul><p>');
        htmlContent = htmlContent.replace(/<\/ol>\s*<p>/g, '</ol><p>');
        htmlContent = htmlContent.replace(/<\/p>\s*<ul>/g, '</p><ul>');
        htmlContent = htmlContent.replace(/<\/p>\s*<ol>/g, '</p><ol>');
        // 4. 处理表格和段落之间的空行
        htmlContent = htmlContent.replace(/<\/table>\s*<p>/g, '</table><p>');
        htmlContent = htmlContent.replace(/<\/p>\s*<table>/g, '</p><table>');
        // 注意：不能全局删除标签之间的空白，否则会把相邻的行内元素粘成一个词
        htmlContent = htmlContent.replace(/<\/table>\s*$/, '</table>');
        htmlContent = htmlContent.replace(/<\/pre>\s*$/, '</pre>');
      } else {
        // 没有 marked/DOMPurify 时按纯文本安全渲染
        htmlContent = escapeHtmlText(result).replace(/\n/g, '<br>');
      }
      // 创建一个包装容器
      const markdownContainer = document.createElement('div');
      markdownContainer.className = 'ai-md-body';
      markdownContainer.innerHTML = htmlContent || '内容为空';
      // 卡片固定白底：内联强制黑色，避免站点用更高优先级的样式把字染灰
      markdownContainer.style.setProperty('color', '#000', 'important');
      markdownContainer.querySelectorAll('*').forEach(function(el) {
        el.style.setProperty('color', '#000', 'important');
        el.style.setProperty('-webkit-text-fill-color', '#000', 'important');
      });
      // 清空内容区域并添加新内容
      content.innerHTML = '';
      content.style.whiteSpace = 'normal';
      content.appendChild(markdownContainer);
    } else {
      // 纯文本模式下保留换行
      content.style.whiteSpace = 'pre-wrap';
      content.style.setProperty('color', '#000', 'important');
      content.textContent = result || '内容为空';
    }

    renderCitations(content);

    // 验证内容是否成功显示
    if (!content.textContent && !content.innerHTML) {
      throw new Error('内容渲染失败');
    }
  } catch (error) {
    console.debug('渲染内容时出错:', error);
    showErrorState('显示错误', `内容显示失败: ${error.message}`);
  }
}

// 显示加载状态
function showLoadingState(message = '正在思考中...') {
  const content = aiSearchResult.querySelector('.ai-search-result-content');
  if (!content) return;
  
  content.innerHTML = `
    <div class="ai-search-result-loading">
      <div class="ai-search-result-loading-spinner"></div>
      <div class="ai-search-result-loading-text">${message}</div>
    </div>
  `;
  
  // 确保窗口可见
  aiSearchResult.style.display = 'block';
}

// 检查网络状态并显示详细信息
function checkNetworkStatus() {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ action: 'getNetworkStatus' }, function(response) {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      
      if (response && response.status) {
        resolve(response);
      } else {
        reject(new Error('无法获取网络状态信息'));
      }
    });
  });
}


// 从 DeepSeek 响应里提取联网来源，只保留 http/https
function collectCitations(message) {
  const found = new Map();
  const add = function(url, title) {
    if (!url) return;
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    if (!found.has(url)) {
      found.set(url, { url: url, title: title || parsed.hostname });
    }
  };

  if (Array.isArray(message.annotations)) {
    message.annotations.forEach(function(a) {
      if (a && a.url_citation) add(a.url_citation.url, a.url_citation.title);
    });
  }
  if (Array.isArray(message.server_tool_calls)) {
    message.server_tool_calls.forEach(function(step) {
      (step.calls || []).forEach(function(call) {
        (call.sources || []).forEach(function(src) {
          add(src.url, src.title);
        });
        if (call.page && call.page.url) add(call.page.url, call.page.title);
      });
    });
  }

  return Array.from(found.values()).slice(0, 8);
}

// 发送API请求获取AI响应
async function fetchAIResponse(apiUrl, apiKey, model, messages, useWebSearch = false) {
  try {
    console.log('开始API请求:', { 
      url: apiUrl, 
      model: model,
      messagesCount: Array.isArray(messages) ? messages.length : 1
    });

    const isDeepSeek = /deepseek/i.test(String(model)) || /deepseek\.com/i.test(String(apiUrl));
    const canSearch = isDeepSeek && /deepseek-flash/i.test(String(model));
    const wantSearch = Boolean(useWebSearch);
    const useSearch = wantSearch && canSearch;
    const useThinking = wantSearch && isDeepSeek;

    const requestData = {
      model: model,
      messages: Array.isArray(messages) ? messages : [
        {
          role: 'user',
          content: messages
        }
      ],
      temperature: 0.3
    };

    if (isDeepSeek) {
      // 联网选项同时控制 thinking：开=思考+搜索，关=非思考
      requestData.thinking = { type: useThinking ? 'enabled' : 'disabled' };
    }
    if (useThinking) {
      // thinking 模式下 temperature 不生效
      delete requestData.temperature;
    }
    if (useSearch) {
      requestData.tools = [{ type: 'deepseek_web_search', name: 'deepseek_web_search' }];
    }
    
    // 通过 background.js 发送请求
    const response = await new Promise((resolve, reject) => {
      if (!chrome.runtime || !chrome.runtime.id) {
        reject(new Error('扩展已更新或重新加载，请刷新当前页面后再试。'));
        return;
      }
      chrome.runtime.sendMessage({
        action: 'fetchAIResponse',
        apiUrl: apiUrl,
        apiKey: apiKey,
        data: requestData
      }, response => {
        if (chrome.runtime.lastError) {
          const message = chrome.runtime.lastError.message || '';
          if (message.includes('Receiving end does not exist') || message.includes('Extension context invalidated')) {
            reject(new Error('扩展已更新或重新加载，请刷新当前页面后再试。'));
          } else {
            reject(new Error(message));
          }
        } else if (!response || !response.success) {
          reject(new Error(response?.error || '请求失败'));
        } else {
          resolve(response);
        }
      });
    });

    // 提取回复内容
    if (response.data.choices && response.data.choices.length > 0) {
      const message = response.data.choices[0].message || {};
      const content = message.content;
      if (!content) {
        throw new Error('API响应中没有找到内容');
      }
      return { success: true, content: content, citations: collectCitations(message) };
    } else {
      throw new Error('API响应格式异常，未找到有效内容');
    }
  } catch (error) {
    console.error('API请求异常:', error);
    
    // 检查是否是并发限制错误
    const errorMessage = error.message.toLowerCase();
    if (errorMessage.includes('concurrent') || 
        errorMessage.includes('concurrency') || 
        errorMessage.includes('rate limit') ||
        errorMessage.includes('请求达到最大并发数')) {
      console.log('API并发限制，等待重试');
      // 不向用户显示错误，直接返回特殊标记
      return { success: false, isRateLimit: true };
    }
    
    // 检查是否是 API 密钥错误
    if (errorMessage.includes('api key') || errorMessage.includes('apikey')) {
      throw new Error('API密钥无效，请在设置中检查并更新API密钥');
    } else if (errorMessage.includes('network') || errorMessage.includes('failed to fetch')) {
      throw new Error('网络连接失败，请检查网络设置');
    }
    
    // 其他错误正常抛出
    throw new Error(`请求失败: ${error.message}`);
  }
}

// 显示错误状态
function showErrorState(title, message) {
  console.error(`错误: ${title} - ${message}`);
  
  try {
    // 确保aiSearchResult存在
    if (!aiSearchResult || !document.body.contains(aiSearchResult)) {
      createAISearchResultWindow();
    }
    
    // 获取内容区域
    const content = aiSearchResult.querySelector('.ai-search-result-content');
    if (!content) {
      console.error('找不到内容容器');
      return;
    }
    
    // 标记错误状态
    aiSearchResult.dataset.errorState = 'true';
    
    // 隐藏加载状态
    const loadingElement = content.querySelector('.ai-search-result-loading');
    if (loadingElement) {
      loadingElement.remove();
    }
    
    content.innerHTML = `
      <div class="ai-search-result-error">
        <div class="ai-search-result-error-icon">❌</div>
        <div class="ai-search-result-error-title">${escapeHtmlText(title)}</div>
        <div class="ai-search-result-error-message">${escapeHtmlText(message)}</div>
        <button class="ai-search-result-retry-button">重试</button>
      </div>
    `;

    // 添加重试按钮的点击事件处理
    const retryButton = content.querySelector('.ai-search-result-retry-button');
    if (retryButton) {
      const retryHandler = function() {
        // 移除事件监听器
        retryButton.removeEventListener('click', retryHandler);
        
        // 清除错误状态
        delete aiSearchResult.dataset.errorState;
        
        // 如果存在已选中的文本,重新执行查询
        if (selectedText) {
          searchWithAI(selectedText);
        }
      };
      retryButton.addEventListener('click', retryHandler);
    }
    
    // 确保窗口可见
    if (aiSearchResult) {
      aiSearchResult.style.display = 'block';
    }
    
  } catch (error) {
    console.error('显示错误状态时出错:', error);
  }
}

// 清理资源函数
function cleanupResources() {
  try {
    // 清理 DOM 元素
    if (aiSearchResult && aiSearchResult.parentNode) {
      aiSearchResult.parentNode.removeChild(aiSearchResult);
    }
    
    // 重置全局变量
    aiSearchResult = null;
    selectedText = '';
    rawResult = '';
    currentCitations = [];
    currentSearchId = null;
    
    // 清理事件监听器
    const retryButton = document.querySelector('.ai-search-result-retry-button');
    if (retryButton) {
      retryButton.replaceWith(retryButton.cloneNode(true));
    }
    
  } catch (error) {
    console.error('清理资源时出错:', error);
  }
}

// 评价结果
function rateResult(rating) {
  if (!currentSearchId) return;
  
  chrome.storage.local.get('searchHistory', function(data) {
    const history = data.searchHistory || [];
    const index = history.findIndex(item => item.id === currentSearchId);
    
    if (index !== -1) {
      // 如果已经有相同评分，则取消评分
      if (history[index].rating === rating) {
        history[index].rating = 0;
      } else {
        history[index].rating = rating;
      }
      
      chrome.storage.local.set({ searchHistory: history });
    }
  });
}

// 用AI搜索所选文本
function searchWithAI(text, template = null, options = {}) {
  const requestWebSearch = Boolean(options && options.webSearch);
  const isFollowUp = text.startsWith('基于之前的对话内容');
  // 立即显示窗口和加载状态
  if (!aiSearchResult) {
    createAISearchResultWindow();
    conversationHistory = []; // 新对话时重置历史
  } else if (!isFollowUp) {
    conversationHistory = []; // 重新划词时不要带上一次的内容
  }
  currentCitations = [];
  showLoadingState('正在思考中...');
  chrome.storage.local.get({
    apiUrl: DEFAULT_API_URL,
    model: DEFAULT_MODEL,
    customModel: '',
    prompt: DEFAULT_PROMPT,
    actualModel: DEFAULT_MODEL,
    useMarkdown: true,
    saveHistory: true,
    maxChatHistory: 20 // 默认最大对话历史数量
  }, function(items) {
    chrome.storage.local.get({ apiKey: '' }, async function(localItems) {
      if (!localItems.apiKey) {
        showErrorState('API密钥未设置', '请先在扩展设置中配置API密钥');
        return;
      }
      const modelName = items.actualModel || items.model;
      const willSearch = requestWebSearch
        && /deepseek-flash/i.test(String(modelName));
      if (willSearch) {
        showLoadingState('正在联网搜索...');
      }
      try {
        // 构建提示词
        let finalPrompt;
        let messages = [];
        if (text.startsWith('基于之前的对话内容')) {
          // 继续提问时，使用完整的对话历史
          // 修复：确保换行符被正确保留
          const parts = text.replace('基于之前的对话内容：\n', '').split('\n\n新的问题：');
          const newQuestion = parts.length > 1 ? parts[1] : '';
          
          // 添加系统角色消息
          messages.push({
            role: 'system',
            content: '你是用大白话讲技术概念的阅读助手，请基于之前的对话回答用户的问题。避免行话；必须用术语时顺手解释，必要时打一个生活化的比方。'
              + (selectionContext ? '\n\n最初选中的位置附近的内容（仅供理解语境）：\n' + selectionContext : '')
              + (willSearch ? '\n\n如果涉及可能过时或你不确定的事实，先使用 deepseek_web_search 查证，只使用搜索到的真实信息，不要编造来源。' : '')
          });

          // 添加历史对话
          for (const history of conversationHistory) {
            messages.push({
              role: 'user',
              content: history.question
            });
            messages.push({
              role: 'assistant',
              content: history.answer
            });
          }

          // 添加新问题
          messages.push({
            role: 'user',
            content: newQuestion.replace(/\r\n/g, '\n').replace(/\r/g, '\n') // 确保换行符被正确处理
          });

          finalPrompt = newQuestion; // 用于保存历史
        } else {
          // 新对话
          // 确保文本中的换行符被正确处理
          const processedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
          const contextBlock = (selectionContext && text === selectedText)
            ? '\n\n【页面上下文，仅供理解语境，不要复述】\n' + selectionContext
            : '';
          const basePrompt = template ? template.content : items.prompt;
          const searchHint = willSearch
            ? '\n\n如果涉及可能过时、版本相关或你不确定的事实，请先联网查证，只使用搜索到的真实信息，不要编造来源。'
            : '';
          const promptText = basePrompt + '\n' + processedText + contextBlock + searchHint;
          messages = [];
          if (!template) {
            messages.push({
              role: 'system',
              content: '你是给中文读者讲技术概念的阅读助手。用户会发来网页上选中的文本，可能附带页面上下文。\n'
                + '回答时：\n'
                + '1. 先用一句大白话说清「这是什么、解决什么问题」，不要用术语开场；需要一个前置概念才能听懂，就先用半句话补上。\n'
                + '2. 必须用的术语，紧跟着用半句话或括号解释；能打生活化的比方就打一个。\n'
                + '3. 再说明它为什么存在、在这里起什么作用，让读者能和正在看的内容对上。\n'
                + '4. 总共 3-5 句。宁可少讲一个次要细节，也不要用没解释的行话凑字数。\n'
                + '5. 不复述原文，不写「值得注意的是」「总的来说」这类空话。\n'
                + '6. 如果选中内容太碎、上下文不够，先说明「仅凭这段只能判断……」，再给最可能的解释，不要硬编；如果只是一个词，优先按它在当前页面里的含义解释，不要背词典。\n'
                + '7. 代码或 HTML/CSS：说明这行在做什么、去掉它会怎样，并给 3 行以内的最小例子。'
                + (willSearch ? '\n8. 如果涉及可能过时、版本相关或你不确定的事实，先使用 deepseek_web_search 查证，只使用搜索到的真实信息，不要编造来源。' : '')
            });
          }
          messages.push({
            role: 'user',
            content: promptText
          });
          finalPrompt = text;
        }

        console.log('准备发送API请求，消息数量:', messages.length);
        
        // 获取响应
        const response = await fetchAIResponse(
          items.apiUrl,
          localItems.apiKey,
          items.actualModel,
          messages,
          requestWebSearch
        );
        
        if (!response.success) {
          // 直接抛出API返回的错误信息
          throw new Error(response.error);
        }
        
        console.log('收到API响应:', { success: response.success });
        
        if (response.content) {
          // 保存到对话历史
          conversationHistory.push({
            question: finalPrompt,
            answer: response.content
          });
          
          // 限制对话历史数量
          if (conversationHistory.length > items.maxChatHistory) {
            // 只保留最近的maxChatHistory条记录
            conversationHistory = conversationHistory.slice(-items.maxChatHistory);
            console.log(`对话历史超过${items.maxChatHistory}条，已自动清理旧记录`);
          }

          // 保存原始结果
          rawResult = response.content;
          currentCitations = response.citations || [];
          
          // 更新结果显示
          console.log('更新结果显示');
          updateResultContent(response.content);
          
          // 如果启用了历史记录保存
          if (items.saveHistory) {
            console.log('保存到历史记录');
            // 判断类型
            let type = 'select';
            if (window.location.pathname.includes('popup.html')) {
              type = 'chat';
            } else {
              type = 'select'; // 无论是否有template，全部归为select
            }
            if (text.startsWith('基于之前的对话内容')) {
              if (window.location.pathname.includes('popup.html')) {
                type = 'chat';
              } else {
                type = 'select';
              }
            }
            const historyData = {
              id: generateId(),
              query: finalPrompt,
              response: response.content,
              timestamp: Date.now(),
              type: type,
              rating: 0
            };
            // 保存到历史记录
            chrome.runtime.sendMessage({
              action: 'saveSearchHistory',
              data: historyData
            }, function(response) {
              if (chrome.runtime.lastError) {
                console.error('保存历史记录失败:', chrome.runtime.lastError);
              } else if (response && response.id) {
                console.log('历史记录保存成功，ID:', response.id);
                currentSearchId = response.id;
              }
            });
          }
        } else {
          throw new Error('API返回内容为空');
        }
      } catch (error) {
        console.error('AI搜索错误:', error);
        showErrorState('请求失败', error.message);
      }
    });
  });
}

// 监听设置变化
chrome.storage.onChanged.addListener(function(changes, namespace) {
  if (namespace === 'sync') {
    // 更新Markdown设置
    if (changes.useMarkdown) {
      isMarkdownMode = changes.useMarkdown.newValue;
      if (rawResult) {
        updateResultContent(rawResult);
      }
    }
  }
});

// 监听来自background.js的消息
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === "searchWithAI") {
    if (request.text) {
      // 确保传入的文本也处理换行符
      selectedText = request.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      selectionContext = buildPageContext(selectedText);
      searchWithAI(selectedText, request.template);
    } else if (request.useSelectedText) {
      const selection = window.getSelection();
      if (selection && selection.toString().trim()) {
        // 获取完整的选中文本，保留换行符
        selectedText = selection.toString();
        // 统一换行符为\n
        selectedText = selectedText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        selectionContext = buildPageContext(selectedText);
        searchWithAI(selectedText, request.template);
      }
    }
  } else if (request.action === "getSelectedText") {
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) {
      // 获取完整的选中文本，保留换行符
      selectedText = selection.toString();
      // 统一换行符为\n
      selectedText = selectedText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      // 使用获取到的完整文本调用searchWithAI
      selectionContext = buildPageContext(selectedText);
      searchWithAI(selectedText, request.template);
    }
  }
});

// 添加错误恢复机制
window.addEventListener('error', function(event) {
  // 记录错误到控制台
  console.debug("捕获到错误:", event.error);
  
  try {
    // 如果错误发生在AI搜索过程中，显示友好的错误提示
    if (event.error && event.error.message) {
      // 隐藏加载状态
      hideLoadingState();
      
      // 显示错误状态
      showErrorState('操作失败', '抱歉，处理过程中出现了错误。请稍后重试。');
      
      // 重置全局状态
      selectedText = '';
      rawResult = '';
      currentSearchId = null;
    }
  } catch (e) {
    console.error('错误处理失败:', e);
  }
  
  // 阻止错误继续传播
  event.preventDefault();
});

// 确保DOM加载完成后初始化
document.addEventListener('DOMContentLoaded', function() {
  console.log("内容脚本已加载");
  
  // 通知后台脚本内容脚本已加载
  try {
    chrome.runtime.sendMessage({ action: 'contentScriptLoaded' });
  } catch (error) {
    console.error("无法发送加载完成消息:", error);
  }
  
  // 初始化样式
  addContinueAskStyles();
  addResizeStyles();
  
  // 添加基础搜索结果样式
  const style = document.createElement('style');
  style.id = 'ai-search-result-base-styles';
  style.textContent = `
    .ai-search-result {
      position: fixed;
      z-index: 999999;
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
      min-width: 30vw;
      max-width: 45vw;
      width: 40vw;
      min-height: 25vh;
      max-height: 70vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .ai-search-result-content {
      flex: 1;
      overflow-y: auto;
      padding: 15px;
      min-height: 20vh;
      max-height: calc(70vh - 12vh);
      word-break: break-all;
      white-space: pre-wrap;
      overflow-wrap: break-word;
    }

    .ai-search-result-loading {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 20vh;
      padding: 2vh 2vw;
    }

    @media (max-width: 768px) {
      .ai-search-result {
        width: 85vw;
        max-width: 90vw;
        min-width: 80vw;
        max-height: 60vh;
        min-height: 30vh;
      }

      .ai-search-result-content {
        min-height: 25vh;
        max-height: calc(60vh - 12vh);
      }
    }

    /* 错误状态样式 */
    .ai-search-result-error {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      text-align: center;
      min-height: 150px;
    }
    
    .ai-search-result-error-icon {
      font-size: 32px;
      margin-bottom: 10px;
    }
    
    .ai-search-result-error-title {
      font-size: 18px;
      font-weight: bold;
      margin-bottom: 8px;
      color: #dc3545;
    }
    
    .ai-search-result-error-message {
      font-size: 14px;
      color: #666;
      margin-bottom: 15px;
      line-height: 1.5;
    }
    
    .ai-search-result-retry-button {
      padding: 8px 16px;
      background-color: #1a73e8;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      transition: background-color 0.2s;
    }
    
    .ai-search-result-retry-button:hover {
      background-color: #1557b0;
    }
    
    .ai-search-result[data-error-state="true"] .ai-continue-ask-area {
      display: none;
    }

    .ai-search-result-content pre {
      white-space: pre;
      word-break: break-all;
      overflow-x: auto;
      min-width: 100px;
      max-width: 100%;
      background-color: #f5f5f5;
      padding: 12px;
      border-radius: 4px;
      font-family: 'Fira Mono', 'Consolas', monospace;
      font-size: 13px;
      tab-size: 2;
      -moz-tab-size: 2;
      display: block;
      width: 100%;
      box-sizing: border-box;
      margin: 8px 0;
    }

    .ai-search-result-content pre code {
      background: none;
      padding: 0;
      margin: 0;
      border-radius: 0;
      border: none;
      white-space: pre;
    }

    .ai-search-result-content code {
      display: inline-block;
      padding: 2px 4px;
      font-size: 13px;
      font-family: 'Fira Mono', 'Consolas', monospace;
      background-color: #f5f5f5;
      border-radius: 3px;
      white-space: pre;
    }
  `;
  document.head.appendChild(style);
});

function addResizeStyles() {
  // 检查是否已经添加过样式
  if (document.querySelector('#ai-resize-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'ai-resize-styles';
  style.textContent = `
    .ai-search-result {
      position: fixed;
      z-index: 999999;
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
      min-width: 400px;
      max-width: 90vw;
      min-height: 200px;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      resize: both;
    }

    .ai-continue-ask-area {
      position: absolute;
      bottom: 50px;
      left: 0;
      right: 0;
      padding: 10px 15px;
      border-top: 1px solid #eee;
      display: flex;
      gap: 10px;
      align-items: center;
      background: #f8f9fa;
      height: 56px;
      box-sizing: border-box;
      z-index: 1002;
      pointer-events: auto;
    }

    .ai-continue-ask-input {
      flex: 1;
      height: 36px;
      padding: 8px 12px;
      border: 1px solid #ddd;
      border-radius: 4px;
      resize: none;
      font-size: 14px;
      line-height: 20px;
      background: white;
      overflow: hidden;
      box-sizing: border-box;
      pointer-events: auto;
    }

    .ai-continue-ask-button {
      padding: 8px 16px;
      background-color: #1a73e8;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      height: 36px;
      white-space: nowrap;
      flex-shrink: 0;
      pointer-events: auto;
    }

    .ai-continue-ask-button:hover {
      background-color: #1557b0;
    }

    .ai-search-result-footer {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 16px;
      border-top: 1px solid #eee;
      background: #f8f9fa;
      height: 50px;
      box-sizing: border-box;
      z-index: 1000;
      pointer-events: auto;
    }

    .ai-search-result-footer > div:first-child {
      white-space: nowrap;
      flex-shrink: 0;
      font-size: 14px;
      color: #666;
      margin-right: 12px;
    }

    .ai-search-result-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: nowrap;
      overflow-x: auto;
      max-width: calc(100% - 100px);
      pointer-events: auto;
    }

    .ai-search-result-format-toggle {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
      margin-right: 12px;
      pointer-events: auto;
    }

    .ai-search-result-format-toggle label {
      display: flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      cursor: pointer;
      font-size: 14px;
      color: #666;
      pointer-events: auto;
    }

    .ai-search-result-rating-group {
      display: flex;
      gap: 8px;
      flex-shrink: 0;
      pointer-events: auto;
    }

    .ai-search-result-action-button {
      white-space: nowrap;
      flex-shrink: 0;
      padding: 6px 12px;
      border: 1px solid #ddd;
      border-radius: 4px;
      background: white;
      color: #333;
      cursor: pointer;
      font-size: 14px;
      display: flex;
      align-items: center;
      gap: 4px;
      transition: all 0.2s;
      min-width: fit-content;
      pointer-events: auto;
    }

    .ai-search-result-resize-handle {
      position: absolute;
      bottom: 0;
      right: 0;
      width: 20px;
      height: 20px;
      cursor: se-resize;
      z-index: 1001;
    }

    .ai-search-result-resize-handle::before {
      content: '';
      position: absolute;
      right: 3px;
      bottom: 3px;
      width: 12px;
      height: 12px;
      border-right: 2px solid #666;
      border-bottom: 2px solid #666;
      opacity: 0.6;
    }

    .ai-search-result-resize-handle:hover::before {
      opacity: 1;
    }
  `;
  document.head.appendChild(style);
}

// 隐藏AI搜索结果窗口
function hideAISearchResultWindow() {
  if (aiSearchResult) {
    // 清除错误状态标记
    delete aiSearchResult.dataset.errorState;
    
    if (aiSearchResult.parentNode) {
      aiSearchResult.parentNode.removeChild(aiSearchResult);
    }
    aiSearchResult = null;
    
    // 重置其他全局状态
    rawResult = '';
    currentSearchId = null;
  }
}

