# LLM Admin — 省钱可靠模型搭档

统一调用 100+ 大模型，桌面端本地管理，省钱又省心。

## 预览

<div align="center">
  <img src="docs/screenshots/screen.png" alt="LLM Admin 路由界面预览" width="800">
</div>

## 特性

- 🖥️ **桌面端应用** — 基于 Neutralino.js 的跨平台桌面客户端（默认窗口 1280×840），开箱即用
- 🔌 **统一接口** — HTTP 统一调用 100+ 大模型，专注**文本生成**
- 🔄 **协议转换** — 同时兼容 OpenAI `/v1/chat/completions` 和 Anthropic `/v1/messages` 协议，自动互转
- 🗂️ **多方案路由** — 顶部「方案一 / 方案二 / 方案三」可维护三套路由方案，共享供应商配置，选中即生效
- 🧭 **自定义路由** — 声明式模型路由、**故障转移**和**负载均衡**策略
- 🤖 **智能路由** — 按任务智能分配模型，支持与自定义路由按方案独立保存和切换
- 🔐 **admin_token 设置** — 设置页可修改管理后台 token，保存后立即生效并优先于环境变量
- 📊 **用量统计** — 内置管理界面，实时查看模型用量和消费统计
- 🔌 **插件系统** — 支持客户端缓存、Guardrails 等扩展能力
- 🔒 **本地部署** — 所有数据保留在本地，无需外部 SaaS

## 快速开始

### 下载桌面端

从 [Releases](https://github.com/leaf-llm/llmadmin-ui/releases) 下载对应平台的桌面端应用，开箱即用。

### 或从源码运行

```bash
# 1. 克隆仓库
git clone https://github.com/leaf-llm/llmadmin-ui
cd llmadmin-ui

# 2. 安装依赖（UI + gateway submodule）
git submodule update --init --recursive
npm install
npm --prefix src-gateway install

# 3. 启动 Web 开发模式（UI + gateway 一条命令）
npm run dev:web
# 或分开：
# npm run dev:ui      # Web UI（5173）
# npm run dev:gateway # 网关（8700）

# 或构建桌面端
npm run build:desktop
```

> 本桌面端是 llmadmin-core 的前端界面，用于可视化修改 `conf.json` 配置、管理提供商和路由策略等。

## 部署到 Web / Render

同一个仓库现在也可以作为 Web 服务运行，无需桌面端。默认模板使用 **Render + 文件存储**，不需要数据库，也不需要持久磁盘：

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/leaf-llm/llmadmin-ui)

部署后：

1. 在 Render Dashboard → 服务 → Environment 复制 `ADMIN_TOKEN` 和 `GATEWAY_API_KEY`；
2. 打开 `https://<service>.onrender.com/public/admin/`，用 `ADMIN_TOKEN` 登录（登录后可在「设置」页修改 admin_token）；
3. 添加 provider、模型路由，并通过顶部方案一/二/三切换不同路由方案；
4. 客户端用 `Authorization: Bearer <GATEWAY_API_KEY>` 调用 `/v1/chat/completions` 或 `/v1/messages`。

> ⚠️ 默认文件模式写入容器 `/tmp`，**服务重启、重新部署或免费实例休眠后可能丢失配置**。需要持久化时再切换到 PostgreSQL/Neon（见部署文档）。

详细说明：

- [Render 部署](docs/deploy/render.md)
- [Docker / 其他 PaaS](docs/deploy/docker.md)
- [Web 安全清单](docs/web/security.md)
- [Web 架构与限制](docs/web/architecture.md)

本地 Docker：

```bash
cp .env.example .env
docker compose up --build
# http://localhost:8700/public/admin/
```

### 演示沙盒模式（DEMO_MODE）

想把服务变成公开 Demo（每个访客独立配置 + 独立 API Key）时，加这几组环境变量即可：

```bash
DEMO_MODE=true
DEMO_SECRET=<32+ 字节随机串>
WEB_UI=true
NODE_ENV=production
USAGE_STORE=memory
DEMO_TTL_MINUTES=0           # 可选，默认不过期；填分钟数可开启空闲回收
DEMO_MAX_REQUESTS=300        # 可选，单会话请求上限
DEMO_MAX_SESSIONS_PER_IP=3   # 可选，单 IP 会话上限
```

