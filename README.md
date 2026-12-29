# 素课表 · 轻量课程表 PWA

> 秒开、离线可用、零框架、零构建。课程、单双周、三类便签、可选的多端同步，全部装进一个 30 KB 的首屏。

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![No dependencies](https://img.shields.io/badge/dependencies-0-green.svg)](package.json)
[![Offline first](https://img.shields.io/badge/offline-first-orange.svg)](#特性)

> **在线演示 / Live demo: https://voke9417.github.io/sukebiao-timetable/**

**中文** · [English](#english)

<table>
  <tr>
    <td><img src="docs/screenshots/day.png" alt="今日页" width="240"></td>
    <td><img src="docs/screenshots/week.png" alt="周表" width="240"></td>
    <td><img src="docs/screenshots/notes.png" alt="便签页" width="240"></td>
  </tr>
  <tr>
    <td align="center">今日 · 截止提醒</td>
    <td align="center">周表 · 周末便利贴</td>
    <td align="center">三类便签</td>
  </tr>
</table>

## 为什么做这个

大部分课表 App 要么打开要等几秒，要么一断网就白屏，要么把编辑、设置、云同步全塞进首屏。素课表反过来：**平时只是查阅，所以首屏只加载三个文件**（`index.html` + `styles.css` + `core.js`，gzip 约 31 KB），编辑、导入、导出、设置、便签、同步全部按需加载。数据默认只存在本机，没有账号，也没有追踪。

## 特性

- **秒开 + 全离线**：Service Worker 预缓存全部资源，第二次打开零网络，断网照常用。
- **截图导入**：把课表截图导进来，照着底图对齐填课，不用手敲。
- **单双周与指定周次**：`6-10、12-17 周 · 单周`这类组合规则可以叠加，不支持的课自动弱显示而不是消失。
- **多学期管理**：按学期分别保存课程与便签，一键切换，可新建、改名、复制课程或删除；老数据会自动归入第一个学期。
- **12 节时段可改**，还能导出带低饱和配色的 PNG 课表。
- **三类便签**：有安排（某天某时段）、有截止（到期提醒）、随手记（不带时间，只留在便签页，不污染课表和今日页）。
- **长按 1.5 秒标记完成**，不用点进详情。
- **左右滑分区**：在安排列表上滑只切一天，在日期条上滑才切一周。
- **多端同步（可选）**：自己设一个同步码，两端填同一个即可；数据用同步码派生密钥做 AES-GCM 加密后上传，服务端只存密文，没有账号。
- **6 套低饱和配色**，适应宽度 / 宽松两档列宽，冻结窗格。

## 快速开始

只需要静态文件即可运行全部查阅功能：

```bash
python3 -m http.server 8080
# 打开 http://localhost:8080
```

需要多端同步时，用内置的零依赖 Node 服务（Node ≥ 18）：

```bash
npm start
# 打开 http://localhost:3000
```

首次打开后按提示把课程填进去，或者从「编辑 → 截图导入」把现有课表截图搬进来。添加到主屏幕后就是全屏 PWA。

## 多端同步怎么工作

同步是**可选**的，不启用时和纯静态版完全一样。启用后在「编辑 → 学期 · 时段 · 配色 · 备份 → 多端同步」里填一个自己记得住的同步码：

1. 同步码经 PBKDF2 派生出 AES-GCM 密钥，整包数据在浏览器里加密后才上传，服务端看不到明文。
2. 按 `id + updatedAt` 合并，删除写墓碑，所以两端轮流改也不会互相覆盖，删掉的条目不会被另一端「复活」。
3. 本地改动约 1.2 秒后自动推送；打开页面、切回前台、或每隔约 30 秒自动拉取；断网时排队，联网后补推。
4. 课程、便签和结构性设置（学期起始、周数、节次）会同步；主题、列宽、底图等显示偏好各设备自己保留。

> 同步码丢了那份数据就取不回，知道码的人也能覆盖写入，所以请自己记好、别在公用设备启用。`server.js` 把数据存在内存并尽力落盘到 `.syncdata/`，托管环境重启后任一端上线都会把全量副本推回去。

## 技术设计

- **首屏零框架**：`index.html` / `styles.css` / `core.js` 三个文件直接跑，没有构建步骤、没有运行时依赖。
- **按需模块**：`editor.js` / `importer.js` / `settings.js` / `exporter.js` / `notes.js` / `sync.js` 由 `ensureLoaded()` 动态加载，不进首屏解析。
- **离线策略**：Service Worker 安装时用带版本号的 URL 强制走网络（避免旧缓存命中），写回原始 URL；核心三件套不齐就不接管，保证缓存永远是完整的。
- **本地优先**：所有读写先落 `localStorage`，网络只是可选的同步通道；同步失败只提示，不影响本地使用。

## 部署

- **GitHub Pages**：Fork 后开启 Settings → Pages → Source: GitHub Actions，推送到 `main` 即可自动部署（见 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)）。本项目演示站：https://voke9417.github.io/sukebiao-timetable/ 。演示站只能托管静态文件，多端同步接口不可用。
- **自托管**：任意静态服务器都能跑前端；需要同步时用 `npm start`，并确保服务监听 `PORT` 且绑定 `0.0.0.0`。

## License

[MIT](LICENSE) · 欢迎 star、issue 和 PR。

---

<a id="english"></a>

# Sukebiao · Lightweight Timetable PWA

> Fast first paint, fully offline, zero framework, zero build. Courses, week parity, three kinds of sticky notes and optional cross-device sync in a ~30 KB first screen.

**中文** | **English**

## Why

Most timetable apps either take seconds to open, go blank offline, or ship the editor and cloud sync in the first screen. This one does the opposite: **the first screen loads only three files** (`index.html`, `styles.css`, `core.js`, ~31 KB gzipped). Editing, importing, exporting, settings, notes and sync are loaded on demand. Data stays on your device by default — no account, no tracking.

## Features

- **Fast and offline-first**: a service worker pre-caches everything; the second open needs no network.
- **Import from screenshots**: align the timetable image as a background and fill courses without typing everything.
- **Week parity and ranges**: combine rules like `weeks 6-10, 12-17 · odd weeks`; inapplicable courses are dimmed instead of hidden.
- **Multiple terms**: courses and notes are stored per term; switch, create, rename, copy courses or delete with one tap. Existing data is migrated into the first term automatically.
- **Editable 12-period schedule** and a low-saturation PNG export.
- **Three kinds of notes**: scheduled events, deadlines with reminders, and free-form notes that only live on the notes page.
- **Long-press 1.5s to complete** an item, without opening a dialog.
- **Split swipe gestures**: swipe the schedule to change day, swipe the date strip to change week.
- **Optional cross-device sync**: pick your own sync code; payloads are encrypted with AES-GCM using a key derived from that code, so the server only sees ciphertext. No account.
- **Six low-saturation themes**, two column widths, frozen headers.

## Quick start

The whole reading experience is static:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

For cross-device sync, run the zero-dependency Node service (Node ≥ 18):

```bash
npm start
# open http://localhost:3000
```

## How sync works

Sync is optional — with it disabled the app behaves exactly like a static site. Set a sync code under **Edit → Settings → Multi-device sync**:

1. The code derives an AES-GCM key via PBKDF2; the whole payload is encrypted in the browser before upload.
2. Records merge by `id + updatedAt`; deletions write tombstones, so alternating edits from two devices don't overwrite each other and deleted items don't come back.
3. Local changes are pushed after ~1.2s; opening the page, returning to the foreground or a ~30s poll pulls changes. Offline changes queue up and flush when back online.
4. Courses, notes and structural settings (semester start, week count, periods) sync; themes, column width and the background image stay local to each device.

> Keep your sync code safe: losing it means losing access to that space, and anyone who knows it can overwrite your data. Don't enable sync on a shared computer. `server.js` keeps data in memory and best-effort on disk under `.syncdata/`; after a host restart, any client coming online restores its full local copy.

## Design notes

- **No framework in the first screen**: plain HTML/CSS/JS, no build step, no runtime dependencies.
- **Lazy modules**: `editor.js`, `importer.js`, `settings.js`, `exporter.js`, `notes.js` and `sync.js` are loaded by `ensureLoaded()`.
- **Offline strategy**: the service worker fetches version-busted URLs on install so stale cache entries can't poison a new version; it only takes control when the three core files are present.
- **Local first**: every write goes to `localStorage` first; the network is only an optional sync channel, and sync failures never block local use.

## Deploy

- **GitHub Pages**: fork, then Settings → Pages → Source: GitHub Actions; pushing to `main` deploys automatically. Live demo: https://voke9417.github.io/sukebiao-timetable/ . Pages serves static files only, so the sync API is unavailable there.
- **Self-host**: any static server runs the frontend; use `npm start` for sync and make sure the service listens on `PORT` and binds `0.0.0.0`.

## License

[MIT](LICENSE). Stars, issues and PRs are welcome.
