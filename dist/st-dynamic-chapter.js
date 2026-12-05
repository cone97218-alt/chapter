/**
 * SillyTavern Dynamic Chapter & Title
 * 仓库: https://github.com/cone97218-alt/chapter
 *
 * v2.2.0:
 * - 深度联动「主题伴侣 window.themeManager」：实时同步美化切换、支持面板内切换美化、直接解析美化 custom_css 源码
 * - 现代极简日夜双套 UI：自动感应明暗 + 手动切换，分段控件与现代开关，短文案零括号
 * - 无常驻悬浮球：原生集成酒馆左下角魔棒菜单 + 外观主题旁按钮 + Alt+C 快捷键
 * - 可视化小白交互：中文位置名 + 悬停高亮闪烁 + 页面直接点选 + 一键热更新
 */
(() => {
  'use strict';

  const VERSION = '2.2.11';
  const SCRIPT_NS = 'st-dynamic-chapter';
  const STYLE_ID = 'st-dynamic-ai-chapter-style';
  const UI_STYLE_ID = 'st-dynamic-ai-chapter-ui-style';
  const EXT_MENU_ITEM_ID = 'st-dc-ext-menu-item';
  const PANEL_ID = 'st-dc-panel-overlay';
  const PICKER_BAR_ID = 'st-dc-picker-bar';
  const HIGHLIGHT_CLASS = 'st-dc-highlight-pulse';
  const STORAGE_KEY = 'st_dynamic_chapter_config_v2';
  const CLEANUP_KEY = '__stDynamicChapterCleanup';

  const FLOOR_ATTR = 'data-ai-floor';
  const TITLE_ATTR = 'data-chapter-title';
  const HIDDEN_SPAN_CLASS = 'st-hidden-chapter-title';
  const FALLBACK_HEADER_CLASS = 'st-dc-fallback-header';
  const REPLACED_ORIG_ATTR = 'data-st-dc-orig-text';
  const REPLACED_MARK_ATTR = 'data-st-dc-replaced';

  // =========================================================================
  // 1. 内置提取预设与默认配置
  // =========================================================================

  const EXTRACTOR_PRESETS = {
    status_bar_4: {
      name: '四段式状态栏',
      desc: '识别 ✧章名|时间|地点|天气✧，提取首段并隐藏章名与竖线',
      mode: 'status_bar_4',
      pattern: '(✧)?([^|｜\\n\\r✧<>]+)([|｜])([^|｜\\n\\r✧<>]+[|｜][^|｜\\n\\r✧<>]+[|｜][^|｜\\n\\r✧<>]+)(✧)?',
      groupIndex: 2,
      hideMode: 'title_and_pipe',
    },
    bracket_cn: {
      name: '中文方括号',
      desc: '提取正文中首个【章名】并隐藏正文对应片段',
      mode: 'regex',
      pattern: '【([^】\\n\\r]{1,40})】',
      groupIndex: 1,
      hideMode: 'full',
    },
    xml_tag: {
      name: 'XML 标签',
      desc: '提取 <title> 或 <chapter> 标签内的标题文本',
      mode: 'regex',
      pattern: '<(?:title|chapter)>([^<\\n\\r]{1,50})<\\/(?:title|chapter)>',
      groupIndex: 1,
      hideMode: 'full',
    },
    markdown_heading: {
      name: '行首章节',
      desc: '提取正文开头「第X章：章名」或「Chapter X - Title」',
      mode: 'regex',
      pattern: '(?:第[一二三四五六七八九十百千万\\d]+章[：:\\s·—-]*|Chapter\\s+\\d+[：:\\s·—-]*)([^\\n\\r]{1,40})',
      groupIndex: 1,
      hideMode: 'none',
    },
    custom: {
      name: '自定义正则',
      desc: '按自定义正则表达式与捕获组提取标题',
      mode: 'regex',
      pattern: '',
      groupIndex: 1,
      hideMode: 'full',
    },
  };

  function createDefaultProfile() {
    return {
      enabled: true,
      displayMode: 'replace', // replace | fallback | both
      floorTarget: '.mes::before',
      userFloorTarget: '.mes::before',
      titleTarget: '.mes_block::after',
      aiFloorTemplate: '第 {n} 章',
      userFloorLabel: '间章',
      enableUserFloor: true,
      fallbackStyle: 'serif', // serif | magazine | minimal
      extractorPreset: 'status_bar_4',
      customPattern: '【([^】\\n\\r]{1,40})】',
      customGroupIndex: 1,
      customHideMode: 'full',
    };
  }

  function createDefaultStore() {
    return {
      perThemeProfile: true,
      uiTheme: 'auto', // auto | light | dark
      globalProfile: createDefaultProfile(),
      themeProfiles: {},
    };
  }

  // =========================================================================
  // 2. 跨沙箱文档解析与「主题伴侣 window.themeManager」深度联动
  // =========================================================================

  function resolveTargetDocument() {
    const candidates = [];
    try {
      if (window.parent && window.parent.document) candidates.push(window.parent.document);
    } catch (_) {}
    try {
      if (window.top && window.top.document && !candidates.includes(window.top.document)) {
        candidates.push(window.top.document);
      }
    } catch (_) {}
    if (!candidates.includes(document)) candidates.push(document);

    for (const d of candidates) {
      try {
        if (d && d.querySelector('#chat')) return d;
      } catch (_) {}
    }
    return candidates[0] || document;
  }

  function resolveTargetWindow(doc) {
    try {
      if (doc && doc.defaultView) return doc.defaultView;
    } catch (_) {}
    try {
      if (window.parent) return window.parent;
    } catch (_) {}
    return window;
  }

  function getThemeManager(win) {
    const candidates = [];
    if (win) candidates.push(win);
    try {
      if (window.parent && !candidates.includes(window.parent)) candidates.push(window.parent);
    } catch (_) {}
    try {
      if (window.top && !candidates.includes(window.top)) candidates.push(window.top);
    } catch (_) {}
    if (!candidates.includes(window)) candidates.push(window);

    for (const w of candidates) {
      try {
        if (w && w.themeManager && typeof w.themeManager.getActiveTheme === 'function') {
          if (typeof w.themeManager.isReady !== 'function' || w.themeManager.isReady()) {
            return w.themeManager;
          }
        }
      } catch (_) {}
    }
    return null;
  }

  function getFullChatArray(win) {
    const winCandidates = [];
    if (win) winCandidates.push(win);
    try {
      if (window.parent && !winCandidates.includes(window.parent)) winCandidates.push(window.parent);
    } catch (_) {}
    try {
      if (window.top && !winCandidates.includes(window.top)) winCandidates.push(window.top);
    } catch (_) {}
    if (!winCandidates.includes(window)) winCandidates.push(window);

    for (const w of winCandidates) {
      try {
        if (w.SillyTavern && typeof w.SillyTavern.getContext === 'function') {
          const ctx = w.SillyTavern.getContext();
          if (ctx && Array.isArray(ctx.chat) && ctx.chat.length > 0) {
            return ctx.chat;
          }
        }
      } catch (_) {}
      try {
        if (Array.isArray(w.chat) && w.chat.length > 0) {
          return w.chat;
        }
      } catch (_) {}
    }
    return null;
  }

  function detectCurrentThemeName(doc, win) {
    const tm = getThemeManager(win);
    if (tm) {
      try {
        const active = tm.getActiveTheme();
        if (active) return String(active).trim();
      } catch (_) {}
    }
    try {
      const themeSelect = doc.querySelector('#themes');
      if (themeSelect && themeSelect.value) {
        return String(themeSelect.value).trim();
      }
    } catch (_) {}
    try {
      if (win && win.power_user && win.power_user.theme) {
        return String(win.power_user.theme).trim();
      }
    } catch (_) {}
    try {
      if (win && win.SillyTavern && typeof win.SillyTavern.getContext === 'function') {
        const ctx = win.SillyTavern.getContext();
        if (ctx && ctx.powerUserSettings && ctx.powerUserSettings.theme) {
          return String(ctx.powerUserSettings.theme).trim();
        }
      }
    } catch (_) {}
    return 'default';
  }

  // 解析颜色亮度，自动判断当前酒馆是日间还是夜间模式
  function parseColorLuminance(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const s = colorStr.trim();
    const rgba = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgba) {
      const r = Number(rgba[1]);
      const g = Number(rgba[2]);
      const b = Number(rgba[3]);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    }
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    }
    return null;
  }

  function detectAutoColorScheme(doc, win) {
    const tm = getThemeManager(win);
    if (tm) {
      try {
        const active = tm.getActiveTheme();
        const detail = active && tm.getThemeDetails(active);
        if (detail && detail.main_text_color) {
          const lum = parseColorLuminance(detail.main_text_color);
          if (lum !== null) return lum < 0.45 ? 'light' : 'dark';
        }
      } catch (_) {}
    }
    try {
      const getStyle = (win && win.getComputedStyle) || window.getComputedStyle;
      const bodyColor = getStyle(doc.body).color;
      const lum = parseColorLuminance(bodyColor);
      if (lum !== null) return lum < 0.45 ? 'light' : 'dark';
    } catch (_) {}
    return 'dark';
  }

  function resolveUiTheme(doc, win, store) {
    if (store && (store.uiTheme === 'light' || store.uiTheme === 'dark')) {
      return store.uiTheme;
    }
    return detectAutoColorScheme(doc, win);
  }

  // =========================================================================
  // 3. 配置持久化
  // =========================================================================

  function loadStore(win) {
    const fallback = createDefaultStore();
    try {
      const storage = (win && win.localStorage) || window.localStorage;
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        perThemeProfile: parsed.perThemeProfile !== false,
        uiTheme: parsed.uiTheme === 'light' || parsed.uiTheme === 'dark' ? parsed.uiTheme : 'auto',
        globalProfile: { ...createDefaultProfile(), ...(parsed.globalProfile || {}) },
        themeProfiles:
          parsed.themeProfiles && typeof parsed.themeProfiles === 'object'
            ? parsed.themeProfiles
            : {},
      };
    } catch (_) {
      return fallback;
    }
  }

  function saveStore(win, store) {
    try {
      const storage = (win && win.localStorage) || window.localStorage;
      storage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function getActiveProfile(store, themeName) {
    if (!store.perThemeProfile) {
      return { ...createDefaultProfile(), ...store.globalProfile };
    }
    const themed = store.themeProfiles[themeName];
    if (themed) {
      return { ...createDefaultProfile(), ...themed };
    }
    return { ...createDefaultProfile(), ...store.globalProfile };
  }

  function updateActiveProfile(win, store, themeName, patch) {
    const current = getActiveProfile(store, themeName);
    const next = { ...current, ...patch };
    if (store.perThemeProfile) {
      store.themeProfiles[themeName] = next;
    } else {
      store.globalProfile = next;
    }
    saveStore(win, store);
    return next;
  }

  // =========================================================================
  // 4. 选择器解析与中文语义映射
  // =========================================================================

  function parseTargetSelector(rawSelector) {
    const trimmed = String(rawSelector || '').trim();
    if (!trimmed) return null;
    const pseudoMatch = trimmed.match(/^(.*?)(::?(?:before|after))$/i);
    if (pseudoMatch) {
      const base = pseudoMatch[1].trim() || '.mes';
      const pseudo = '::' + pseudoMatch[2].replace(/^:+/, '').toLowerCase();
      return { raw: trimmed, base, pseudo, isPseudo: true };
    }
    return { raw: trimmed, base: trimmed, pseudo: '', isPseudo: false };
  }

  function describeSelectorInPlainChinese(rawSelector) {
    const parsed = parseTargetSelector(rawSelector);
    if (!parsed) return '未绑定';
    const baseMap = {
      '.mes': '消息卡片',
      '.mes_block': '消息主体',
      '.mes_text': '正文区域',
      '.mes_header': '消息顶栏',
      '.ch_name': '角色名栏',
      '.name_text': '角色名称',
      '.mesIDDisplay': '楼层号',
      '.mesAvatarWrapper': '头像区域',
      '.timestamp': '时间戳',
    };
    const baseLabel = baseMap[parsed.base] || '美化自定义区域';
    if (!parsed.isPseudo) {
      return `${baseLabel} · 文本块`;
    }
    const posLabel = parsed.pseudo === '::before' ? '前置装饰位' : '后置装饰位';
    return `${baseLabel} · ${posLabel}`;
  }

  function buildScopedPseudoSelector(mesFilter, parsed, attrName) {
    if (!parsed || !parsed.isPseudo) return '';
    const base = parsed.base.trim();
    // 重复属性选择器大幅提升 CSS 特异度，无条件压制原美化的 !important 规则
    const mesHead = `html body #chat .mes${mesFilter}[${attrName}][${attrName}][${attrName}]`;
    if (base === '.mes' || base === '&' || base === '') {
      return `${mesHead}${parsed.pseudo}`;
    }
    if (/^\.mes(?:\s|>|\+|~|\[|\.)/.test(base)) {
      const rest = base.slice(4);
      return `${mesHead}${rest}${parsed.pseudo}`;
    }
    if (/^[>+~]/.test(base)) {
      return `${mesHead} ${base}${parsed.pseudo}`;
    }
    return `${mesHead} ${base}${parsed.pseudo}`;
  }

  function ensureStyle(doc, profile) {
    const targetHead = doc.head || doc.documentElement;
    if (!targetHead) return;

    if (profile.enabled === false) {
      const existing = doc.getElementById(STYLE_ID);
      if (existing) existing.remove();
      return;
    }

    const rules = [];
    // 只排除真正的小系统提示 .smallSysMes，允许用户点击“隐藏楼层”(is_system="true") 正常显示章节号与标题
    const nonSys = ':not(.smallSysMes)';
    const aiFilter = `${nonSys}:not([is_user="true"])`;
    const userFilter = `${nonSys}[is_user="true"]`;

    const useReplace = profile.displayMode === 'replace' || profile.displayMode === 'both';
    const useFallback = profile.displayMode === 'fallback' || profile.displayMode === 'both';

    if (useReplace) {
      const aiFloorSel = parseTargetSelector(profile.floorTarget);
      if (aiFloorSel && aiFloorSel.isPseudo) {
        const cssSel = buildScopedPseudoSelector(aiFilter, aiFloorSel, FLOOR_ATTR);
        if (cssSel) {
          rules.push(`${cssSel} { content: attr(${FLOOR_ATTR}) !important; }`);
        }
      }

      if (profile.enableUserFloor) {
        const userFloorSel = parseTargetSelector(profile.userFloorTarget || profile.floorTarget);
        if (userFloorSel && userFloorSel.isPseudo) {
          const cssSel = buildScopedPseudoSelector(userFilter, userFloorSel, FLOOR_ATTR);
          if (cssSel) {
            rules.push(`${cssSel} { content: attr(${FLOOR_ATTR}) !important; }`);
          }
        }
      }

      const titleSel = parseTargetSelector(profile.titleTarget);
      if (titleSel && titleSel.isPseudo) {
        const cssSel = buildScopedPseudoSelector(aiFilter, titleSel, TITLE_ATTR);
        if (cssSel) {
          rules.push(`${cssSel} { content: attr(${TITLE_ATTR}) !important; }`);
        }
      }
    }

    rules.push(`
      body #chat .mes .mes_text .${HIDDEN_SPAN_CLASS} {
        display: none !important;
        visibility: hidden !important;
        font-size: 0 !important;
        width: 0 !important;
        height: 0 !important;
        overflow: hidden !important;
        pointer-events: none !important;
      }
    `);

    if (useFallback) {
      rules.push(`
        body #chat .mes .${FALLBACK_HEADER_CLASS} {
          display: flex;
          align-items: baseline;
          gap: 10px;
          margin: 0 0 10px 0;
          padding: 6px 2px 8px 2px;
          border-bottom: 1px solid color-mix(in srgb, var(--SmartThemeBodyColor, currentColor) 20%, transparent);
          color: var(--SmartThemeBodyColor, inherit);
          line-height: 1.4;
          user-select: text;
        }
        body #chat .mes .${FALLBACK_HEADER_CLASS} .st-dc-fh-floor {
          font-size: 0.78em;
          letter-spacing: 0.08em;
          opacity: 0.72;
          white-space: nowrap;
        }
        body #chat .mes .${FALLBACK_HEADER_CLASS} .st-dc-fh-title {
          font-size: 1.12em;
          font-weight: 600;
          letter-spacing: 0.04em;
        }
        body #chat .mes .${FALLBACK_HEADER_CLASS}[data-style="serif"] {
          flex-direction: column;
          align-items: center;
          gap: 2px;
          text-align: center;
          padding: 8px 0 10px 0;
          font-family: "Noto Serif SC", "Songti SC", Georgia, serif;
        }
        body #chat .mes .${FALLBACK_HEADER_CLASS}[data-style="magazine"] {
          justify-content: space-between;
          border-bottom: 2px solid color-mix(in srgb, var(--SmartThemeBodyColor, currentColor) 35%, transparent);
        }
        body #chat .mes .${FALLBACK_HEADER_CLASS}[data-style="minimal"] {
          border-bottom: none;
          padding: 2px 0 6px 0;
        }
        body #chat .mes .${FALLBACK_HEADER_CLASS}[data-style="minimal"] .st-dc-fh-floor {
          padding: 1px 8px;
          border-radius: 999px;
          background: color-mix(in srgb, var(--SmartThemeBodyColor, currentColor) 12%, transparent);
        }
      `);
    }

    const cssText = rules.join('\n');
    let styleEl = doc.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = doc.createElement('style');
      styleEl.id = STYLE_ID;
      styleEl.textContent = cssText;
      targetHead.appendChild(styleEl);
    } else if (styleEl.textContent !== cssText) {
      styleEl.textContent = cssText;
    }
  }

  // =========================================================================
  // 5. 跨美化双引擎探测：DOM 实时扫描 + 主题伴侣 custom_css 静态解析
  // =========================================================================

  function cleanCssContent(rawContent) {
    if (!rawContent || rawContent === 'none' || rawContent === 'normal') return '';
    let s = rawContent.trim();
    if (/^(url|linear-gradient|radial-gradient)\(/i.test(s)) return '';
    if (/(?:counter|counters|attr)\(/i.test(s)) {
      return '动态楼层号';
    }
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      s = s.slice(1, -1);
    }
    s = s.replace(/\\a|\\n/gi, ' ').trim();
    return s;
  }

  function normalizeSelectorKey(sel) {
    return String(sel || '')
      .trim()
      .replace(/^[>+~]\s*/, '')
      .replace(/\s+/g, ' ');
  }

  function buildRelativeSelector(mesEl, targetEl) {
    if (targetEl === mesEl) return '.mes';
    const knownClasses = [
      'mes_block',
      'mes_text',
      'mes_header',
      'ch_name',
      'name_text',
      'mesIDDisplay',
      'mesAvatarWrapper',
      'timestamp',
    ];
    for (const cls of knownClasses) {
      if (targetEl.classList.contains(cls)) {
        return `.${cls}`;
      }
    }
    const validClasses = Array.from(targetEl.classList).filter(
      (c) =>
        c &&
        !c.startsWith('st-dc-') &&
        c !== HIDDEN_SPAN_CLASS &&
        !/^(fa|fa-|mes_edit|flex)/.test(c)
    );
    if (validClasses.length > 0) {
      return `.${validClasses[0]}`;
    }
    const tag = targetEl.tagName.toLowerCase();
    if (targetEl.parentElement && targetEl.parentElement.classList.contains('mes_block')) {
      return `.mes_block > ${tag}`;
    }
    return tag;
  }

  function getLatestAiMessage(doc) {
    const chatEl = doc.querySelector('#chat');
    if (!chatEl) return null;
    const aiMessages = Array.from(
      chatEl.querySelectorAll('.mes:not(.smallSysMes):not([is_user="true"])')
    );
    return aiMessages[aiMessages.length - 1] || null;
  }

  // 直接从主题伴侣的 custom_css 中静态解析出带有固定文字的 .mes 伪元素
  function parseSlotsFromThemeCss(cssText, sampleMes) {
    if (!cssText || typeof cssText !== 'string') return [];
    const cleanedCss = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
    const results = [];
    const seen = new Set();
    const blockRegex = /([^{}@]+)\{([^{}]+)\}/g;
    let m;

    while ((m = blockRegex.exec(cleanedCss)) !== null) {
      const selectorGroup = m[1];
      const body = m[2];
      const contentPropMatch = body.match(/content\s*:\s*([^;!}]+)/i);
      if (!contentPropMatch) continue;
      const rawContentVal = contentPropMatch[1].trim();
      let previewText = '';
      if (/(?:counter|counters|attr)\(/i.test(rawContentVal)) {
        previewText = '动态楼层号';
      } else {
        const quoted = rawContentVal.match(/(['"])([^'"\\]*(?:\\.[^'"\\]*)*)\1/);
        if (!quoted) continue;
        previewText = cleanCssContent(quoted[1] + quoted[2] + quoted[1]);
      }
      if (!previewText) continue;

      const selectors = selectorGroup.split(',');
      for (const rawSel of selectors) {
        const s = rawSel.trim();
        if (!/::?(?:before|after)$/i.test(s)) continue;
        if (!/\.mes\b|\.mes_block\b|\.mes_text\b|\.ch_name\b|\.name_text\b|\.mes_header\b|\.mesIDDisplay\b/.test(s)) {
          continue;
        }
        const pseudoMatch = s.match(/(::?(?:before|after))$/i);
        const pseudo = '::' + pseudoMatch[1].replace(/^:+/, '').toLowerCase();
        const withoutPseudo = s.slice(0, pseudoMatch.index).trim();

        // 完整保留 .mes 之后的嵌套结构（避免把 .mes_text > p:first-child 截断）
        let normalizedBase = '';
        const mesIdx = withoutPseudo.search(/\.mes\b/);
        if (mesIdx >= 0) {
          let afterMes = withoutPseudo.slice(mesIdx + 4);
          afterMes = afterMes
            .replace(/^(?::not\([^)]*\)|\[[^\]]*\]|\.[a-zA-Z0-9_-]+|:first-child|:last-child)+/, '')
            .replace(/^[>+~]\s*/, '')
            .trim();
          normalizedBase = afterMes ? afterMes : '.mes';
        } else {
          const anchorIdx = withoutPseudo.search(
            /\.(?:mes_block|mes_text|ch_name|name_text|mes_header|mesIDDisplay)\b/
          );
          normalizedBase = anchorIdx >= 0 ? withoutPseudo.slice(anchorIdx).trim() : '.mes';
        }

        const fullSel = normalizeSelectorKey(`${normalizedBase}${pseudo}`);
        if (seen.has(fullSel)) continue;
        seen.add(fullSel);

        let targetEl = null;
        if (sampleMes) {
          try {
            if (normalizedBase === '.mes') {
              targetEl = sampleMes;
            } else {
              const queryBase = normalizedBase.replace(/^[>+~]\s*/, '');
              targetEl = sampleMes.querySelector(queryBase);
            }
          } catch (_) {}
        }

        let hint = '主题源码装饰位';
        if (previewText === '动态楼层号' || /第.*章|chapter|ep\.|vol\.|序章|间章|幕/i.test(previewText)) {
          hint = '推荐章节号';
        } else if (previewText.length >= 2 && previewText.length <= 30) {
          hint = '推荐大标题';
        }

        results.push({
          selector: fullSel,
          friendlyName: describeSelectorInPlainChinese(fullSel),
          preview: previewText.slice(0, 28),
          kind: 'pseudo',
          hint,
          source: 'css',
          targetEl,
        });
      }
    }
    return results;
  }

  function scanCurrentThemeSlots(doc, win) {
    const sampleMes = getLatestAiMessage(doc);
    const results = [];
    const seen = new Set();
    const seenNodePseudo = new Set();

    const registerSlot = (item) => {
      const key = normalizeSelectorKey(item.selector);
      if (!key || seen.has(key)) return;
      if (item.targetEl) {
        const pseudoMatch = key.match(/(::before|::after)$/);
        const npKey = `${pseudoMatch ? pseudoMatch[1] : 'dom'}`;
        // 避免同一元素+同一伪元素以不同选择器形式重复出现
        const existingForEl = seenNodePseudo.has(item.targetEl)
          ? null
          : null;
        void existingForEl;
        const elTag = item.targetEl;
        if (results.some((r) => r.targetEl === elTag && (r.selector.endsWith(npKey) || (!pseudoMatch && r.kind === 'dom')))) {
          return;
        }
      }
      seen.add(key);
      results.push({ ...item, selector: key });
    };

    // 1. 优先通过主题伴侣获取当前美化的 custom_css 进行静态解析
    const tm = getThemeManager(win);
    if (tm) {
      try {
        const activeName = tm.getActiveTheme();
        const detail = activeName && tm.getThemeDetails(activeName);
        if (detail && detail.custom_css) {
          const cssSlots = parseSlotsFromThemeCss(detail.custom_css, sampleMes);
          for (const item of cssSlots) {
            registerSlot(item);
          }
        }
      } catch (_) {}
    }

    if (!sampleMes) return results;

    // 2. 结合实时 DOM 计算样式补全扫描
    const probeElements = [sampleMes];
    const commonNodes = sampleMes.querySelectorAll(
      '.mes_block, .mes_text, .mes_header, .ch_name, .name_text, .mesIDDisplay, .mesAvatarWrapper, .timestamp, .mes_block > div, .mes_block > header, .mes_block > span, .mes_text > div:first-child, .mes_text > p:first-child'
    );
    commonNodes.forEach((el) => {
      if (
        !el.classList.contains(FALLBACK_HEADER_CLASS) &&
        !el.closest(`.${FALLBACK_HEADER_CLASS}`) &&
        !probeElements.includes(el)
      ) {
        probeElements.push(el);
      }
    });

    const getStyle = (win && win.getComputedStyle) || window.getComputedStyle;

    for (const el of probeElements) {
      const baseSel = buildRelativeSelector(sampleMes, el);
      for (const pseudo of ['::before', '::after']) {
        try {
          const cs = getStyle(el, pseudo);
          if (!cs) continue;
          const text = cleanCssContent(cs.content);
          if (!text) continue;
          const fullSel = normalizeSelectorKey(`${baseSel}${pseudo}`);

          let hint = '美化装饰字';
          if (text === '动态楼层号' || /第.*章|chapter|ep\.|vol\.|序章|间章|幕/i.test(text)) {
            hint = '推荐章节号';
          } else if (text.length >= 2 && text.length <= 30) {
            hint = '推荐大标题';
          }
          registerSlot({
            selector: fullSel,
            friendlyName: describeSelectorInPlainChinese(fullSel),
            preview: text.slice(0, 28),
            kind: 'pseudo',
            hint,
            source: 'dom',
            targetEl: el,
          });
        } catch (_) {}
      }
    }

    const domTitleCandidates = sampleMes.querySelectorAll(
      '.name_text, .mesIDDisplay, .timestamp, [class*="chapter"], [class*="title"], [class*="header"], [class*="banner"], [class*="badge"]'
    );
    domTitleCandidates.forEach((el) => {
      if (
        el.classList.contains(FALLBACK_HEADER_CLASS) ||
        el.closest(`.${FALLBACK_HEADER_CLASS}`) ||
        el.closest('.mes_buttons')
      ) {
        return;
      }
      const txt = (el.getAttribute(REPLACED_ORIG_ATTR) || el.textContent || '').trim();
      if (!txt || txt.length > 40) return;
      const sel = normalizeSelectorKey(buildRelativeSelector(sampleMes, el));
      if (sel === '.mes' || sel === '.mes_block' || sel === '.mes_text') return;
      let hint = '页面文本块';
      if (sel === '.name_text') hint = '可替换为大标题或章节号';
      else if (sel === '.mesIDDisplay') hint = '推荐替换为章节号';
      else if (sel === '.timestamp') hint = '可替换为章节号';
      registerSlot({
        selector: sel,
        friendlyName: describeSelectorInPlainChinese(sel),
        preview: txt.slice(0, 28),
        kind: 'dom',
        hint,
        source: 'dom',
        targetEl: el,
      });
    });

    return results;
  }

  function clearHighlight(doc) {
    doc.querySelectorAll(`.${HIGHLIGHT_CLASS}`).forEach((el) => {
      el.classList.remove(HIGHLIGHT_CLASS);
    });
  }

  function flashHighlightElement(doc, el) {
    clearHighlight(doc);
    if (!el || !el.classList) return;
    el.classList.add(HIGHLIGHT_CLASS);
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {}
    setTimeout(() => {
      if (el && el.classList) el.classList.remove(HIGHLIGHT_CLASS);
    }, 2200);
  }

  let activePickerCleanup = null;

  function isPureSymbolText(str) {
    const s = String(str || '').trim();
    if (!s) return true;
    // 长度为 1 且不是中文/字母/数字，多半是侧边装饰符号（如 ❖ • ▎ ✦）
    return s.length <= 2 && !/[\u4e00-\u9fa5a-zA-Z0-9]/.test(s);
  }

  function findNearestMessageByPoint(doc, clientY) {
    const messages = Array.from(doc.querySelectorAll('#chat .mes'));
    let best = null;
    let bestDist = Infinity;
    for (const m of messages) {
      const rect = m.getBoundingClientRect();
      if (rect.height === 0) continue;
      const dist =
        clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = m;
      }
    }
    return bestDist <= 80 ? best : null;
  }

  function startVisualPicker(doc, win, slotRole, onPicked) {
    if (typeof activePickerCleanup === 'function') {
      activePickerCleanup();
    }
    const existingPanel = doc.getElementById(PANEL_ID);
    if (existingPanel) existingPanel.style.display = 'none';

    const uiTheme = resolveUiTheme(doc, win, currentStore);
    const bar = doc.createElement('div');
    bar.id = PICKER_BAR_ID;
    bar.setAttribute('data-theme', uiTheme);
    bar.setAttribute('data-pos', 'bottom');
    const roleName = slotRole === 'floor' ? '章节号' : '大标题';
    bar.innerHTML = `
      <div class="st-dc-picker-top">
        <button type="button" class="st-dc-picker-dock" id="st-dc-picker-dock" title="切换顶部或底部">↕</button>
        <span id="st-dc-picker-status">点选<b>${roleName}</b>位置</span>
        <button type="button" class="st-dc-picker-cancel" id="st-dc-picker-cancel">取消</button>
      </div>
      <div class="st-dc-picker-choices" id="st-dc-picker-choices" style="display:none;"></div>
    `;
    (doc.body || doc.documentElement).appendChild(bar);

    const statusEl = bar.querySelector('#st-dc-picker-status');
    const choicesEl = bar.querySelector('#st-dc-picker-choices');

    bar.querySelector('#st-dc-picker-dock').addEventListener('click', (e) => {
      e.stopPropagation();
      const nextPos = bar.getAttribute('data-pos') === 'bottom' ? 'top' : 'bottom';
      bar.setAttribute('data-pos', nextPos);
    });

    let lastHover = null;

    const cleanup = (reopenPanel) => {
      doc.removeEventListener('pointerover', onPointerOver, true);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      doc.removeEventListener('click', onClick, true);
      doc.removeEventListener('keydown', onKeyDown, true);
      if (lastHover) lastHover.classList.remove(HIGHLIGHT_CLASS);
      clearHighlight(doc);
      bar.remove();
      activePickerCleanup = null;
      if (reopenPanel && existingPanel) {
        existingPanel.style.display = 'flex';
      }
    };

    const highlightTarget = (el) => {
      if (lastHover && lastHover !== el) lastHover.classList.remove(HIGHLIGHT_CLASS);
      lastHover = el;
      if (lastHover && lastHover.classList) lastHover.classList.add(HIGHLIGHT_CLASS);
    };

    const onPointerOver = (e) => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest(`#${PICKER_BAR_ID}`)) return;
      const mes = e.target.closest('#chat .mes');
      if (!mes) return;
      highlightTarget(e.target);
    };

    const onPointerDown = (e) => {
      if (e.target.closest(`#${PICKER_BAR_ID}`)) return;
      const mes = e.target.closest('#chat .mes') || findNearestMessageByPoint(doc, e.clientY);
      if (!mes) return;
      highlightTarget(e.target.closest('#chat .mes') ? e.target : mes);
    };

    const collectCandidatesAtTarget = (mes, clickedEl) => {
      const getStyle = (win && win.getComputedStyle) || window.getComputedStyle;
      const list = [];
      const seen = new Set();

      const addItem = (selector, preview, el) => {
        if (!selector || seen.has(selector)) return;
        seen.add(selector);
        const symbolOnly = isPureSymbolText(preview);
        list.push({
          selector,
          label: describeSelectorInPlainChinese(selector),
          preview: String(preview || '').slice(0, 18),
          symbolOnly,
          el,
        });
      };

      // 1. 被点元素本身如果是安全叶子文本节点（含角色名、时间戳，以及 .mes_text 内带类名的正则短标题块）
      if (clickedEl && mes.contains(clickedEl)) {
        const directSel = buildRelativeSelector(mes, clickedEl);
        const txt = (clickedEl.getAttribute(REPLACED_ORIG_ATTR) || clickedEl.textContent || '').trim();
        const inMesText = Boolean(clickedEl.closest('.mes_text'));
        const hasOwnClass =
          clickedEl.classList &&
          Array.from(clickedEl.classList).some((c) => c && !c.startsWith('st-dc-'));
        const isSafeLeaf =
          !PROTECTED_CONTAINER_SELECTORS.has(directSel) &&
          clickedEl.children.length === 0 &&
          txt.length > 0 &&
          (inMesText ? hasOwnClass && txt.length <= 30 : txt.length <= 40);
        if (isSafeLeaf) {
          addItem(directSel, txt, clickedEl);
        }
      }

      // 2. 从点击元素向上查到 .mes 的所有带文字伪元素
      let cursor = clickedEl && mes.contains(clickedEl) ? clickedEl : mes;
      while (cursor && mes.contains(cursor)) {
        const baseSel = buildRelativeSelector(mes, cursor);
        for (const pseudo of ['::before', '::after']) {
          try {
            const txt = cleanCssContent(getStyle(cursor, pseudo).content);
            if (txt) addItem(`${baseSel}${pseudo}`, txt, cursor);
          } catch (_) {}
        }
        if (cursor === mes) break;
        cursor = cursor.parentElement;
      }

      // 3. 若点击穿透到了空白处导致无候选，自动扫描该条消息常见区域
      if (list.length === 0) {
        const fallbackNodes = mes.querySelectorAll('.mes_block, .mes_text, .name_text, .timestamp');
        fallbackNodes.forEach((node) => {
          const baseSel = buildRelativeSelector(mes, node);
          if ((baseSel === '.name_text' || baseSel === '.timestamp') && node.children.length === 0) {
            const t = (node.getAttribute(REPLACED_ORIG_ATTR) || node.textContent || '').trim();
            if (t) addItem(baseSel, t, node);
          }
          for (const pseudo of ['::before', '::after']) {
            try {
              const txt = cleanCssContent(getStyle(node, pseudo).content);
              if (txt) addItem(`${baseSel}${pseudo}`, txt, node);
            } catch (_) {}
          }
        });
      }

      // 把纯装饰符号排到后面，优先展示真正带文字的标题/角色名
      list.sort((a, b) => Number(a.symbolOnly) - Number(b.symbolOnly));
      return list;
    };

    const onClick = (e) => {
      if (e.target.closest(`#${PICKER_BAR_ID}`)) return;
      const directMes = e.target.closest('#chat .mes');
      const mes = directMes || findNearestMessageByPoint(doc, e.clientY);
      if (!mes) return;

      e.preventDefault();
      e.stopPropagation();

      const clickedEl = directMes ? e.target : mes;
      highlightTarget(clickedEl);

      const candidates = collectCandidatesAtTarget(mes, clickedEl);
      if (candidates.length === 0) {
        statusEl.innerHTML = `该位置无文本或为图片，请点其他文字`;
        choicesEl.style.display = 'none';
        return;
      }

      // 展示候选确认胶囊，让用户看清原文字再点选，彻底防止误删侧边符号
      statusEl.innerHTML = `选择要设为<b>${roleName}</b>的项`;
      choicesEl.style.display = 'flex';
      choicesEl.innerHTML = candidates
        .slice(0, 5)
        .map(
          (c, i) => `
          <button type="button" class="st-dc-choice-chip" data-cidx="${i}">
            <span>${escapeHtml(c.symbolOnly ? '装饰符号' : c.label)}</span>
            <em>${escapeHtml(c.preview)}</em>
          </button>
        `
        )
        .join('');

      choicesEl.querySelectorAll('.st-dc-choice-chip').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const picked = candidates[Number(btn.getAttribute('data-cidx'))];
          cleanup(true);
          if (picked && typeof onPicked === 'function') {
            onPicked(picked.selector);
          }
        });
      });
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cleanup(true);
      }
    };

    bar.querySelector('#st-dc-picker-cancel').addEventListener('click', () => cleanup(true));
    doc.addEventListener('pointerover', onPointerOver, true);
    doc.addEventListener('pointerdown', onPointerDown, true);
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('keydown', onKeyDown, true);
    activePickerCleanup = () => cleanup(false);
  }

  // =========================================================================
  // 6. 正文标题提取与局部隐藏
  // =========================================================================

  function getMessageAbsoluteId(mesEl) {
    const attrVal = mesEl.getAttribute('mesid');
    if (attrVal !== null && attrVal !== '') {
      const parsed = Number(attrVal);
      if (!Number.isNaN(parsed)) return parsed;
    }
    const idDisplay = mesEl.querySelector('.mesIDDisplay');
    if (idDisplay && idDisplay.textContent) {
      const m = idDisplay.textContent.match(/\d+/);
      if (m) return Number(m[0]);
    }
    return NaN;
  }

  function isSystemMessage(el) {
    // 仅跳过系统小提示；用户手动隐藏的楼层 (is_system="true") 照常参与章节号与大标题渲染
    return el.classList.contains('smallSysMes');
  }

  function isUserMessage(el) {
    return el.getAttribute('is_user') === 'true';
  }

  function restoreHiddenTitleInText(mesTextEl) {
    const hiddenSpans = mesTextEl.querySelectorAll(`.${HIDDEN_SPAN_CLASS}`);
    if (!hiddenSpans.length) return;
    hiddenSpans.forEach((span) => {
      const textNode = span.ownerDocument.createTextNode(span.textContent || '');
      if (span.parentNode) {
        span.parentNode.replaceChild(textNode, span);
      }
    });
    mesTextEl.normalize();
  }

  function resolveExtractorConfig(profile) {
    const presetKey = profile.extractorPreset || 'status_bar_4';
    const preset = EXTRACTOR_PRESETS[presetKey] || EXTRACTOR_PRESETS.status_bar_4;
    if (presetKey === 'custom') {
      return {
        mode: 'regex',
        pattern: profile.customPattern || '',
        groupIndex: Math.max(0, Number(profile.customGroupIndex) || 1),
        hideMode: profile.customHideMode || 'full',
      };
    }
    return {
      mode: preset.mode,
      pattern: preset.pattern,
      groupIndex: preset.groupIndex,
      hideMode: preset.hideMode,
    };
  }

  function compileExtractorRegex(cfg) {
    if (!cfg || !cfg.pattern) return null;
    try {
      return new RegExp(cfg.pattern);
    } catch (_) {
      return null;
    }
  }

  function collectValidTextNodes(doc, mesText) {
    const walker = doc.createTreeWalker(mesText, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (
          parent.closest(
            `pre, code, script, style, thinking, think, thought, reasoning, [class*="thinking"], [class*="reasoning"], .mes_reasoning_details, .mes_reasoning, .${HIDDEN_SPAN_CLASS}, .${FALLBACK_HEADER_CLASS}`
          )
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) {
      nodes.push(walker.currentNode);
    }
    return nodes;
  }

  function hideRangeAcrossTextNodes(doc, segments, hideStart, hideEnd) {
    if (hideEnd <= hideStart) return;
    for (const seg of segments) {
      const overlapStart = Math.max(hideStart, seg.start);
      const overlapEnd = Math.min(hideEnd, seg.end);
      if (overlapEnd <= overlapStart) continue;

      const node = seg.node;
      const parent = node.parentNode;
      if (!parent) continue;

      const text = node.nodeValue || '';
      const localStart = overlapStart - seg.start;
      const localEnd = overlapEnd - seg.start;

      const before = text.slice(0, localStart);
      const hidden = text.slice(localStart, localEnd);
      const after = text.slice(localEnd);

      const frag = doc.createDocumentFragment();
      if (before) frag.appendChild(doc.createTextNode(before));
      if (hidden) {
        const span = doc.createElement('span');
        span.className = HIDDEN_SPAN_CLASS;
        span.textContent = hidden;
        frag.appendChild(span);
      }
      if (after) frag.appendChild(doc.createTextNode(after));
      parent.replaceChild(frag, node);
    }
  }

  function isStreamingNow(doc) {
    try {
      const stopBtn = doc.getElementById('mes_stop');
      if (stopBtn && stopBtn.offsetParent !== null) {
        const cs = (doc.defaultView || window).getComputedStyle(stopBtn);
        if (cs && cs.display !== 'none' && cs.visibility !== 'hidden') return true;
      }
      if (doc.body && doc.body.classList.contains('is_streaming')) return true;
    } catch (_) {}
    return false;
  }

  function extractAndHideFirstChapterTitle(doc, mesEl, profile, isStreamingTarget = false) {
    const mesBlock = mesEl.querySelector('.mes_block');
    const mesText = mesEl.querySelector('.mes_text');
    if (!mesBlock || !mesText) return '';

    const cfg = resolveExtractorConfig(profile);
    const regex = compileExtractorRegex(cfg);

    const applyChapterTitle = (title) => {
      if (mesEl.getAttribute(TITLE_ATTR) !== title) {
        mesEl.setAttribute(TITLE_ATTR, title);
      }
      if (mesBlock.getAttribute(TITLE_ATTR) !== title) {
        mesBlock.setAttribute(TITLE_ATTR, title);
      }
      const cssVarVal = JSON.stringify(title);
      if (mesEl.style.getPropertyValue('--cur-chapter-title') !== cssVarVal) {
        mesEl.style.setProperty('--cur-chapter-title', cssVarVal, 'important');
      }
      return title;
    };

    const clearChapterTitle = () => {
      // 流式输出期间若已锁定标题，绝不中途清空，彻底避免标题闪烁跳动
      if (isStreamingTarget) {
        return mesEl.getAttribute(TITLE_ATTR) || '';
      }
      if (mesEl.hasAttribute(TITLE_ATTR)) mesEl.removeAttribute(TITLE_ATTR);
      if (mesBlock.hasAttribute(TITLE_ATTR)) mesBlock.removeAttribute(TITLE_ATTR);
      if (mesEl.style.getPropertyValue('--cur-chapter-title')) {
        mesEl.style.removeProperty('--cur-chapter-title');
      }
      return '';
    };

    if (!regex) return clearChapterTitle();

    const ruleSig = `${cfg.mode}|${cfg.pattern}|${cfg.groupIndex}|${cfg.hideMode}`;
    const existingHidden = mesText.querySelector(`.${HIDDEN_SPAN_CLASS}`);
    if (existingHidden && mesEl.getAttribute('data-st-dc-sig') === ruleSig) {
      const cachedTitle = mesEl.getAttribute(TITLE_ATTR);
      if (cachedTitle) return applyChapterTitle(cachedTitle);
    }

    if (existingHidden && mesEl.getAttribute('data-st-dc-sig') !== ruleSig) {
      restoreHiddenTitleInText(mesText);
    }

    mesEl.setAttribute('data-st-dc-sig', ruleSig);
    const textNodes = collectValidTextNodes(doc, mesText);

    const computeMatchPlan = (match) => {
      const groupIdx = cfg.groupIndex;
      const rawTitle = (match[groupIdx] !== undefined ? match[groupIdx] : match[0]) || '';
      const chapterTitle = rawTitle.trim();
      if (!chapterTitle) return null;

      let hideStart = -1;
      let hideEnd = -1;
      const fullStart = match.index;
      const fullEnd = fullStart + match[0].length;

      if (cfg.hideMode === 'title_and_pipe' && cfg.mode === 'status_bar_4') {
        const leadingStarLen = (match[1] || '').length;
        const titleAndPipeLen = (match[2] || '').length + (match[3] || '').length;
        hideStart = fullStart + leadingStarLen;
        hideEnd = hideStart + titleAndPipeLen;
      } else if (cfg.hideMode === 'full') {
        hideStart = fullStart;
        hideEnd = fullEnd;
      } else if (cfg.hideMode === 'group') {
        const relIdx = match[0].indexOf(rawTitle);
        if (relIdx >= 0) {
          hideStart = fullStart + relIdx;
          hideEnd = hideStart + rawTitle.length;
        }
      }

      return { chapterTitle, hideStart, hideEnd };
    };

    for (let i = 0; i < textNodes.length; i++) {
      const node = textNodes[i];
      const text = node.nodeValue || '';
      const match = regex.exec(text);
      if (!match) continue;

      const plan = computeMatchPlan(match);
      if (!plan) continue;

      // 流式输出期间不改写 .mes_text DOM（防止和酒馆逐字重绘打架导致频闪），等生成结束后再一次性隐藏
      if (!isStreamingTarget && plan.hideStart >= 0 && plan.hideEnd > plan.hideStart) {
        hideRangeAcrossTextNodes(
          doc,
          [{ node, start: 0, end: text.length }],
          plan.hideStart,
          plan.hideEnd
        );
      }
      return applyChapterTitle(plan.chapterTitle);
    }

    const blockGroups = new Map();
    for (const node of textNodes) {
      const blockParent =
        (node.parentElement && node.parentElement.closest('p, div, li, blockquote, section')) ||
        mesText;
      if (!blockGroups.has(blockParent)) blockGroups.set(blockParent, []);
      blockGroups.get(blockParent).push(node);
    }

    for (const nodes of blockGroups.values()) {
      if (nodes.length < 2) continue;
      let combined = '';
      const segments = [];
      for (const n of nodes) {
        const val = n.nodeValue || '';
        segments.push({ node: n, start: combined.length, end: combined.length + val.length });
        combined += val;
      }
      const match = regex.exec(combined);
      if (!match) continue;

      const plan = computeMatchPlan(match);
      if (!plan) continue;

      if (!isStreamingTarget && plan.hideStart >= 0 && plan.hideEnd > plan.hideStart) {
        hideRangeAcrossTextNodes(doc, segments, plan.hideStart, plan.hideEnd);
      }
      return applyChapterTitle(plan.chapterTitle);
    }

    return clearChapterTitle();
  }

  // =========================================================================
  // 7. DOM 替换与兜底标题栏
  // =========================================================================

  const PROTECTED_CONTAINER_SELECTORS = new Set([
    '.mes',
    '.mes_block',
    '.mes_text',
    '.mes_header',
    '.ch_name',
    '.mes_buttons',
    '.mesAvatarWrapper',
  ]);

  function applyDomReplacement(mesEl, parsedSelector, newText, slotKey) {
    if (!parsedSelector || parsedSelector.isPseudo) return;
    if (PROTECTED_CONTAINER_SELECTORS.has(parsedSelector.base)) return;

    let targetEl = null;
    try {
      targetEl = mesEl.querySelector(parsedSelector.base);
    } catch (_) {
      return;
    }
    if (!targetEl) return;

    // 铁律安全锁：绝对禁止对含子元素的容器执行 textContent 覆盖，防止清空按钮/头像/正文导致美化崩塌
    if (targetEl.children && targetEl.children.length > 0) return;

    if (!targetEl.hasAttribute(REPLACED_ORIG_ATTR)) {
      targetEl.setAttribute(REPLACED_ORIG_ATTR, targetEl.textContent || '');
    }
    targetEl.setAttribute(REPLACED_MARK_ATTR, slotKey);
    if (newText) {
      if (targetEl.textContent !== newText) targetEl.textContent = newText;
    } else {
      const orig = targetEl.getAttribute(REPLACED_ORIG_ATTR);
      if (orig !== null && targetEl.textContent !== orig) targetEl.textContent = orig;
    }
  }

  function restoreAllEffectsOnPage(doc) {
    if (!doc) return;
    try {
      restoreAllDomReplacements(doc);
      const chatEl = doc.querySelector('#chat');
      if (chatEl) {
        chatEl.querySelectorAll('.mes').forEach((mes) => {
          if (mes.hasAttribute(FLOOR_ATTR)) mes.removeAttribute(FLOOR_ATTR);
          if (mes.hasAttribute(TITLE_ATTR)) mes.removeAttribute(TITLE_ATTR);
          if (mes.hasAttribute('data-st-dc-sig')) mes.removeAttribute('data-st-dc-sig');
          if (mes.hasAttribute('data-ai-floor-num')) mes.removeAttribute('data-ai-floor-num');
          mes.style.removeProperty('--cur-chapter-title');
          mes.style.removeProperty('--cur-ai-floor');
          const mb = mes.querySelector('.mes_block');
          if (mb && mb.hasAttribute(TITLE_ATTR)) mb.removeAttribute(TITLE_ATTR);
          const mt = mes.querySelector('.mes_text');
          if (mt) restoreHiddenTitleInText(mt);
          const fh = mes.querySelector(`.${FALLBACK_HEADER_CLASS}`);
          if (fh) fh.remove();
        });
      }
    } catch (_) {}
  }

  function restoreAllDomReplacements(doc) {
    const els = doc.querySelectorAll(`[${REPLACED_MARK_ATTR}]`);
    els.forEach((el) => {
      const orig = el.getAttribute(REPLACED_ORIG_ATTR);
      if (orig !== null) el.textContent = orig;
      el.removeAttribute(REPLACED_ORIG_ATTR);
      el.removeAttribute(REPLACED_MARK_ATTR);
    });
  }

  function syncFallbackHeader(doc, mesEl, floorLabel, titleText, profile) {
    const mesBlock = mesEl.querySelector('.mes_block');
    const mesText = mesEl.querySelector('.mes_text');
    if (!mesBlock || !mesText) return;

    const useFallback = profile.displayMode === 'fallback' || profile.displayMode === 'both';
    let header = mesBlock.querySelector(`.${FALLBACK_HEADER_CLASS}`);

    if (!useFallback || (!floorLabel && !titleText)) {
      if (header) header.remove();
      return;
    }

    if (!header) {
      header = doc.createElement('div');
      header.className = FALLBACK_HEADER_CLASS;
      const floorSpan = doc.createElement('span');
      floorSpan.className = 'st-dc-fh-floor';
      const titleSpan = doc.createElement('span');
      titleSpan.className = 'st-dc-fh-title';
      header.appendChild(floorSpan);
      header.appendChild(titleSpan);
      mesBlock.insertBefore(header, mesText);
    }

    if (header.getAttribute('data-style') !== profile.fallbackStyle) {
      header.setAttribute('data-style', profile.fallbackStyle || 'serif');
    }
    const floorSpan = header.querySelector('.st-dc-fh-floor');
    const titleSpan = header.querySelector('.st-dc-fh-title');
    if (floorSpan) {
      floorSpan.textContent = floorLabel || '';
      floorSpan.style.display = floorLabel ? '' : 'none';
    }
    if (titleSpan) {
      titleSpan.textContent = titleText || '';
      titleSpan.style.display = titleText ? '' : 'none';
    }
  }

  // =========================================================================
  // 8. 魔法棒菜单入口注入（无常驻悬浮球、无主题栏按钮）
  // =========================================================================

  function ensureNativeEntryPoints(doc) {
    ensureUiStyle(doc);

    const extMenu = doc.getElementById('extensionsMenu');
    if (!extMenu) return false;
    if (doc.getElementById(EXT_MENU_ITEM_ID)) return true;

    const item = doc.createElement('div');
    item.id = EXT_MENU_ITEM_ID;
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.tabIndex = 0;
    item.innerHTML = `<div class="fa-solid fa-book-open extensionsMenuExtensionButton"></div><span>动态章节</span>`;
    const triggerOpen = (e) => {
      if (e) e.stopPropagation();
      try {
        extMenu.style.display = 'none';
      } catch (_) {}
      openConfigPanel(doc);
    };
    item.addEventListener('click', triggerOpen);
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerOpen(e);
      }
    });
    // 置顶插入魔法棒菜单第一项，避免菜单过长时被挤到屏幕下方不可见
    extMenu.prepend(item);
    return true;
  }

  // =========================================================================
  // 9. 统一消息更新
  // =========================================================================

  let currentStore = null;
  let lastThemeName = 'default';

  function updateAllMessages(doc) {
    const chatEl = doc.querySelector('#chat');
    if (!chatEl) return false;

    const win = resolveTargetWindow(doc);
    if (!currentStore) currentStore = loadStore(win);
    lastThemeName = detectCurrentThemeName(doc, win);
    const profile = getActiveProfile(currentStore, lastThemeName);

    ensureStyle(doc, profile);
    ensureNativeEntryPoints(doc);

    // 若当前美化关闭了启用，彻底无损还原所有章节号、标题、DOM 替换与正文隐藏片段
    if (profile.enabled === false) {
      restoreAllEffectsOnPage(doc);
      return true;
    }

    const fullChat = getFullChatArray(win);
    let absoluteChapterMap = null;
    if (Array.isArray(fullChat) && fullChat.length > 0) {
      absoluteChapterMap = new Map();
      let totalAiCount = 0;
      for (let i = 0; i < fullChat.length; i++) {
        const item = fullChat[i];
        if (!item) continue;
        if (!item.is_user) {
          totalAiCount += 1;
          absoluteChapterMap.set(i, totalAiCount);
        }
      }
    }

    const messages = Array.from(chatEl.querySelectorAll('.mes'));

    let fallbackOffset = 0;
    if (!absoluteChapterMap && messages.length > 0) {
      for (let i = 0; i < messages.length; i++) {
        const m = messages[i];
        const mId = getMessageAbsoluteId(m);
        const recorded = Number(m.getAttribute('data-ai-floor-num'));
        if (!Number.isNaN(recorded) && recorded > 0 && !Number.isNaN(mId)) {
          let domAiBefore = 0;
          for (let j = 0; j <= i; j++) {
            if (!isUserMessage(messages[j])) domAiBefore += 1;
          }
          if (recorded >= domAiBefore) {
            fallbackOffset = recorded - domAiBefore;
            break;
          }
        }
      }
      if (fallbackOffset === 0) {
        const firstId = getMessageAbsoluteId(messages[0]);
        if (!Number.isNaN(firstId) && firstId > 0) {
          fallbackOffset = Math.ceil(firstId / 2);
        }
      }
    }

    const aiFloorParsed = parseTargetSelector(profile.floorTarget);
    const userFloorParsed = parseTargetSelector(profile.userFloorTarget || profile.floorTarget);
    const titleParsed = parseTargetSelector(profile.titleTarget);
    const useReplace = profile.displayMode === 'replace' || profile.displayMode === 'both';

    const streamingActive = isStreamingNow(doc);
    let domRunningIndex = fallbackOffset;

    messages.forEach((mes, idx) => {
      const isStreamingTarget = streamingActive && idx === messages.length - 1;
      const mesId = getMessageAbsoluteId(mes);

      if (isSystemMessage(mes)) {
        if (mes.hasAttribute(FLOOR_ATTR)) mes.removeAttribute(FLOOR_ATTR);
        const mb = mes.querySelector('.mes_block');
        if (mb && mb.hasAttribute(TITLE_ATTR)) mb.removeAttribute(TITLE_ATTR);
        syncFallbackHeader(doc, mes, '', '', profile);
        if (!isUserMessage(mes)) domRunningIndex += 1;
        return;
      }

      if (isUserMessage(mes)) {
        if (profile.enableUserFloor && profile.userFloorLabel) {
          if (mes.getAttribute(FLOOR_ATTR) !== profile.userFloorLabel) {
            mes.setAttribute(FLOOR_ATTR, profile.userFloorLabel);
          }
          if (useReplace && userFloorParsed && !userFloorParsed.isPseudo) {
            applyDomReplacement(mes, userFloorParsed, profile.userFloorLabel, 'user_floor');
          }
        } else {
          if (mes.hasAttribute(FLOOR_ATTR)) mes.removeAttribute(FLOOR_ATTR);
        }
        syncFallbackHeader(doc, mes, '', '', profile);
        return;
      }

      domRunningIndex += 1;
      const chapterNum =
        absoluteChapterMap && !Number.isNaN(mesId) && absoluteChapterMap.has(mesId)
          ? absoluteChapterMap.get(mesId)
          : domRunningIndex;

      mes.setAttribute('data-ai-floor-num', String(chapterNum));
      const floorTemplate = profile.aiFloorTemplate || '第 {n} 章';
      const nextFloorLabel = floorTemplate.replace(/\{n\}/g, String(chapterNum));

      if (mes.getAttribute(FLOOR_ATTR) !== nextFloorLabel) {
        mes.setAttribute(FLOOR_ATTR, nextFloorLabel);
      }
      const floorCssVar = JSON.stringify(nextFloorLabel);
      if (mes.style.getPropertyValue('--cur-ai-floor') !== floorCssVar) {
        mes.style.setProperty('--cur-ai-floor', floorCssVar, 'important');
      }

      const chapterTitle = extractAndHideFirstChapterTitle(doc, mes, profile, isStreamingTarget);

      if (useReplace) {
        if (aiFloorParsed && !aiFloorParsed.isPseudo) {
          applyDomReplacement(mes, aiFloorParsed, nextFloorLabel, 'ai_floor');
        }
        if (titleParsed && !titleParsed.isPseudo) {
          applyDomReplacement(mes, titleParsed, chapterTitle, 'title');
        }
      }

      syncFallbackHeader(doc, mes, nextFloorLabel, chapterTitle, profile);
    });

    return true;
  }

  // =========================================================================
  // 10. 现代极简日夜双套 UI（零括号文案）
  // =========================================================================

  const ICON_SUN = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  const ICON_MOON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
  const ICON_REFRESH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`;
  const ICON_CLOSE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

  function ensureUiStyle(doc) {
    if (doc.getElementById(UI_STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = UI_STYLE_ID;
    style.textContent = `
      .${HIGHLIGHT_CLASS} {
        outline: 2px dashed #6366f1 !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.24) !important;
        transition: outline 0.15s ease, box-shadow 0.15s ease !important;
      }

      #${PICKER_BAR_ID} {
        position: fixed;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 100001;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        max-width: calc(100vw - 24px);
        padding: 8px 12px;
        border-radius: 18px;
        font-size: 12px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
        backdrop-filter: blur(16px);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
        transition: top 0.18s ease, bottom 0.18s ease;
      }
      #${PICKER_BAR_ID} .st-dc-picker-top {
        display: flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
      }
      #${PICKER_BAR_ID} .st-dc-picker-choices {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
        max-width: 100%;
      }
      #${PICKER_BAR_ID} .st-dc-choice-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 10px;
        border-radius: 999px;
        border: 1px solid rgba(99, 102, 241, 0.4);
        background: rgba(99, 102, 241, 0.14);
        color: inherit;
        font-size: 11px;
        cursor: pointer;
      }
      #${PICKER_BAR_ID} .st-dc-choice-chip em {
        font-style: normal;
        opacity: 0.78;
        max-width: 96px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      #${PICKER_BAR_ID}[data-pos="top"] {
        top: calc(14px + env(safe-area-inset-top, 0px));
        bottom: auto;
      }
      #${PICKER_BAR_ID}[data-theme="dark"] {
        background: rgba(20, 21, 26, 0.92);
        color: #f1f5f9;
        border: 1px solid rgba(255, 255, 255, 0.14);
      }
      #${PICKER_BAR_ID}[data-theme="light"] {
        background: rgba(255, 255, 255, 0.94);
        color: #0f172a;
        border: 1px solid rgba(15, 23, 42, 0.12);
      }
      #${PICKER_BAR_ID} .st-dc-picker-dock {
        width: 24px;
        height: 24px;
        padding: 0;
        border-radius: 50%;
        border: 1px solid currentColor;
        border-color: rgba(148, 163, 184, 0.35);
        background: transparent;
        color: inherit;
        font-size: 12px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      #${PICKER_BAR_ID} .st-dc-picker-cancel {
        padding: 4px 11px;
        border-radius: 999px;
        border: none;
        background: #4f46e5;
        color: #fff;
        font-size: 12px;
        cursor: pointer;
      }

      #${PANEL_ID} {
        --dc-bg: #14151a;
        --dc-surface: #1c1e26;
        --dc-surface-2: #242731;
        --dc-border: rgba(255, 255, 255, 0.08);
        --dc-border-strong: rgba(255, 255, 255, 0.15);
        --dc-text: #f1f5f9;
        --dc-text-sub: #94a3b8;
        --dc-accent: #6366f1;
        --dc-accent-hover: #4f46e5;
        --dc-accent-soft: rgba(99, 102, 241, 0.16);
        --dc-accent-text: #a5b4fc;
        --dc-input-bg: #111217;
        --dc-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
        --dc-backdrop: rgba(8, 9, 12, 0.62);

        position: fixed;
        inset: 0;
        z-index: 99999;
        background: var(--dc-backdrop);
        backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        animation: stDcFadeIn 0.16s ease-out;
      }

      #${PANEL_ID}[data-theme="light"] {
        --dc-bg: #ffffff;
        --dc-surface: #f6f7f9;
        --dc-surface-2: #edf0f5;
        --dc-border: rgba(15, 23, 42, 0.08);
        --dc-border-strong: rgba(15, 23, 42, 0.15);
        --dc-text: #0f172a;
        --dc-text-sub: #64748b;
        --dc-accent: #4f46e5;
        --dc-accent-hover: #4338ca;
        --dc-accent-soft: rgba(79, 70, 229, 0.1);
        --dc-accent-text: #4338ca;
        --dc-input-bg: #ffffff;
        --dc-shadow: 0 24px 64px rgba(15, 23, 42, 0.16);
        --dc-backdrop: rgba(15, 23, 42, 0.34);
      }

      @keyframes stDcFadeIn {
        from { opacity: 0; transform: scale(0.98); }
        to { opacity: 1; transform: scale(1); }
      }

      #${PANEL_ID} .st-dc-card {
        width: min(500px, 95vw);
        max-height: 86vh;
        overflow-y: auto;
        background: var(--dc-bg);
        color: var(--dc-text);
        border: 1px solid var(--dc-border);
        border-radius: 18px;
        padding: 20px 22px;
        box-shadow: var(--dc-shadow);
        font-size: 13px;
        line-height: 1.5;
      }

      #${PANEL_ID} .st-dc-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 16px;
      }
      #${PANEL_ID} .st-dc-title-wrap {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #${PANEL_ID} .st-dc-title {
        font-size: 16px;
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      #${PANEL_ID} .st-dc-ver {
        font-size: 11px;
        font-weight: 500;
        padding: 2px 7px;
        border-radius: 999px;
        background: var(--dc-accent-soft);
        color: var(--dc-accent-text);
      }
      #${PANEL_ID} .st-dc-header-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      #${PANEL_ID} .st-dc-icon-btn {
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid var(--dc-border);
        background: var(--dc-surface);
        color: var(--dc-text-sub);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      #${PANEL_ID} .st-dc-icon-btn:hover {
        color: var(--dc-text);
        border-color: var(--dc-border-strong);
        background: var(--dc-surface-2);
      }

      #${PANEL_ID} .st-dc-section {
        margin-bottom: 14px;
        padding: 14px;
        border-radius: 14px;
        background: var(--dc-surface);
        border: 1px solid var(--dc-border);
      }
      #${PANEL_ID} .st-dc-sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }
      #${PANEL_ID} .st-dc-sec-title {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--dc-text-sub);
      }

      #${PANEL_ID} .st-dc-theme-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 12px;
      }
      #${PANEL_ID} .st-dc-theme-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 500;
        color: var(--dc-text);
        min-width: 0;
        flex: 1;
      }
      #${PANEL_ID} .st-dc-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #10b981;
        flex-shrink: 0;
      }
      #${PANEL_ID} .st-dc-dot.offline {
        background: var(--dc-text-sub);
      }

      /* 现代分段控件 */
      #${PANEL_ID} .st-dc-segment {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 3px;
        padding: 3px;
        border-radius: 10px;
        background: var(--dc-surface-2);
        border: 1px solid var(--dc-border);
      }
      #${PANEL_ID} .st-dc-seg-btn {
        border: none;
        background: transparent;
        color: var(--dc-text-sub);
        font-size: 12px;
        font-weight: 500;
        padding: 6px 8px;
        border-radius: 7px;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      #${PANEL_ID} .st-dc-seg-btn.active {
        background: var(--dc-bg);
        color: var(--dc-text);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
      }

      /* 现代 Toggle 开关 */
      #${PANEL_ID} .st-dc-toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 10px;
      }
      #${PANEL_ID} .st-dc-toggle-label {
        font-size: 12px;
        color: var(--dc-text);
      }
      #${PANEL_ID} .st-dc-switch {
        position: relative;
        width: 34px;
        height: 20px;
        flex-shrink: 0;
      }
      #${PANEL_ID} .st-dc-switch input {
        opacity: 0;
        width: 0;
        height: 0;
      }
      #${PANEL_ID} .st-dc-slider {
        position: absolute;
        inset: 0;
        border-radius: 999px;
        background: var(--dc-border-strong);
        cursor: pointer;
        transition: background 0.18s ease;
      }
      #${PANEL_ID} .st-dc-slider::before {
        content: "";
        position: absolute;
        left: 2px;
        top: 2px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #ffffff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
        transition: transform 0.18s ease;
      }
      #${PANEL_ID} .st-dc-switch input:checked + .st-dc-slider {
        background: var(--dc-accent);
      }
      #${PANEL_ID} .st-dc-switch input:checked + .st-dc-slider::before {
        transform: translateX(14px);
      }

      #${PANEL_ID} .st-dc-bind-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--dc-bg);
        border: 1px solid var(--dc-border);
        margin-bottom: 8px;
      }
      #${PANEL_ID} .st-dc-bind-k {
        font-size: 11px;
        color: var(--dc-text-sub);
      }
      #${PANEL_ID} .st-dc-bind-v {
        font-size: 13px;
        font-weight: 500;
        color: var(--dc-text);
        margin-top: 1px;
      }

      #${PANEL_ID} .st-dc-field-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        margin-top: 10px;
      }
      #${PANEL_ID} .st-dc-field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      #${PANEL_ID} .st-dc-field label {
        font-size: 11px;
        color: var(--dc-text-sub);
      }
      #${PANEL_ID} input[type="text"],
      #${PANEL_ID} input[type="number"],
      #${PANEL_ID} select {
        width: 100%;
        box-sizing: border-box;
        padding: 7px 10px;
        border-radius: 9px;
        border: 1px solid var(--dc-border);
        background: var(--dc-input-bg);
        color: var(--dc-text);
        font-size: 12px;
        outline: none;
        transition: border-color 0.15s ease;
      }
      #${PANEL_ID} input[type="text"]:focus,
      #${PANEL_ID} input[type="number"]:focus,
      #${PANEL_ID} select:focus {
        border-color: var(--dc-accent);
      }

      #${PANEL_ID} .st-dc-btn {
        padding: 6px 12px;
        border-radius: 8px;
        border: 1px solid var(--dc-border);
        background: var(--dc-bg);
        color: var(--dc-text);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }
      #${PANEL_ID} .st-dc-btn:hover {
        border-color: var(--dc-border-strong);
        background: var(--dc-surface-2);
      }
      #${PANEL_ID} .st-dc-btn-primary {
        background: var(--dc-accent);
        border-color: var(--dc-accent);
        color: #ffffff;
      }
      #${PANEL_ID} .st-dc-btn-primary:hover {
        background: var(--dc-accent-hover);
        border-color: var(--dc-accent-hover);
      }
      #${PANEL_ID} .st-dc-btn-ghost {
        background: transparent;
        border-color: transparent;
        color: var(--dc-text-sub);
      }
      #${PANEL_ID} .st-dc-btn-ghost:hover {
        color: var(--dc-text);
        background: var(--dc-surface-2);
      }

      #${PANEL_ID} .st-dc-slot-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 10px;
        max-height: 176px;
        overflow-y: auto;
      }
      #${PANEL_ID} .st-dc-slot-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--dc-bg);
        border: 1px solid var(--dc-border);
        transition: border-color 0.15s ease;
      }
      #${PANEL_ID} .st-dc-slot-item:hover {
        border-color: var(--dc-accent);
      }
      #${PANEL_ID} .st-dc-slot-meta {
        min-width: 0;
        flex: 1;
      }
      #${PANEL_ID} .st-dc-slot-name {
        font-size: 12px;
        font-weight: 500;
        color: var(--dc-text);
      }
      #${PANEL_ID} .st-dc-slot-prev {
        font-size: 11px;
        color: var(--dc-text-sub);
        margin-top: 2px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      #${PANEL_ID} .st-dc-subtext {
        font-size: 11px;
        color: var(--dc-text-sub);
        margin-top: 6px;
      }

      #${PANEL_ID} details.st-dc-adv {
        margin-top: 10px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--dc-bg);
        border: 1px solid var(--dc-border);
      }
      #${PANEL_ID} details.st-dc-adv summary {
        cursor: pointer;
        font-size: 12px;
        color: var(--dc-text-sub);
        user-select: none;
      }

      #${PANEL_ID} .st-dc-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-top: 16px;
        padding-top: 12px;
        border-top: 1px solid var(--dc-border);
      }
    `;
    (doc.head || doc.documentElement).appendChild(style);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openConfigPanel(doc) {
    ensureUiStyle(doc);
    const existing = doc.getElementById(PANEL_ID);
    if (existing) existing.remove();

    const win = resolveTargetWindow(doc);
    if (!currentStore) currentStore = loadStore(win);
    const tm = getThemeManager(win);
    let themeName = detectCurrentThemeName(doc, win);
    let profile = getActiveProfile(currentStore, themeName);
    let currentUiTheme = resolveUiTheme(doc, win, currentStore);

    const overlay = doc.createElement('div');
    overlay.id = PANEL_ID;
    overlay.setAttribute('data-theme', currentUiTheme);

    const presetOptions = Object.entries(EXTRACTOR_PRESETS)
      .map(
        ([k, v]) =>
          `<option value="${k}" ${profile.extractorPreset === k ? 'selected' : ''}>${escapeHtml(v.name)}</option>`
      )
      .join('');

    const hasHotReload = typeof win.STDynamicChapterHotReload === 'function';
    const latestAi = getLatestAiMessage(doc);
    const liveFloor = (latestAi && latestAi.getAttribute(FLOOR_ATTR)) || '未检测到消息';
    const liveTitle = (latestAi && latestAi.getAttribute(TITLE_ATTR)) || '';

    // 若主题伴侣已联动，提供美化快切下拉框
    let themeBarHtml = `
      <div class="st-dc-theme-pill">
        <span class="st-dc-dot offline"></span>
        <span>${escapeHtml(themeName)}</span>
      </div>
    `;
    if (tm) {
      try {
        const list = tm.getThemeList();
        const opts = list
          .map(
            (t) =>
              `<option value="${escapeHtml(t.name)}" ${t.name === themeName ? 'selected' : ''}>${t.isFavorite ? '★ ' : ''}${escapeHtml(t.name)}</option>`
          )
          .join('');
        themeBarHtml = `
          <div class="st-dc-theme-pill">
            <span class="st-dc-dot" title="已联动主题伴侣"></span>
            <select id="st-dc-tm-switcher" style="flex:1;">${opts}</select>
          </div>
        `;
      } catch (_) {}
    }

    overlay.innerHTML = `
      <div class="st-dc-card">
        <div class="st-dc-header">
          <div class="st-dc-title-wrap">
            <span class="st-dc-title">动态章节</span>
            <span class="st-dc-ver">v${VERSION}</span>
          </div>
          <div class="st-dc-header-actions">
            <button type="button" class="st-dc-icon-btn" id="st-dc-theme-toggle" title="切换日夜外观">
              ${currentUiTheme === 'dark' ? ICON_SUN : ICON_MOON}
            </button>
            ${
              hasHotReload
                ? `<button type="button" class="st-dc-icon-btn" id="st-dc-hot-reload" title="检查热更新">${ICON_REFRESH}</button>`
                : ''
            }
            <button type="button" class="st-dc-icon-btn" id="st-dc-close" title="关闭">${ICON_CLOSE}</button>
          </div>
        </div>

        <div class="st-dc-section" style="padding:10px 14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;">
            <span><span style="color:var(--dc-text-sub);">最新章节</span> <b>${escapeHtml(liveFloor)}</b></span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              <span style="color:var(--dc-text-sub);">识别标题</span>
              <b style="color:${liveTitle ? 'var(--dc-accent-text)' : 'var(--dc-text-sub)'};">${escapeHtml(liveTitle || '未匹配到')}</b>
            </span>
          </div>
        </div>

        <div class="st-dc-section">
          <div class="st-dc-sec-head">
            <span class="st-dc-sec-title">外观</span>
          </div>
          <div class="st-dc-theme-bar">
            ${themeBarHtml}
          </div>
          <div class="st-dc-toggle-row" style="margin-top:0;margin-bottom:10px;">
            <span class="st-dc-toggle-label">当前美化启用</span>
            <label class="st-dc-switch">
              <input type="checkbox" id="st-dc-profile-enabled" ${profile.enabled !== false ? 'checked' : ''} />
              <span class="st-dc-slider"></span>
            </label>
          </div>
          <div class="st-dc-toggle-row" style="margin-top:0;margin-bottom:12px;">
            <span class="st-dc-toggle-label">按主题独立保存</span>
            <label class="st-dc-switch">
              <input type="checkbox" id="st-dc-per-theme" ${currentStore.perThemeProfile ? 'checked' : ''} />
              <span class="st-dc-slider"></span>
            </label>
          </div>
          <div class="st-dc-segment" id="st-dc-mode-seg">
            <button type="button" class="st-dc-seg-btn ${profile.displayMode === 'replace' ? 'active' : ''}" data-mode="replace">替换美化</button>
            <button type="button" class="st-dc-seg-btn ${profile.displayMode === 'fallback' ? 'active' : ''}" data-mode="fallback">内置标题栏</button>
            <button type="button" class="st-dc-seg-btn ${profile.displayMode === 'both' ? 'active' : ''}" data-mode="both">全部启用</button>
          </div>
          <div class="st-dc-field" id="st-dc-fallback-style-row" style="margin-top:10px;${profile.displayMode === 'replace' ? 'display:none;' : ''}">
            <label>标题栏风格</label>
            <select id="st-dc-fallback-style">
              <option value="serif" ${profile.fallbackStyle === 'serif' ? 'selected' : ''}>居中衬线</option>
              <option value="magazine" ${profile.fallbackStyle === 'magazine' ? 'selected' : ''}>左右分栏</option>
              <option value="minimal" ${profile.fallbackStyle === 'minimal' ? 'selected' : ''}>极简胶囊</option>
            </select>
          </div>
        </div>

        <div class="st-dc-section">
          <div class="st-dc-sec-head">
            <span class="st-dc-sec-title">替换位置</span>
            <button type="button" class="st-dc-btn st-dc-btn-primary" id="st-dc-scan-btn">扫描位置</button>
          </div>

          <div class="st-dc-bind-card">
            <div>
              <div class="st-dc-bind-k">章节号</div>
              <div class="st-dc-bind-v" id="st-dc-floor-friendly">${escapeHtml(describeSelectorInPlainChinese(profile.floorTarget))}</div>
            </div>
            <button type="button" class="st-dc-btn" id="st-dc-pick-floor">页面点选</button>
          </div>

          <div class="st-dc-bind-card">
            <div>
              <div class="st-dc-bind-k">大标题</div>
              <div class="st-dc-bind-v" id="st-dc-title-friendly">${escapeHtml(describeSelectorInPlainChinese(profile.titleTarget))}</div>
            </div>
            <button type="button" class="st-dc-btn" id="st-dc-pick-title">页面点选</button>
          </div>

          <div class="st-dc-slot-list" id="st-dc-slot-list"></div>

          <div class="st-dc-field-grid">
            <div class="st-dc-field">
              <label>章节号格式</label>
              <input type="text" id="st-dc-ai-floor-tpl" value="${escapeHtml(profile.aiFloorTemplate)}" />
            </div>
            <div class="st-dc-field">
              <label>用户楼层标签</label>
              <input type="text" id="st-dc-user-floor-label" value="${escapeHtml(profile.userFloorLabel)}" />
            </div>
          </div>

          <div class="st-dc-toggle-row">
            <span class="st-dc-toggle-label">显示用户楼层标签</span>
            <label class="st-dc-switch">
              <input type="checkbox" id="st-dc-enable-user-floor" ${profile.enableUserFloor ? 'checked' : ''} />
              <span class="st-dc-slider"></span>
            </label>
          </div>

          <details class="st-dc-adv">
            <summary>高级选择器</summary>
            <div class="st-dc-field-grid">
              <div class="st-dc-field">
                <label>章节号选择器</label>
                <input type="text" id="st-dc-floor-target" value="${escapeHtml(profile.floorTarget)}" />
              </div>
              <div class="st-dc-field">
                <label>大标题选择器</label>
                <input type="text" id="st-dc-title-target" value="${escapeHtml(profile.titleTarget)}" />
              </div>
            </div>
          </details>
        </div>

        <div class="st-dc-section">
          <div class="st-dc-sec-head">
            <span class="st-dc-sec-title">标题识别</span>
          </div>
          <div class="st-dc-field">
            <label>识别规则</label>
            <select id="st-dc-extractor-preset">${presetOptions}</select>
            <div class="st-dc-subtext" id="st-dc-preset-desc">${escapeHtml((EXTRACTOR_PRESETS[profile.extractorPreset] || EXTRACTOR_PRESETS.status_bar_4).desc)}</div>
          </div>
          <div id="st-dc-custom-regex-box" style="margin-top:10px;${profile.extractorPreset === 'custom' ? '' : 'display:none;'}">
            <div class="st-dc-field">
              <label>正则表达式</label>
              <input type="text" id="st-dc-custom-pattern" value="${escapeHtml(profile.customPattern)}" placeholder="【([^】]{1,30})】" />
            </div>
            <div class="st-dc-field-grid">
              <div class="st-dc-field">
                <label>捕获组序号</label>
                <input type="number" min="0" max="9" id="st-dc-custom-group" value="${Number(profile.customGroupIndex) || 1}" />
              </div>
              <div class="st-dc-field">
                <label>正文处理</label>
                <select id="st-dc-custom-hide">
                  <option value="full" ${profile.customHideMode === 'full' ? 'selected' : ''}>隐藏完整匹配</option>
                  <option value="group" ${profile.customHideMode === 'group' ? 'selected' : ''}>仅隐藏标题</option>
                  <option value="none" ${profile.customHideMode === 'none' ? 'selected' : ''}>保留正文</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div class="st-dc-footer">
          <button type="button" class="st-dc-btn st-dc-btn-ghost" id="st-dc-reset-btn">恢复默认</button>
          <button type="button" class="st-dc-btn st-dc-btn-primary" id="st-dc-save-btn">保存</button>
        </div>
      </div>
    `;

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        clearHighlight(doc);
        overlay.remove();
      }
    });
    (doc.body || doc.documentElement).appendChild(overlay);

    const $ = (id) => overlay.querySelector(`#${id}`);
    const slotListEl = $('st-dc-slot-list');
    let selectedDisplayMode = profile.displayMode || 'replace';

    const setFloorSelector = (sel) => {
      $('st-dc-floor-target').value = sel;
      $('st-dc-floor-friendly').textContent = describeSelectorInPlainChinese(sel);
    };

    const setTitleSelector = (sel) => {
      $('st-dc-title-target').value = sel;
      $('st-dc-title-friendly').textContent = describeSelectorInPlainChinese(sel);
    };

    // 日夜双套切换
    $('st-dc-theme-toggle').addEventListener('click', () => {
      currentUiTheme = currentUiTheme === 'dark' ? 'light' : 'dark';
      currentStore.uiTheme = currentUiTheme;
      saveStore(win, currentStore);
      overlay.setAttribute('data-theme', currentUiTheme);
      $('st-dc-theme-toggle').innerHTML = currentUiTheme === 'dark' ? ICON_SUN : ICON_MOON;
    });

    // 联动主题伴侣快切美化
    const tmSwitcher = $('st-dc-tm-switcher');
    if (tmSwitcher && tm) {
      tmSwitcher.addEventListener('change', (e) => {
        const nextTheme = e.target.value;
        if (!nextTheme) return;
        tm.switchTheme(nextTheme);
        setTimeout(() => {
          updateAllMessages(doc);
          openConfigPanel(doc);
        }, 160);
      });
    }

    // 分段控件切换
    overlay.querySelectorAll('#st-dc-mode-seg .st-dc-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDisplayMode = btn.getAttribute('data-mode');
        overlay.querySelectorAll('#st-dc-mode-seg .st-dc-seg-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        $('st-dc-fallback-style-row').style.display =
          selectedDisplayMode === 'replace' ? 'none' : '';
      });
    });

    const renderScanResults = () => {
      const slots = scanCurrentThemeSlots(doc, win);
      if (!slots.length) {
        slotListEl.innerHTML = `<div class="st-dc-subtext">未找到固定装饰文字，可使用页面点选或切换内置标题栏。</div>`;
        return;
      }
      slotListEl.innerHTML = slots
        .map(
          (s, idx) => `
          <div class="st-dc-slot-item" data-slot-idx="${idx}">
            <div class="st-dc-slot-meta">
              <div class="st-dc-slot-name">${escapeHtml(s.friendlyName)}</div>
              <div class="st-dc-slot-prev">${escapeHtml(s.hint)} · ${escapeHtml(s.preview)}</div>
            </div>
            <div style="display:flex;gap:4px;flex-shrink:0;">
              <button type="button" class="st-dc-btn" data-bind-floor="${idx}">放章节号</button>
              <button type="button" class="st-dc-btn" data-bind-title="${idx}">放标题</button>
            </div>
          </div>
        `
        )
        .join('');

      slotListEl.querySelectorAll('.st-dc-slot-item').forEach((row) => {
        row.addEventListener('mouseenter', () => {
          const item = slots[Number(row.getAttribute('data-slot-idx'))];
          if (item && item.targetEl) flashHighlightElement(doc, item.targetEl);
        });
      });
      slotListEl.querySelectorAll('[data-bind-floor]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = slots[Number(btn.getAttribute('data-bind-floor'))];
          if (item) setFloorSelector(item.selector);
        });
      });
      slotListEl.querySelectorAll('[data-bind-title]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = slots[Number(btn.getAttribute('data-bind-title'))];
          if (item) setTitleSelector(item.selector);
        });
      });
    };

    $('st-dc-close').addEventListener('click', () => {
      clearHighlight(doc);
      overlay.remove();
    });

    const hotBtn = $('st-dc-hot-reload');
    if (hotBtn) {
      hotBtn.addEventListener('click', async () => {
        hotBtn.disabled = true;
        hotBtn.style.opacity = '0.5';
        try {
          const ok = await win.STDynamicChapterHotReload(true);
          if (ok) {
            overlay.remove();
          } else {
            hotBtn.disabled = false;
            hotBtn.style.opacity = '1';
          }
        } catch (_) {
          hotBtn.disabled = false;
          hotBtn.style.opacity = '1';
        }
      });
    }

    $('st-dc-scan-btn').addEventListener('click', renderScanResults);
    $('st-dc-pick-floor').addEventListener('click', () => {
      startVisualPicker(doc, win, 'floor', setFloorSelector);
    });
    $('st-dc-pick-title').addEventListener('click', () => {
      startVisualPicker(doc, win, 'title', setTitleSelector);
    });

    $('st-dc-floor-target').addEventListener('input', (e) => {
      $('st-dc-floor-friendly').textContent = describeSelectorInPlainChinese(e.target.value);
    });
    $('st-dc-title-target').addEventListener('input', (e) => {
      $('st-dc-title-friendly').textContent = describeSelectorInPlainChinese(e.target.value);
    });

    $('st-dc-extractor-preset').addEventListener('change', (e) => {
      const key = e.target.value;
      const preset = EXTRACTOR_PRESETS[key];
      $('st-dc-preset-desc').textContent = preset ? preset.desc : '';
      $('st-dc-custom-regex-box').style.display = key === 'custom' ? '' : 'none';
    });

    $('st-dc-reset-btn').addEventListener('click', () => {
      restoreAllEffectsOnPage(doc);
      updateActiveProfile(win, currentStore, themeName, createDefaultProfile());
      runSafeUpdate(doc);
      overlay.remove();
    });

    $('st-dc-save-btn').addEventListener('click', () => {
      currentStore.perThemeProfile = $('st-dc-per-theme').checked;
      restoreAllEffectsOnPage(doc);
      updateActiveProfile(win, currentStore, themeName, {
        enabled: $('st-dc-profile-enabled').checked,
        displayMode: selectedDisplayMode,
        fallbackStyle: $('st-dc-fallback-style').value,
        floorTarget: $('st-dc-floor-target').value.trim(),
        userFloorTarget: $('st-dc-floor-target').value.trim(),
        titleTarget: $('st-dc-title-target').value.trim(),
        aiFloorTemplate: $('st-dc-ai-floor-tpl').value || '第 {n} 章',
        userFloorLabel: $('st-dc-user-floor-label').value || '间章',
        enableUserFloor: $('st-dc-enable-user-floor').checked,
        extractorPreset: $('st-dc-extractor-preset').value,
        customPattern: $('st-dc-custom-pattern').value,
        customGroupIndex: Number($('st-dc-custom-group').value) || 1,
        customHideMode: $('st-dc-custom-hide').value,
      });
      clearHighlight(doc);
      runSafeUpdate(doc);
      overlay.remove();
    });
  }

  // =========================================================================
  // 11. 生命周期、主题伴侣事件订阅与热重载清理
  // =========================================================================

  const targetDoc = resolveTargetDocument();
  const targetWin = resolveTargetWindow(targetDoc);

  if (typeof targetDoc[CLEANUP_KEY] === 'function') {
    try {
      targetDoc[CLEANUP_KEY]();
    } catch (_) {}
  }

  let observer = null;
  let menuObserver = null;
  let streamEndTimer = null;
  let observedChat = null;
  let updateTimer = null;
  let bootPollTimer = null;
  let isUpdating = false;
  let isDestroyed = false;

  function ensureMenuWithObserver(doc) {
    if (isDestroyed || !doc) return;
    if (ensureNativeEntryPoints(doc)) return;
    if (menuObserver || !doc.body) return;
    menuObserver = new MutationObserver(() => {
      if (isDestroyed) {
        menuObserver.disconnect();
        menuObserver = null;
        return;
      }
      if (ensureNativeEntryPoints(doc)) {
        menuObserver.disconnect();
        menuObserver = null;
      }
    });
    menuObserver.observe(doc.body, { childList: true, subtree: true });
  }

  function runSafeUpdate(doc) {
    if (isDestroyed || isUpdating) return;
    isUpdating = true;
    try {
      if (observer) observer.disconnect();
      updateAllMessages(doc);
      if (isStreamingNow(doc)) {
        // 流式输出期间安排一次结束后收尾检查，确保生成停止后立刻完成最终正文隐藏
        if (streamEndTimer) clearTimeout(streamEndTimer);
        streamEndTimer = setTimeout(() => {
          streamEndTimer = null;
          if (!isDestroyed) scheduleUpdate(120);
        }, 650);
      }
      attachObserver(doc, true);
    } finally {
      isUpdating = false;
    }
  }

  function scheduleUpdate(delayMs = 120) {
    if (isDestroyed || isUpdating) return;
    if (updateTimer) clearTimeout(updateTimer);
    updateTimer = setTimeout(() => {
      updateTimer = null;
      if (isDestroyed) return;
      const doc = resolveTargetDocument();
      runSafeUpdate(doc);
    }, delayMs);
  }

  function attachObserver(doc, forceReattach = false) {
    if (isDestroyed) return;
    const chatEl = doc.querySelector('#chat');
    if (!chatEl) return;
    if (!forceReattach && chatEl === observedChat && observer) return;

    if (observer) {
      observer.disconnect();
      observer = null;
    }

    observedChat = chatEl;
    observer = new MutationObserver((mutations) => {
      if (isUpdating || isDestroyed) return;
      for (const m of mutations) {
        if (
          m.target &&
          m.target.nodeType === Node.ELEMENT_NODE &&
          (m.target.classList.contains(HIDDEN_SPAN_CLASS) ||
            m.target.classList.contains(FALLBACK_HEADER_CLASS) ||
            m.target.closest(`.${FALLBACK_HEADER_CLASS}`))
        ) {
          continue;
        }
        if (m.type === 'childList' || m.type === 'characterData') {
          scheduleUpdate(150);
          break;
        }
      }
    });

    observer.observe(chatEl, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function handleInteractionClick(e) {
    const target = e.target;
    if (!target || !target.closest) return;
    if (target.closest('#extensionsMenuButton')) {
      ensureNativeEntryPoints(resolveTargetDocument());
      setTimeout(() => ensureNativeEntryPoints(resolveTargetDocument()), 50);
    }
    if (
      target.closest(
        '.swipe_left, .swipe_right, .mes_delete, #show_more_messages, .mes_buttons, .mes_edit_done, .mes_edit_cancel, #themes'
      )
    ) {
      setTimeout(scheduleUpdate, 80);
      setTimeout(scheduleUpdate, 300);
    }
  }

  function handleHotkey(e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key && e.key.toLowerCase() === 'c') {
      const tag = (e.target && e.target.tagName) || '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
      e.preventDefault();
      openConfigPanel(resolveTargetDocument());
    }
  }

  function handleThemeManagerEvent() {
    const doc = resolveTargetDocument();
    restoreAllDomReplacements(doc);
    setTimeout(scheduleUpdate, 60);
    setTimeout(scheduleUpdate, 240);
  }

  function bindInteractions(doc) {
    doc.removeEventListener('click', handleInteractionClick, true);
    doc.addEventListener('click', handleInteractionClick, true);
    doc.removeEventListener('keydown', handleHotkey, true);
    doc.addEventListener('keydown', handleHotkey, true);
    doc.removeEventListener('themeManager:ready', handleThemeManagerEvent);
    doc.addEventListener('themeManager:ready', handleThemeManagerEvent);
    doc.removeEventListener('themeManager:themeChanged', handleThemeManagerEvent);
    doc.addEventListener('themeManager:themeChanged', handleThemeManagerEvent);
  }

  function performFullCleanup() {
    if (isDestroyed) return;
    isDestroyed = true;
    if (typeof activePickerCleanup === 'function') {
      try {
        activePickerCleanup();
      } catch (_) {}
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (menuObserver) {
      menuObserver.disconnect();
      menuObserver = null;
    }
    observedChat = null;
    if (updateTimer) {
      clearTimeout(updateTimer);
      updateTimer = null;
    }
    if (streamEndTimer) {
      clearTimeout(streamEndTimer);
      streamEndTimer = null;
    }
    if (bootPollTimer) {
      clearInterval(bootPollTimer);
      bootPollTimer = null;
    }
    try {
      window.removeEventListener('unload', performFullCleanup);
      window.removeEventListener('pagehide', performFullCleanup);
      targetDoc.removeEventListener('click', handleInteractionClick, true);
      targetDoc.removeEventListener('keydown', handleHotkey, true);
      targetDoc.removeEventListener('themeManager:ready', handleThemeManagerEvent);
      targetDoc.removeEventListener('themeManager:themeChanged', handleThemeManagerEvent);
      restoreAllEffectsOnPage(targetDoc);
      clearHighlight(targetDoc);
      [EXT_MENU_ITEM_ID, PANEL_ID, PICKER_BAR_ID, STYLE_ID, UI_STYLE_ID].forEach(
        (id) => {
          const el = targetDoc.getElementById(id);
          if (el) el.remove();
        }
      );
      if (targetDoc[CLEANUP_KEY] === performFullCleanup) {
        delete targetDoc[CLEANUP_KEY];
      }
    } catch (_) {}
  }

  targetDoc[CLEANUP_KEY] = performFullCleanup;
  // 酒馆助手禁用/卸载脚本会销毁沙箱 iframe，监听 unload/pagehide 确保自动彻底清场
  window.addEventListener('unload', performFullCleanup);
  window.addEventListener('pagehide', performFullCleanup);

  targetWin.STDynamicChapter = {
    version: VERSION,
    namespace: SCRIPT_NS,
    openPanel: () => openConfigPanel(resolveTargetDocument()),
    refresh: () => runSafeUpdate(resolveTargetDocument()),
    scan: () => {
      const d = resolveTargetDocument();
      return scanCurrentThemeSlots(d, resolveTargetWindow(d));
    },
    destroy: performFullCleanup,
  };

  function boot() {
    if (isDestroyed) return;
    const doc = resolveTargetDocument();
    bindInteractions(doc);
    ensureMenuWithObserver(doc);
    runSafeUpdate(doc);

    // 仅在尚未找到 #chat 时短暂轮询等待就绪，就绪后立刻停止，彻底杜绝高频轮询卡顿
    let attempts = 0;
    bootPollTimer = setInterval(() => {
      if (isDestroyed) {
        clearInterval(bootPollTimer);
        bootPollTimer = null;
        return;
      }
      attempts += 1;
      const currentDoc = resolveTargetDocument();
      bindInteractions(currentDoc);
      ensureMenuWithObserver(currentDoc);
      const ready = Boolean(currentDoc.querySelector('#chat'));
      if (ready) {
        runSafeUpdate(currentDoc);
        clearInterval(bootPollTimer);
        bootPollTimer = null;
      } else if (attempts >= 40) {
        clearInterval(bootPollTimer);
        bootPollTimer = null;
      }
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
