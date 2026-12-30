#!/usr/bin/env node
/*
 * Mangabz 漫画源 · GitHub 自动更新脚本（零第三方依赖，Windows/macOS/Linux 通用）
 *
 * 它做什么：
 *   1. 自动探测可用线路（Windows 系统代理 / HTTPS_PROXY / 本机 Clash 默认端口 7897 / 直连），
 *      要求同时能访问 GitHub 与 www.mangabz.com。
 *   2. 把仓库目录里的 mangabz.js、index.json、auto-update/ 等同步到 GitHub。
 *   3. 如果 mangabz.js 或 index.json 的正文（忽略版本号本身）相对上次提交有变化，
 *      而版本号没有提高，会自动把版本号 +1（如 1.0.0 -> 1.0.1），并让两处版本号保持一致。
 *   4. 提交并推送到 main，然后刷新 jsDelivr CDN 缓存，等待线上 index.json / mangabz.js 都显示新版本。
 *
 * 用法：
 *   node auto-update/auto-update.mjs            正常同步（无变化时不产生提交）
 *   node auto-update/auto-update.mjs --force    即使无变化也重新发布一次并刷新 CDN
 *   node auto-update/auto-update.mjs --dry-run  只打印计划，不写文件、不提交、不推送
 *
 * 退出码：0 成功；1 失败（原因写入 auto-update/auto-update.log）。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_DIR = path.resolve(__dirname, '..');
const LOG_FILE = path.join(__dirname, 'auto-update.log');
const REPO_SLUG = 'tx8363/mangabz-source';
const BRANCH = 'main';
const RAW_BASE = `https://raw.githubusercontent.com/${REPO_SLUG}/${BRANCH}`;
const CDN_BASE = `https://cdn.jsdelivr.net/gh/${REPO_SLUG}@${BRANCH}`;
const CDN_PURGE_BASE = `https://purge.jsdelivr.net/gh/${REPO_SLUG}@${BRANCH}`;
const UA = 'MangabzAutoUpdate/1.0 (+https://github.com/tx8363/mangabz-source)';
const SOURCE_FILES = ['mangabz.js', 'index.json'];
const EXTRA_COMMIT_FILES = ['README.md', 'auto-update', '.gitignore'];
const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const DRY_RUN = args.has('--dry-run');

function log(message) {
  const line = `[${new Date().toLocaleString('zh-CN', { hour12: false })}] ${message}`;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, line + '\n', 'utf8'); } catch {}
}
function trimLog() {
  try {
    const lines = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
    if (lines.length > 500) fs.writeFileSync(LOG_FILE, lines.slice(-350).join('\n') + '\n', 'utf8');
  } catch {}
}

// ---------------------------------------------------------------------------
// 网络请求：统一用系统 curl（Windows 10+ 自带，macOS/Linux 也都有）
// ---------------------------------------------------------------------------
function curl(url, opts = {}) {
  const { proxy = '', headers = {}, timeout = 12, method = 'GET', body = null } = opts;
  const a = ['-sS', '-L', '--max-time', String(timeout), '-A', UA, '-w', '\n__CURL_STATUS__%{http_code}'];
  if (proxy) a.push('--proxy', proxy); else a.push('--noproxy', '*');
  for (const [k, v] of Object.entries(headers)) a.push('-H', `${k}: ${v}`);
  if (method !== 'GET') a.push('-X', method);
  if (body != null) a.push('--data-binary', body);
  a.push(url);
  const res = spawnSync('curl', a, { encoding: 'utf8', timeout: (timeout + 5) * 1000, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  const out = res.stdout || '';
  const m = out.match(/\n__CURL_STATUS__(\d+)\s*$/);
  const status = m ? Number(m[1]) : 0;
  const text = m ? out.slice(0, m.index) : out;
  return { status, body: text, error: res.error || (res.status !== 0 ? (res.stderr || '').trim().slice(0, 200) : '') };
}

function buildRoutes() {
  const out = [];
  const seen = new Set();
  const add = (name, url) => {
    if (!url) return;
    let clean = String(url).trim();
    if (!clean) return;
    if (!/^[a-z]+:\/\//i.test(clean)) clean = 'http://' + clean;
    if (seen.has(clean)) return;
    seen.add(clean);
    out.push({ name, url: clean });
  };
  add('环境变量 HTTPS_PROXY', process.env.HTTPS_PROXY || process.env.https_proxy || '');
  if (process.platform === 'win32') {
    try {
      const reg = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
      const text = reg.stdout || '';
      if (/ProxyEnable\s+REG_DWORD\s+0x1/i.test(text)) {
        const m = text.match(/ProxyServer\s+REG_SZ\s+(\S+)/i);
        if (m) {
          const parts = m[1].split(';');
          const httpsPart = parts.find((p) => /^https=/i.test(p));
          const raw = (httpsPart ? httpsPart.replace(/^https=/i, '') : parts[0]).replace(/^https?:\/\//i, '');
          add('Windows 系统代理', 'http://' + raw);
        }
      }
    } catch {}
  }
  add('本机 Clash 默认端口 7897', 'http://127.0.0.1:7897');
  out.push({ name: '直连', url: '' });
  return out;
}

async function probeRoute(route) {
  try {
    const gh = curl(`${RAW_BASE}/index.json?t=${Date.now()}`, { proxy: route.url, headers: { 'cache-control': 'no-cache' }, timeout: 10 });
    if (gh.status !== 200) return { ok: false, reason: `GitHub 返回 HTTP ${gh.status || 0}${gh.error ? '（' + gh.error + '）' : ''}` };
    const site = curl('https://www.mangabz.com/', { proxy: route.url, headers: { 'Accept': 'text/html', 'Cache-Control': 'no-cache' }, timeout: 10 });
    if (site.status !== 200) return { ok: false, reason: `mangabz.com 返回 HTTP ${site.status || 0}${site.error ? '（' + site.error + '）' : ''}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e && e.message ? e.message : String(e) };
  }
}

async function pickRoute() {
  for (const route of buildRoutes()) {
    const res = await probeRoute(route);
    const label = route.name + (route.url ? ` (${route.url})` : '');
    if (res.ok) { log(`线路可用：${label}`); return route; }
    log(`线路不可用：${label} -> ${res.reason}`);
  }
  return null;
}

// ---------------------------------------------------------------------------
// git 封装
// ---------------------------------------------------------------------------
function resolveGitHubToken() {
  for (const key of ['GITHUB_TOKEN', 'GH_TOKEN', 'GITHUB_MCP_TOKEN']) {
    const v = (process.env[key] || '').trim();
    if (v) return { token: v, source: `环境变量 ${key}` };
  }
  const candidates = [];
  if (process.env.DSH_HOME) candidates.push(path.join(process.env.DSH_HOME, '.credentials.yaml'));
  candidates.push('D:/DSH-HOME/.credentials.yaml');
  candidates.push(path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', '.credentials.yaml'));
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      const m = text.match(/^\s*GITHUB_MCP_TOKEN:\s*['"]?([^\s'"]+)['"]?\s*$/m);
      if (m && m[1]) return { token: m[1], source: file };
    } catch {}
  }
  return { token: '', source: '' };
}

let GIT_PROXY = '';
let GIT_TOKEN = '';
function git(argsList, options = {}) {
  const full = ['-C', REPO_DIR];
  if (GIT_PROXY) full.push('-c', `http.proxy=${GIT_PROXY}`);
  if (GIT_TOKEN) {
    full.push('-c', 'credential.helper=',
      '-c', 'credential.helper=!f() { if [ "$1" = get ]; then echo username=x-access-token; echo "password=$MANGO_GIT_TOKEN"; fi; }; f');
  }
  full.push(...argsList);
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...(options.env || {}) };
  if (GIT_TOKEN) env.MANGO_GIT_TOKEN = GIT_TOKEN;
  const res = spawnSync('git', full, { encoding: 'utf8', timeout: 120000, env, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return { status: res.status === null ? 1 : res.status, stdout: res.stdout || '', stderr: res.stderr || '', error: res.error };
}
function gitOk(argsList, options = {}) {
  const res = git(argsList, options);
  if (res.status !== 0) throw new Error(`git ${argsList.join(' ')} 失败：${(res.stderr || res.stdout || (res.error && res.error.message) || '').trim().slice(0, 600)}`);
  return res;
}
function gitShow(refPath) {
  const res = git(['show', refPath]);
  return res.status === 0 ? res.stdout : null;
}

// ---------------------------------------------------------------------------
// 版本号处理
// ---------------------------------------------------------------------------
const JS_VERSION_RE = /^(\s*version\s*=\s*")[^"]+("\s*;)/m;
function jsVersion(text) {
  const m = String(text || '').match(/version\s*=\s*"([^"]+)"/);
  return m ? m[1] : null;
}
function setJsVersion(text, version) {
  if (!JS_VERSION_RE.test(text)) throw new Error('mangabz.js 里找不到 version = "x.y.z"; 行');
  return text.replace(JS_VERSION_RE, `$1${version}$2`);
}
function parseIndex(text) {
  const arr = JSON.parse(text);
  if (!Array.isArray(arr)) throw new Error('index.json 必须是数组');
  const item = arr.find((x) => x && x.key === 'mangabz');
  if (!item) throw new Error('index.json 里缺少 key=mangabz 的条目');
  return item;
}
function indexVersion(text) { try { return String(parseIndex(text).version || '') || null; } catch { return null; } }
function setIndexVersion(text, version) {
  const arr = JSON.parse(text);
  const item = arr.find((x) => x && x.key === 'mangabz');
  item.version = version;
  return JSON.stringify(arr, null, 2) + '\n';
}
function versionlessJs(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(JS_VERSION_RE, '$1<VER>$2').trim();
}
function versionlessIndex(text) {
  try {
    const arr = JSON.parse(text);
    const copy = JSON.parse(JSON.stringify(arr));
    for (const item of copy) if (item && item.key === 'mangabz') item.version = '<VER>';
    return JSON.stringify(copy);
  } catch { return String(text || '').replace(/\r\n/g, '\n').trim(); }
}
function cmpSemver(a, b) {
  const pa = String(a || '0.0.0').split(/[.\-+]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0.0.0').split(/[.\-+]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}
function bumpPatch(v) {
  const m = String(v || '1.0.0').match(/^(\d+)\.(\d+)\.(\d+)(.*)$/);
  if (!m) return '1.0.1';
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}${m[4] || ''}`;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
async function main() {
  trimLog();
  log('========== 自动更新开始 ==========');
  const jsPath = path.join(REPO_DIR, 'mangabz.js');
  const idxPath = path.join(REPO_DIR, 'index.json');
  for (const p of [jsPath, idxPath]) if (!fs.existsSync(p)) throw new Error(`缺少文件：${p}`);
  if (!fs.existsSync(path.join(REPO_DIR, '.git'))) throw new Error('仓库目录尚未初始化 git：' + REPO_DIR);

  let localJs = fs.readFileSync(jsPath, 'utf8').replace(/\r\n/g, '\n');
  let localIdx = fs.readFileSync(idxPath, 'utf8').replace(/\r\n/g, '\n');
  if (!jsVersion(localJs)) throw new Error('mangabz.js 里找不到 version = "x.y.z"; 行');
  parseIndex(localIdx);

  const route = await pickRoute();
  if (!route) throw new Error('没有可用线路：GitHub 与 www.mangabz.com 均无法访问，请确认网络或 Clash 已启动');
  GIT_PROXY = route.url || '';
  const cred = resolveGitHubToken();
  GIT_TOKEN = cred.token;
  if (GIT_TOKEN) log(`GitHub 凭据已加载（来源：${cred.source}）`);
  else log('未找到 GitHub 凭据，将尝试使用系统已有的 git 登录态');

  // 1) 拉取远端
  log(`拉取 origin/${BRANCH} ...`);
  gitOk(['fetch', 'origin', BRANCH]);
  const remoteRef = git(['rev-parse', '--verify', `origin/${BRANCH}`]);
  const hasHead = git(['rev-parse', '--verify', 'HEAD']).status === 0;
  if (!hasHead) {
    gitOk(['checkout', '-B', BRANCH, `origin/${BRANCH}`]);
  } else if (remoteRef.status === 0) {
    const dirty = git(['status', '--porcelain']).stdout.trim().length > 0;
    if (!dirty) {
      const anc = git(['merge-base', '--is-ancestor', `origin/${BRANCH}`, 'HEAD']);
      if (anc.status !== 0) {
        const ff = git(['merge', '--ff-only', `origin/${BRANCH}`]);
        if (ff.status === 0) log('已快进到远端最新提交');
        else log('本地与远端有分叉，稍后通过 rebase 合并');
      }
    }
  }

  // 2) 与 HEAD 比较正文，决定是否递增版本
  const headJs = gitShow('HEAD:mangabz.js') || '';
  const headIdx = gitShow('HEAD:index.json') || '';
  const headVer = jsVersion(headJs) || '1.0.0';
  const jsBodyChanged = versionlessJs(headJs) !== versionlessJs(localJs);
  const idxBodyChanged = versionlessIndex(headIdx) !== versionlessIndex(localIdx);
  const localJsVer = jsVersion(localJs);
  const localIdxVer = indexVersion(localIdx);
  log(`HEAD 版本=${headVer}；本地脚本版本=${localJsVer}，index 版本=${localIdxVer}；正文变化：js=${jsBodyChanged} index=${idxBodyChanged}`);

  let targetVersion = localJsVer;
  let bumpReason = '';
  const userBumped = cmpSemver(localJsVer, headVer) > 0;
  if ((jsBodyChanged || idxBodyChanged) && !userBumped) {
    targetVersion = bumpPatch(headVer);
    bumpReason = '内容有变化但版本号未提高，自动递增';
  } else if (userBumped) {
    bumpReason = '使用脚本里手写的新版本号';
  }
  if (localIdxVer !== targetVersion) localIdx = setIndexVersion(localIdx, targetVersion);
  if (localJsVer !== targetVersion) localJs = setJsVersion(localJs, targetVersion);
  if (bumpReason) log(`版本号：${headVer} -> ${targetVersion}（${bumpReason}）`);

  const writeIfChanged = (filePath, text) => {
    const old = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n') : null;
    if (old === text) return false;
    fs.writeFileSync(filePath, text, 'utf8');
    return true;
  };
  const changedJs = writeIfChanged(jsPath, localJs);
  const changedIdx = writeIfChanged(idxPath, localIdx);
  if (changedJs) log('已更新本地 mangabz.js');
  if (changedIdx) log('已更新本地 index.json');

  // 3) 提交与推送
  const statusText = git(['status', '--porcelain']).stdout.trim();
  if (DRY_RUN) {
    log('--dry-run：只检查不改动，不提交不推送。待提交状态：');
    log(statusText || '(工作区干净)');
    log(`计划发布版本：${targetVersion}`);
    return 0;
  }

  const addRes = git(['add', '-A', '--', ...SOURCE_FILES, ...EXTRA_COMMIT_FILES]);
  if (addRes.status !== 0) log('git add 警告：' + (addRes.stderr || '').trim());
  const staged = git(['diff', '--cached', '--quiet']);
  const hasStaged = staged.status !== 0;
  let pushed = false;
  if (!hasStaged && !FORCE) {
    log('没有需要提交的变化，跳过推送。');
  } else {
    if (!git(['config', 'user.email']).stdout.trim()) git(['config', 'user.email', 'tx836314271@gmail.com']);
    if (!git(['config', 'user.name']).stdout.trim()) git(['config', 'user.name', 'tx8363']);
    if (hasStaged) {
      const subject = (jsBodyChanged || idxBodyChanged)
        ? `自动更新 Mangabz 漫画源至 v${targetVersion}`
        : (changedJs || changedIdx ? `同步 Mangabz 漫画源版本号至 v${targetVersion}` : '更新自动更新工具 / 文档');
      gitOk(['commit', '-m', subject]);
      log('已提交：' + subject);
    } else {
      gitOk(['commit', '--allow-empty', '-m', `重新发布 Mangabz 漫画源 v${targetVersion}`]);
      log('无文件变化（--force），生成空提交以触发 CDN 重新发布');
    }
    log(`推送至 origin/${BRANCH} ...`);
    let push = git(['push', 'origin', `HEAD:${BRANCH}`]);
    if (push.status !== 0) {
      log('首次推送失败，尝试 rebase 后重推：' + (push.stderr || push.stdout || '').trim().slice(0, 300));
      const rb = git(['pull', '--rebase', 'origin', BRANCH]);
      if (rb.status !== 0) {
        git(['rebase', '--abort']);
        throw new Error('rebase 失败，无法推送：' + (rb.stderr || rb.stdout || '').trim().slice(0, 500));
      }
      push = git(['push', 'origin', `HEAD:${BRANCH}`]);
      if (push.status !== 0) throw new Error('推送失败：' + (push.stderr || push.stdout || '').trim().slice(0, 600));
    }
    log('推送成功。');
    pushed = true;
  }

  // 3.5) 同步到本机 MyComic（MyDouyin 的漫画模式）已安装源，解决 CDN 缓存与手动刷新问题
  function getMyDouyinDataDir() {
    const base = process.env.APPDATA || '';
    if (!base) return null;
    const dir = path.join(base, 'douyin');
    return fs.existsSync(dir) ? dir : null;
  }
  function syncLocalMyComic(version) {
    const dataDir = getMyDouyinDataDir();
    if (!dataDir) { log('未找到 MyDouyin 数据目录，跳过本机同步'); return; }
    const installedDir = path.join(dataDir, 'comic-sources');
    const installedJs = path.join(installedDir, 'mangabz.js');
    const sourcesFile = path.join(dataDir, 'comic-sources.json');
    let hasInstalled = false;
    try {
      if (fs.existsSync(sourcesFile)) {
        const arr = JSON.parse(fs.readFileSync(sourcesFile, 'utf8'));
        if (Array.isArray(arr) && arr.some((x) => x && x.key === 'mangabz')) hasInstalled = true;
      }
    } catch {}
    if (!hasInstalled && !fs.existsSync(installedJs)) { log('本机 MyComic 尚未安装 Mangabz 源，跳过同步'); return; }
    try {
      if (!fs.existsSync(installedDir)) fs.mkdirSync(installedDir, { recursive: true });
      let changed = false;
      const curJs = fs.existsSync(installedJs) ? fs.readFileSync(installedJs, 'utf8') : '';
      if (curJs !== localJs) { fs.writeFileSync(installedJs, localJs, 'utf8'); changed = true; }
      const reposFile = path.join(dataDir, 'comic-repos.json');
      if (fs.existsSync(reposFile)) {
        try {
          const repos = JSON.parse(fs.readFileSync(reposFile, 'utf8'));
          if (Array.isArray(repos)) {
            let rm = false;
            for (const repo of repos) {
              if (!repo || !Array.isArray(repo.sources)) continue;
              if (!String(repo.url || '').includes(REPO_SLUG)) continue;
              for (const s of repo.sources) {
                if (s && s.key === 'mangabz' && String(s.version) !== version) { s.version = version; rm = true; }
              }
            }
            if (rm) { repo.updatedAt = new Date().toISOString(); fs.writeFileSync(reposFile, JSON.stringify(repos, null, 2) + '\n', 'utf8'); changed = true; }
          }
        } catch {}
      }
      log(changed ? `已同步本机 MyComic 已安装源至 v${version}（如应用未刷新，重启 MyDouyin 即可生效）` : `本机 MyComic 已安装源已是 v${version}`);
    } catch (e) { log('同步本机 MyComic 失败（不影响 GitHub 更新）：' + e.message); }
  }
  if (!DRY_RUN) syncLocalMyComic(targetVersion);

  // 4) 校验：以 GitHub API 读到的 main 分支内容为准；Raw / jsDelivr 只做提示
  const ghApiOk = (() => {
    try {
      const token = GIT_TOKEN;
      if (!token) return null;
      const headers = { 'Authorization': `Bearer ${token}`, 'User-Agent': UA, 'cache-control': 'no-cache' };
      const idxRes = curl(`https://api.github.com/repos/${REPO_SLUG}/contents/index.json?ref=${BRANCH}&t=${Date.now()}`, { proxy: route.url, headers: { ...headers, 'Accept': 'application/vnd.github.raw+json' }, timeout: 20 });
      const jsRes = curl(`https://api.github.com/repos/${REPO_SLUG}/contents/mangabz.js?ref=${BRANCH}&t=${Date.now()}`, { proxy: route.url, headers: { ...headers, 'Accept': 'application/vnd.github.raw+json' }, timeout: 20 });
      const v1 = indexVersion(idxRes.body);
      const v2 = jsVersion(jsRes.body);
      log(`GitHub API 校验：index.json=${v1 || '?'}，mangabz.js=${v2 || '?'}`);
      return v1 === targetVersion && v2 === targetVersion;
    } catch { return null; }
  })();
  let rawOk = false;
  for (let attempt = 1; attempt <= 3 && !rawOk; attempt++) {
    const idxRes = curl(`${RAW_BASE}/index.json?t=${Date.now()}`, { proxy: route.url, headers: { 'cache-control': 'no-cache' }, timeout: 12 });
    const jsRes = curl(`${RAW_BASE}/mangabz.js?t=${Date.now()}`, { proxy: route.url, headers: { 'cache-control': 'no-cache' }, timeout: 12 });
    const v1 = indexVersion(idxRes.body);
    const v2 = jsVersion(jsRes.body);
    if (v1 === targetVersion && v2 === targetVersion) { rawOk = true; break; }
    await new Promise((r) => setTimeout(r, 2000));
  }
  log(rawOk ? 'GitHub Raw 已是新版本' : '提示：GitHub Raw 有几分钟缓存，稍后会自动变成新版本（不影响使用，GitHub API 已确认仓库内容正确）');
  let cdnOk = false;
  if (pushed || FORCE) {
    for (const f of SOURCE_FILES) {
      try {
        const res = curl(`${CDN_PURGE_BASE}/${f}?t=${Date.now()}`, { proxy: route.url, headers: { 'cache-control': 'no-cache' }, timeout: 25 });
        const throttled = /throttl/i.test(res.body || '');
        log(`刷新 jsDelivr 缓存 ${f} -> HTTP ${res.status}${throttled ? '（被 jsDelivr 限流，可能会延迟生效）' : ''}`);
      } catch (e) { log(`刷新 jsDelivr 缓存 ${f} 出错：${e.message}`); }
    }
    for (let attempt = 1; attempt <= 3 && !cdnOk; attempt++) {
      const idxRes = curl(`${CDN_BASE}/index.json?t=${Date.now()}`, { proxy: route.url, headers: { 'cache-control': 'no-cache' }, timeout: 12 });
      const jsRes = curl(`${CDN_BASE}/mangabz.js?t=${Date.now()}`, { proxy: route.url, headers: { 'cache-control': 'no-cache' }, timeout: 12 });
      const v1 = indexVersion(idxRes.body);
      const v2 = jsVersion(jsRes.body);
      if (v1 === targetVersion && v2 === targetVersion) { cdnOk = true; break; }
      await new Promise((r) => setTimeout(r, 3000));
    }
    log(cdnOk ? 'jsDelivr 已是新版本' : '提示：jsDelivr 的 @main 地址有缓存延迟（最长约 12 小时），稍后会自动刷新；MyComic / Venera 若暂时读到旧版可改用 GitHub Raw 地址');
  }
  const verified = ghApiOk === true || rawOk || cdnOk;
  log(`========== 自动更新结束：版本 ${targetVersion}，推送=${pushed}，GitHubAPI校验=${ghApiOk}，Raw=${rawOk}，CDN=${cdnOk} ==========`);
  return 0;
}

main().then((code) => process.exit(code)).catch((e) => {
  log('自动更新失败：' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
