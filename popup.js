// 划词速解设置页
const DEFAULT_API_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_MODEL = 'deepseek-flash';
const DEFAULT_PROMPT = '用大白话解释我选中的内容：先用一句话说清它是什么、解决什么问题，需要前置概念就先用半句补上；术语要顺手解释，能打比方就打比方；再说明它在这里的作用，控制在 3-5 句。不要复述原文；如果只是一个词，按它在当前页面里的意思解释，不要背词典；信息不足时先说明能判断到什么程度，不要硬猜。';

function escapeHTML(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function padZero(num) {
  return String(num).padStart(2, '0');
}

document.addEventListener('DOMContentLoaded', function() {
  const apiUrlInput = document.getElementById('apiUrl');
  const apiKeyInput = document.getElementById('apiKey');
  const modelSelect = document.getElementById('model');
  const customModelContainer = document.getElementById('customModelContainer');
  const customModelInput = document.getElementById('customModel');
  const promptInput = document.getElementById('prompt');
  const useMarkdownCheckbox = document.getElementById('useMarkdown');
  const saveHistoryCheckbox = document.getElementById('saveHistory');
  const historyRetentionSelect = document.getElementById('historyRetention');
  const maxChatHistoryInput = document.getElementById('maxChatHistory');
  const saveBtn = document.getElementById('saveBtn');
  const statusDiv = document.getElementById('status');
  const togglePasswordBtn = document.getElementById('togglePassword');
  const welcomeTip = document.getElementById('welcomeTip');
  const historyPreviewList = document.getElementById('historyPreviewList');
  const viewAllHistoryBtn = document.getElementById('viewAllHistoryBtn');

  // 标签页
  const navTabs = document.querySelectorAll('.nav-tab');
  const tabContents = document.querySelectorAll('.tab-content');
  navTabs.forEach(function(tab) {
    tab.addEventListener('click', function() {
      navTabs.forEach(function(t) { t.classList.remove('active'); });
      tabContents.forEach(function(c) { c.classList.remove('active'); });
      tab.classList.add('active');
      const target = document.getElementById(tab.dataset.tab);
      if (target) target.classList.add('active');
      if (tab.dataset.tab === 'history') loadHistoryPreview();
    });
  });

  // 加载设置
  chrome.storage.local.get({
    apiUrl: DEFAULT_API_URL,
    model: DEFAULT_MODEL,
    customModel: '',
    prompt: DEFAULT_PROMPT,
    useMarkdown: true,
    saveHistory: true,
    historyRetention: 7,
    maxChatHistory: 20
  }, function(items) {
    apiUrlInput.value = items.apiUrl;
    modelSelect.value = items.model;
    if (!modelSelect.value) modelSelect.value = DEFAULT_MODEL;
    customModelInput.value = items.customModel;
    promptInput.value = items.prompt;
    useMarkdownCheckbox.checked = items.useMarkdown;
    saveHistoryCheckbox.checked = items.saveHistory;
    historyRetentionSelect.value = String(items.historyRetention);
    maxChatHistoryInput.value = items.maxChatHistory;
    customModelContainer.style.display = modelSelect.value === 'custom' ? 'block' : 'none';
  });

  chrome.storage.local.get({ apiKey: '' }, function(items) {
    apiKeyInput.value = items.apiKey;
    if (welcomeTip) welcomeTip.style.display = items.apiKey ? 'none' : 'block';
  });

  modelSelect.addEventListener('change', function() {
    customModelContainer.style.display = this.value === 'custom' ? 'block' : 'none';
  });

  if (togglePasswordBtn) {
    togglePasswordBtn.addEventListener('click', function() {
      if (apiKeyInput.type === 'password') {
        apiKeyInput.type = 'text';
        togglePasswordBtn.textContent = '隐藏';
      } else {
        apiKeyInput.type = 'password';
        togglePasswordBtn.textContent = '显示';
      }
    });
  }

  // 保存
  saveBtn.addEventListener('click', function() {
    const model = modelSelect.value;
    const actualModel = model === 'custom' ? customModelInput.value.trim() : model;
    const maxChatHistory = parseInt(maxChatHistoryInput.value, 10) || 20;
    const days = parseInt(historyRetentionSelect.value, 10) || 7;

    chrome.storage.local.set({ apiKey: apiKeyInput.value }, function() {
      chrome.storage.local.set({
        apiUrl: apiUrlInput.value.trim(),
        model: model,
        customModel: customModelInput.value.trim(),
        prompt: promptInput.value,
        actualModel: actualModel,
        useMarkdown: useMarkdownCheckbox.checked,
        saveHistory: saveHistoryCheckbox.checked,
        historyRetention: days,
        maxChatHistory: maxChatHistory
      }, function() {
        if (welcomeTip) welcomeTip.style.display = apiKeyInput.value ? 'none' : 'block';
        statusDiv.style.display = 'block';
        chrome.runtime.sendMessage({ action: 'updateHistoryRetention', days: days });
        setTimeout(function() { statusDiv.style.display = 'none'; }, 1500);
      });
    });
  });

  function loadHistoryPreview() {
    chrome.storage.local.get('searchHistory', function(data) {
      const history = data.searchHistory || [];
      if (history.length === 0) {
        historyPreviewList.innerHTML = '<div class="history-preview-empty">暂无历史记录</div>';
        return;
      }
      history.sort(function(a, b) { return b.timestamp - a.timestamp; });
      historyPreviewList.innerHTML = '';
      history.slice(0, 5).forEach(function(item) {
        const date = new Date(item.timestamp);
        const formatted = date.getFullYear() + '-' + padZero(date.getMonth() + 1) + '-' + padZero(date.getDate()) + ' ' + padZero(date.getHours()) + ':' + padZero(date.getMinutes());
        const query = String(item.query || '');
        const queryText = query.length > 50 ? query.slice(0, 50) + '...' : query;
        const row = document.createElement('div');
        row.className = 'history-preview-item';
        row.innerHTML = '<div class="history-preview-query">' + escapeHTML(queryText) + '</div>'
          + '<div class="history-preview-date">' + formatted + '</div>';
        historyPreviewList.appendChild(row);
      });
    });
  }

  viewAllHistoryBtn.addEventListener('click', function() {
    chrome.tabs.create({ url: 'history.html' });
  });

  loadHistoryPreview();
});
