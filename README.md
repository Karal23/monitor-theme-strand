# Strand

[monitor](https://github.com/monitor-probe/monitor) 的公开状态页主题。雾、苔原和雨里的一页：细而宽的大写字，一种深蓝代表连通，琥珀代表需要留意，锈红代表掉线。

![preview](preview.png)

视觉上借鉴了 [Meridian](https://github.com/Dokoyamo-Lisa/Meridian) 的 Stranding 外观。代码是重新写的，没有用它的代码和图片；背景是程序实时画出来的，不是图片。

## 页面

- **首屏**：站点名、一句总体状态、在线数 / 上下行 / 本月流量。状态句里的每一段都能点，点了会跳到清单，并只显示对应的那些节点。
- **01 Network**：点阵世界地图，每个国家一个点，连通的地区之间用光线连起来，掉线的地区是一滩焦油。挨得近的国家合成一个点，点开再分。
- **02 Manifest**：一行一个节点——上下行、CPU / 内存 / 硬盘、本月流量、到期和价格，屏幕变窄时次要的列收进名字下面那行小字。默认按布局显示约一屏的行数，下面「View more」继续展开。可以按分组、状态（Attention / Offline / Awaiting）筛选，也可以搜索（按 `/` 聚焦搜索框）。需要留意的节点直接写出原因，比如 `TRAFFIC 93%`、`EXPIRES TODAY`。
- **03 Record**：每个节点在 24 小时 / 7 天 / 30 天里的在线刻痕、在线率，以及各延迟监控的平均延迟和丢包（超过 4 个监控时合并成一列）；下面是一份事件记录，宽屏时在右侧。刚部署、记录还不满一天时，只给出实际记录的时长。
- **节点详情**：点卡片、地图点或记录行，从右侧滑出（手机上从底部升起），地址是 `/node/{id}`。←/→ 切换节点，Esc 关闭。

右下角「Live」和天气之间是语言切换，在 English 和简体中文之间切换。没切换过的访客按浏览器的首选语言显示（中文浏览器看到中文），切换过的记在访客自己的浏览器里。中文界面下汉字比同字号的英文标签略放大一些，数字和单位不变。

天气默认是 Rain（总是下雨）。访客可以在右下角切换 Auto / Rain / Clear；Auto 会跟着节点状态走：全部在线时是晴天的山谷，有节点掉线就下雨，掉线的越多雨越大。

## 安装

在 hub 面板的「主题」页，把本仓库地址粘进去，点「从 GitHub 安装」（hub 1.3.2 起支持）。也可以下载 release 里的 `theme.tar.gz`，解开放进 hub 的 `--themes` 目录下的 `strand/`。

## 设置

在面板「主题」页这张卡片上的设置按钮里改，对所有访客生效：

| 设置 | 默认 | 说明 |
|---|---|---|
| 公告 | 空 | 显示在首屏状态句下面，纯文本 |
| 天气 | 总是下雨（Rain） | 也可以跟着节点走或固定为总是晴天。访客自己在页面上切换过的，以访客的选择为准 |
| 背景动画 | 开 | 雨和雾的流动、地图连线上的光点。挂在大屏上常开、设备较弱时可以关掉 |
| 显示地图 | 开 | |
| 显示记录 | 开 | 关掉后不会为它请求历史数据 |
| 显示价格 | 开 | 只是不显示，接口里照样有这些数据 |

## 路由与反代

用 `/node/{id}` 作为节点详情页。hub 前面如果有按路径放行的反代或 WAF，要放行这个前缀，否则会出现「点进去正常，一刷新就被拦」。`/favicon.svg` 和 `/apple-touch-icon.png` 同样要放行。

## 请求

- `/api/me`、`/api/nodes`、`/api/themes/strand/config`：打开页面时同时发出。
- `/api/ws?gzip`：实时推送，每 2 秒一帧。连不上或断流时退回每 5 秒轮询一次，15 秒后再试；页面切到后台时断开，回到前台立即拉一次。
- `/api/nodes/{id}/metrics`：
  - 打开节点详情时请求一次，之后每分钟刷新。
  - 记录章节第一次滚进视野时，按节点各请求一次（同时最多 4 个），之后每 10 分钟刷新。关掉「显示记录」就不会发这些请求。

## 开发

```bash
npm ci
npm run dev            # 不需要 hub：用 dev/hub.js 在浏览器里冒充 hub，30 个生成的节点
MONITOR_HUB=https://hub.example.com npm run dev   # 用真实 hub 的公开数据
```

提交前运行 `npm run build && npm run lint && npm test`。测试不依赖任何框架，由 Node 直接运行。

`dev/hub.js` 来自 [monitor-probe/themes](https://github.com/monitor-probe/themes)（MIT），只在开发服务器里注入，不会进入构建产物。为了让记录章节有缺口可看，这份副本里让部分节点偶尔断报，改动处已标注。

地图数据 `src/data/world.json` 由 `scripts/geo.mjs` 生成，做法写在该文件开头。

## 发布

1. 把 `theme.json` 的 `url` 填成本仓库地址、`author` 填上作者。
2. 让 `theme.json`、`package.json`、`package-lock.json` 三处版本号一致。
3. 推送 `v<版本号>` tag。`.github/workflows/release.yml` 会构建、打包 `dist`、`theme.json`、`preview.png`、`LICENSE` 和字体许可 `src/assets/OFL.txt`，然后发布 release。

收录到[主题站](https://monitor-themes.pages.dev)：在 [monitor-probe/themes](https://github.com/monitor-probe/themes) 的 `themes.txt` 末尾加一行本仓库地址，提一个 PR。

## 许可

代码采用 MIT 许可。随主题分发的字体 Jost 采用 SIL OFL 1.1（`src/assets/OFL.txt`）；地图轮廓来自 Natural Earth（公有领域）。详见 [LICENSE](LICENSE)。
