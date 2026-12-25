# 影约 · 电影预约平台

数据库课程项目：一个带完整购票链路的电影预约平台。电影、影城、影厅、场次、座位、预约、拼片房间、评分和消费数据全部落在 MySQL 里，前端通过 REST API 走完「浏览 → 选场次 → 选座 → 支付 → 邀请好友拼片」的整个流程。

## 功能一览

| 模块     | 功能                                                                                 | 页面                           |
| ------ | ---------------------------------------------------------------------------------- | ---------------------------- |
| 电影信息管理 | 搜索 / 类型筛选 / 4 种排序 / 分页；管理员新增、修改、删除影片（海报从磁盘上传），并在可视化时间轴上排片：跨零点营业窗口、散场后 20 分钟清场、冲突校验 | `/`、`/movie/:id`、`/admin`    |
| 用户预约影片 | 选影城 → 选影厅与时间 → 座位图选座 → 假支付；改座位 / 退票 / 取消预约                                         | `/movie/:id`、`/my`、`/my/:id` |
| 拼片     | 发起房间 → 二维码 / 链接邀请 → 购票并加入，或用已买的票加入 → 房间内修改人数                                       | `/party/:token`              |
| 影片评分   | 1~10 分 + 短评，一人一片一条，重复提交即修改                                                         | `/movie/:id`                 |

## 技术栈

| 层   | 技术                                                                                    |
| --- | ------------------------------------------------------------------------------------- |
| 数据库 | MySQL 8.0：9 张表 + 1 个统计视图，外键、联合唯一、行级选座                                                 |
| 后端  | Python 3.14 · Flask 3.1 · PyMySQL 1.2 · flask-cors · python-dotenv · qrcode，依赖由 uv 管理 |
| 前端  | React 19.3 · TypeScript 5.9 · Vite 7.3 · Tailwind CSS 4.3 · react-router-dom 7.18     |

## 项目结构

```
movie_app/
├── backend/                 Flask 后端（uv 项目）
│   ├── app.py               29 个 REST 接口 + 登录认证 + 事务 + 排片冲突校验
│   ├── db.py                建库建表 DDL、旧库迁移、连接配置、密码摘要
│   ├── seed.py              模拟数据生成器（影城/影厅/座位图/排片/预约/评分）
│   ├── fig/                 40 张电影海报，seed 时读入 movie.poster
│   ├── src/backend/__init__.py   包入口文件（pyproject 声明了 backend 命令，uv sync 要求它存在）
│   ├── pyproject.toml
│   └── .env                 数据库账号（自己新建，不进仓库）
├── frontend/                React 前端
│   └── src/
│       ├── api.ts           唯一的网络请求出口
│       ├── auth.tsx         全局登录状态
│       ├── types.ts         与后端 JSON 对应的类型
│       ├── components/      Navbar / MovieCard / SeatPicker / CheckoutModal / ScreeningDialog
│       └── pages/           7 个页面组件
├── start-dev.ps1            Windows 一键启动：seed + 后端 + 前端
├── README.md
└── 项目讲解文档.md
```

## 快速启动

前提：已安装 [uv](https://docs.astral.sh/uv/)、Node.js 20.19+（或 22.12+）、MySQL 8.0。

**1）配置数据库账号。** 在 `backend/` 下新建 `.env`，写入两行：

```ini
DB_USER=root
DB_PWD=你的MySQL密码
```

`.env` 已被 `.gitignore` 忽略，不会被提交。

**2）启动后端**（`cd backend`）：

```bash
uv sync                      # 装依赖（没有 Python 3.14 时 uv 会自动下载）
uv run python seed.py        # 建库建表 + 灌入模拟数据（约 1 分钟）
uv run python app.py         # http://127.0.0.1:5000
```

`seed.py` 会先调 `init_db()` 建库建表，所以全新环境不需要单独跑 `db.py`。已有的旧库也能直接跑：`init_db()` 里带了两条增量迁移（删除 `movie.release_date`、给 `screening` 补 `end_time` 并回填）。

**3）启动前端**（新开终端，`cd frontend`）：

```bash
npm install
npm run dev                  # http://localhost:5173
```

Windows 上也可以直接运行根目录的 `start-dev.ps1`，一条命令完成上面三步。

启动顺序是 MySQL → 后端 → 前端。页面没数据时，先访问 `http://127.0.0.1:5000/api/movies` 确认后端活着。

## 常用命令

| 命令                               | 作用                                                        |
| -------------------------------- | --------------------------------------------------------- |
| `uv run python seed.py`          | 清空旧数据，重新生成全部模拟数据（默认随机种子 42）                               |
| `uv run python seed.py --seed 7` | 换一个随机种子，生成另一批数据                                           |
| `uv run python seed.py --keep`   | 保留旧数据，只做增量补充                                              |
| `uv run python db.py --reset`    | 删库重建表结构，不灌数据。想推倒重来时用；平时不需要                                |
| `npm run dev` / `npm run build`  | 前端开发服务器 / 生产打包（在 `frontend/` 下执行，build 会先做 `tsc -b` 类型检查） |

## 演示账号

| 账号    | 密码       | 角色  | 能看到什么                    |
| ----- | -------- | --- | ------------------------ |
| demo  | 123456   | 用户  | 全部购票、拼片、评分功能             |
| admin | admin123 | 管理员 | 上述全部 + 影片管理（含排片）+ 用户活跃榜  |
| 新注册   | 自定义      | 用户  | 没有任何预约和评分，可以从零体验购票、拼片和评分 |

## 数据库与接口

- **9 张表**：`user`、`movie`、`cinema`、`room`、`screening`、`seat`、`party`、`reservation`、`rating`
- **1 个视图**：`v_movie_stats`，聚合每部电影的有效预约量、平均分、评分人数、票房
- **29 个接口**（前缀 `/api`）：认证 3 · 电影 8 · 排片辅助 2 · 预约 4 · 评分 1 · 统计 1 · 影城与场次座位 4 · 拼片 5 · 二维码 1

一次 seed 的数据规模：40 部电影、32 个用户、4 家影城、12 个影厅、1824 个场次、约 13.8 万个座位、600 多条预约、430 多条评分、10 个拼片房间。
