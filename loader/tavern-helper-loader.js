/**
 * SillyTavern Dynamic Chapter - 酒馆助手 (Tavern Helper) 秒级热更新加载器
 * 仓库: https://github.com/cone97218-alt/chapter
 *
 * 特性：
 * 1. 秒开体验：若本地已有缓存，先立即启动缓存版本，同时后台静默检查 GitHub 最新提交
 * 2. 秒级热更新：通过 GitHub Commit SHA 定位最新文件，绕过 jsDelivr 分支缓存延迟，发现新版自动原地热重载
 * 3. 多源容灾：jsDelivr (SHA) -> Fastly (SHA) -> GitHub Raw -> jsDelivr (main) -> 本地离线缓存
 * 4. 暴露全局热更新函数：在脚本面板内点击「检查热更新」即可不刷新页面升级到最新版
 */
(async () => {
  'use strict';

  const GITHUB_USER = 'cone97218-alt';
  const GITHUB_REPO = 'chapter';
  const GITHUB_BRANCH = 'main';
  const SCRIPT_PATH = 'dist/st-dynamic-chapter.js';

  const CACHE_KEY = 'st_dynamic_chapter_hot_cache_v2';
  const LOG_PREFIX = '[ST-DynamicChapter HotLoader]';

  function resolveHostWindow() {
    try {
      if (window.parent && window.parent.document && window.parent.document.querySelector('#chat')) {
        return window.parent;
      }
    } catch (_) {}
    try {
      if (window.top && window.top.document && window.top.document.querySelector('#chat')) {
        return window.top;
      }
    } catch (_) {}
    return window;
  }

  const hostWin = resolveHostWindow();

  function getStorage() {
    try {
      return hostWin.localStorage || window.localStorage;
    } catch (_) {
      return window.localStorage;
    }
  }

  function readCache() {
    try {
      const raw = getStorage().getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeCache(data) {
    try {
      getStorage().setItem(CACHE_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  async function fetchTextWithTimeout(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method: 'GET', cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchLatestCommitSha() {
    const apiUrl = `https://api.github.com/repos/${GITHUB_USER}/${GITHUB_REPO}/commits/${GITHUB_BRANCH}`;
    const text = await fetchTextWithTimeout(apiUrl, 5000);
    const json = JSON.parse(text);
    return json && json.sha ? String(json.sha).trim() : '';
  }

  function buildSourceUrls(sha) {
    const ts = Date.now();
    const urls = [];
    if (sha) {
      urls.push(`https://cdn.jsdelivr.net/gh/${GITHUB_USER}/${GITHUB_REPO}@${sha}/${SCRIPT_PATH}`);
      urls.push(`https://fastly.jsdelivr.net/gh/${GITHUB_USER}/${GITHUB_REPO}@${sha}/${SCRIPT_PATH}`);
    }
    urls.push(`https://raw.githubusercontent.com/${GITHUB_USER}/${GITHUB_REPO}/${GITHUB_BRANCH}/${SCRIPT_PATH}?t=${ts}`);
    urls.push(`https://cdn.jsdelivr.net/gh/${GITHUB_USER}/${GITHUB_REPO}@${GITHUB_BRANCH}/${SCRIPT_PATH}?t=${ts}`);
    return urls;
  }

  function executeHotCode(code) {
    // 核心脚本内部自带 CLEANUP_KEY 热重载清理逻辑，直接执行即可无损替换旧实例
    const runner = new Function(code);
    runner();
  }

  async function hotReload(force = false) {
    const cached = readCache();
    let latestSha = '';
    try {
      latestSha = await fetchLatestCommitSha();
    } catch (err) {
      console.warn(`${LOG_PREFIX} 获取最新 Commit 失败，将直接尝试多源拉取:`, err && err.message ? err.message : err);
    }

    // 若非强制刷新且本地缓存 SHA 与远端一致，直接跳过重复下载
    if (!force && latestSha && cached && cached.sha === latestSha && cached.code) {
      console.info(`${LOG_PREFIX} 已是最新版本 (${latestSha.slice(0, 7)})`);
      return true;
    }

    const sources = buildSourceUrls(latestSha);
    for (const url of sources) {
      try {
        const code = await fetchTextWithTimeout(url, 8000);
        if (!code || code.length < 200 || !code.includes('STDynamicChapter')) {
          throw new Error('脚本校验未通过');
        }
        const isChanged = !cached || cached.code !== code || (latestSha && cached.sha !== latestSha);
        writeCache({
          sha: latestSha || (cached && cached.sha) || '',
          code,
          source: url,
          updatedAt: Date.now(),
        });
        if (isChanged || force || !cached) {
          executeHotCode(code);
          console.info(`${LOG_PREFIX} 热更新成功 (${latestSha ? latestSha.slice(0, 7) : 'latest'}): ${url}`);
        }
        return true;
      } catch (err) {
        console.warn(`${LOG_PREFIX} 源不可用 (${url}):`, err && err.message ? err.message : err);
      }
    }
    return false;
  }

  // 暴露给核心脚本面板中的「检查热更新」按钮调用
  hostWin.STDynamicChapterHotReload = hotReload;
  window.STDynamicChapterHotReload = hotReload;

  // 1. 若本地已有缓存，先秒开启动，避免等待网络
  const initialCache = readCache();
  if (initialCache && initialCache.code) {
    try {
      executeHotCode(initialCache.code);
    } catch (err) {
      console.warn(`${LOG_PREFIX} 本地缓存执行异常，等待远程拉取:`, err);
    }
  }

  // 2. 后台静默检查并热更新到 GitHub 最新版
  const ok = await hotReload(!initialCache);
  if (!ok && !initialCache) {
    console.error(`${LOG_PREFIX} 首次加载失败且无本地缓存，请确认仓库 https://github.com/${GITHUB_USER}/${GITHUB_REPO} 已推送 dist/st-dynamic-chapter.js。`);
  }
})();