- 访客打开 `https://<service>.onrender.com/demo` 即进入沙盒；`/demo?key=1` 会直接打开 Key 面板
- 本地开发：`DEMO_MODE=true DEMO_SECRET=dev npm run dev:web`，然后打开 <http://localhost:5173/demo>（不是 `/public/admin/...`，那是 SPA 路由，不会建会话）
- 种子路由指向网关内置 mock 上游，不调用真实供应商，也不消耗额度
- 演示模式的会话保存在进程内存，**只能单实例**；会话默认不过期，超出 `DEMO_MAX_SESSIONS` 时按最久未使用回收；免费实例 15 分钟空闲会休眠并清空所有会话，建议用 Starter
- 网关地址优先取 `DEMO_PUBLIC_BASE_URL`，其次 Render 自动注入的 `RENDER_EXTERNAL_URL`，最后取请求 Origin

### Free 实例保活

Render 免费 Web Service **15 分钟没有请求就会休眠**，进程内存里的演示会话随之丢失（冷启动约 1 分钟）。免费额度 750 实例小时/月，约等于一个服务 31 天连着跑，基本只够一个常驻实例。

三种保活方式，从轻到重：

1. **仓库自带的 GitHub Actions**：[`.github/workflows/demo-keepalive.yml`](.github/workflows/demo-keepalive.yml) 每 10 分钟 ping 一次 `/admin/health`；在仓库 Settings → Secrets and variables → Actions → Variables 里设置 `DEMO_URL`（例如 `https://llmadmin-ui.onrender.com`）。注意 GitHub 的 cron 可能延迟几分钟，且仓库 60 天无提交时定时任务会被停用
2. **外部监控**：UptimeRobot（5 分钟）、cron-job.org（1 分钟）之类，比 Actions 更稳，也不依赖仓库活跃度
3. **Cloudflare Worker Cron**：已经用 Cloudflare 管域名的话，每分钟触发一次 `fetch`，最可靠

如果 demo 是给外部用户长期访问的，直接上 Starter（$7/月）比任何保活都省心：不休眠、没有冷启动。

> 保活只能避免“休眠丢会话”，**重新部署/重启进程依然会清空所有沙盒**——这是单实例内存方案的天花板。

## 架构

```
┌──────────────────────────────────────┐
│         桌面端 (Neutralino)           │
│  ┌────────────────────────────────┐  │
│  │     Admin UI (React + Vite)    │  │
│  │  ┌──────┐ ┌──────┐ ┌──────┐  │  │
│  │  │提供商│ │用量  │ │设置  │  │  │
│  │  └──────┘ └──────┘ └──────┘  │  │
│  └──────────────┬─────────────────┘  │
└─────────────────┼────────────────────┘
                  │
┌─────────────────▼────────────────────┐
│     llmadmin-core (Hono + Bun/Node)   │
│  ┌───────────────────────────────┐   │
│  │  路由引擎   │   协议转换       │   │
│  │  故障转移   │   负载均衡       │   │
│  │  插件系统   │   用量统计       │   │
│  └───────────────────────────────┘   │
└─┬──────────┬──────────┬──────────┬───┘
  │          │          │          │
  ▼          ▼          ▼          ▼
OpenAI   Anthropic   DeepSeek   100+ 模型
```

## 开发

```bash
npm run dev                 # 等同 dev:web
npm run dev:web             # Web 开发：UI（5173）+ 网关（8700）
npm run dev:ui              # 仅 Web UI
npm run dev:gateway         # 仅网关
npm run dev:desktop         # 桌面端开发模式

npm run build               # Web 完整构建（UI + gateway）
npm run build:web           # 仅 Web UI
npm run build:gateway       # 仅 gateway
npm run build:desktop       # 桌面端（含 Bun 二进制与 Neutralino 打包）

npm run setup:desktop       # 首次桌面端开发前更新 Neutralino 运行时
```

## 许可证

[Apache-2.0](LICENSE)
