# -*- coding: utf-8 -*-
"""
db.py —— 数据库基础模块（连接管理 + 建库建表）
================================================
本模块是整个后端的"地基"，负责两件事：
  1. 提供一个函数 get_conn()：每次调用都返回一条全新的 MySQL 连接，
     所有 SQL 操作都通过它拿到连接后执行。
  2. 提供 init_db()：自动创建数据库 movie_db、4 张业务表和 1 张统计视图，
     这样无论谁拿到项目，只要 MySQL 能连上，跑一下脚本表结构就齐了。

表结构设计（4 张表 + 1 视图）：
  user        用户表      —— 登录账号、密码摘要、昵称、角色
  movie       电影表      —— 片名、类型、时长、票价、导演、简介等
  reservation 预约表      —— 谁预约了哪部电影的哪个场次、几张票、总价、状态
  rating      评分表      —— 用户对电影的打分(1~10)和评论，一人一片一条
  v_movie_stats 统计视图  —— 把每部电影的有效预约数/平均分/票房预先聚合好，
                            统计接口直接查视图，SQL 更简洁（也是视图知识点演示）
"""

# ============================================================
# 【区域一】导入依赖
# ============================================================
import hashlib          # 内置库：用于密码摘要（SHA256），不存明文密码
import pymysql          # PyMySQL：纯 Python 实现的 MySQL 驱动，pip install pymysql

# ============================================================
# 【区域二】数据库连接配置
# ============================================================
# 课程项目写死配置最直观；如果是生产环境，应改为从环境变量或配置文件读取

import os
from dotenv import load_dotenv
load_dotenv()

DB_CONFIG = {
    "host": "127.0.0.1",                # MySQL 地址（本机）
    "port": 3306,                       # MySQL 默认端口
    "user": os.getenv("DB_USER"),       # 用户名（按需改成自己的账号）
    "password": os.getenv("DB_PWD"),    # 密码（按需修改）
    "charset": "utf8mb4",               # 字符集：utf8mb4 才能完整支持中文和 emoji
    "autocommit": True,                 # 自动提交：每条 INSERT/UPDATE 立即生效（课程项目简化处理）
}
DB_NAME = "movie_db"       # 本项目使用的数据库名

# 密码加盐：即使两个人密码相同，数据库里存的摘要也不同（这里用固定盐，教学简化）
PWD_SALT = "movie-app-salt-2024"


# ============================================================
# 【区域三】通用工具函数
# ============================================================
def hash_password(raw: str) -> str:
    """
    把明文密码变成 64 位十六进制的 SHA256 摘要再入库。
    重要安全原则：数据库永远不存明文密码。
    """
    return hashlib.sha256((PWD_SALT + raw).encode("utf-8")).hexdigest()


def get_conn():
    """新建并返回一条 MySQL 连接。用完记得 conn.close()。"""
    # 指定要连接的具体数据库；连接失败会抛异常，由上层接口统一捕获
    return pymysql.connect(database=DB_NAME, **DB_CONFIG)


# ============================================================
# 【区域四】建库建表（DDL）
# ============================================================
# 注意：建库语句不能写在一个已指定 database 的连接里，所以单独连一次"不指定库"的连接
_CREATE_DATABASE_SQL = f"CREATE DATABASE IF NOT EXISTS {DB_NAME} DEFAULT CHARSET utf8mb4"

# 1) 用户表 ------------------------------------------------
_CREATE_USER_SQL = """
CREATE TABLE IF NOT EXISTS `user` (
    `id`            INT AUTO_INCREMENT PRIMARY KEY COMMENT '用户ID',
    `username`      VARCHAR(50)  NOT NULL UNIQUE   COMMENT '登录名（唯一）',
    `password_hash` VARCHAR(64)  NOT NULL          COMMENT '密码的SHA256摘要',
    `nickname`      VARCHAR(50)  NOT NULL          COMMENT '昵称（页面上显示）',
    `role`          VARCHAR(10)  NOT NULL DEFAULT 'user' COMMENT '角色：user普通用户 / admin管理员',
    `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';
"""

# 2) 电影表 ------------------------------------------------
# poster_color 存的是一个十六进制颜色，前端用它生成渐变"海报"，避免项目里塞真实图片资源
_CREATE_MOVIE_SQL = """
CREATE TABLE IF NOT EXISTS `movie` (
    `id`           INT AUTO_INCREMENT PRIMARY KEY COMMENT '电影ID',
    `title`        VARCHAR(100) NOT NULL            COMMENT '片名',
    `genre`        VARCHAR(50)  NOT NULL            COMMENT '类型：科幻/动作/喜剧等',
    `duration`     INT          NOT NULL DEFAULT 120 COMMENT '片长（分钟）',
    `release_date` DATE                             COMMENT '上映日期',
    `price`        DECIMAL(6,2) NOT NULL DEFAULT 0  COMMENT '票价（元）',
    `director`     VARCHAR(50)  NOT NULL DEFAULT '' COMMENT '导演',
    `description`  TEXT                             COMMENT '剧情简介',
    `poster_color` VARCHAR(10)  NOT NULL DEFAULT '#666666' COMMENT '海报主题色（前端渲染用）',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '录入时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='电影表';
"""
# 索引不能写在列定义里，需要单独建：给 genre 建索引，加快"按类型筛选电影"的查询
_CREATE_MOVIE_INDEX_SQL = "CREATE INDEX idx_movie_genre ON `movie` (`genre`)"

_CREATE_MOVIE_INDEX_SQL = "CREATE INDEX idx_movie_genre ON `movie` (`genre`)"

# 3) 预约表 ------------------------------------------------
# 两列外键：删掉用户/电影时，其预约记录级联删除（ON DELETE CASCADE），保证不留脏数据
_CREATE_RESERVATION_SQL = """
CREATE TABLE IF NOT EXISTS `reservation` (
    `id`          INT AUTO_INCREMENT PRIMARY KEY COMMENT '预约ID',
    `user_id`     INT          NOT NULL COMMENT '预约的用户',
    `movie_id`    INT          NOT NULL COMMENT '预约的电影',
    `show_time`   DATETIME     NOT NULL COMMENT '观影场次时间',
    `seats`       INT          NOT NULL DEFAULT 1 COMMENT '票数（张）',
    `total_price` DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '消费总额 = 票价 × 张数',
    `status`      VARCHAR(10)  NOT NULL DEFAULT '已预约' COMMENT '状态：已预约/已完成/已取消',
    `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '下单时间',
    CONSTRAINT fk_res_user  FOREIGN KEY (`user_id`)  REFERENCES `user`(`id`)  ON DELETE CASCADE,
    CONSTRAINT fk_res_movie FOREIGN KEY (`movie_id`) REFERENCES `movie`(`id`) ON DELETE CASCADE,
    INDEX idx_res_user  (`user_id`),
    INDEX idx_res_movie (`movie_id`),
    INDEX idx_res_time  (`show_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='预约记录表';
"""

# 4) 评分表 ------------------------------------------------
# UNIQUE(user_id, movie_id)：联合唯一约束，保证"一个用户对一部电影只有一条评分"，
# 重复评分时后端走 UPDATE 逻辑（见 app.py 中的评分接口）
_CREATE_RATING_SQL = """
CREATE TABLE IF NOT EXISTS `rating` (
    `id`         INT AUTO_INCREMENT PRIMARY KEY COMMENT '评分ID',
    `user_id`    INT         NOT NULL COMMENT '评分的用户',
    `movie_id`   INT         NOT NULL COMMENT '被评分的电影',
    `score`      TINYINT     NOT NULL COMMENT '分数：1~10',
    `comment`    VARCHAR(500) NOT NULL DEFAULT '' COMMENT '短评内容',
    `created_at` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '评分时间',
    CONSTRAINT fk_rate_user  FOREIGN KEY (`user_id`)  REFERENCES `user`(`id`)  ON DELETE CASCADE,
    CONSTRAINT fk_rate_movie FOREIGN KEY (`movie_id`) REFERENCES `movie`(`id`) ON DELETE CASCADE,
    UNIQUE KEY uk_user_movie (`user_id`, `movie_id`),
    INDEX idx_rate_movie (`movie_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='电影评分表';
"""

# 5) 统计视图 ----------------------------------------------
# 视图 = 一条保存起来的 SELECT 语句，可以像表一样查询。
# 这里把"每部电影的有效预约数、平均分、评分人数、票房"聚合好，
# 热度统计接口直接查视图，避免每次都写一大段 JOIN+GROUP BY。
# 注意 COALESCE(x, 0)：没有评分的电影 AVG 结果是 NULL，统一兜底成 0。
_CREATE_VIEW_SQL = """
CREATE OR REPLACE VIEW `v_movie_stats` AS
SELECT
    m.id,
    m.title,
    m.genre,
    m.duration,
    m.release_date,
    m.price,
    m.director,
    m.description,
    m.poster_color,
    (SELECT COUNT(*) FROM `reservation` r
      WHERE r.movie_id = m.id AND r.status <> '已取消')        AS res_count,   -- 有效预约量
    (SELECT COALESCE(AVG(rt.score), 0) FROM `rating` rt
      WHERE rt.movie_id = m.id)                               AS avg_score,   -- 平均评分
    (SELECT COUNT(*) FROM `rating` rt
      WHERE rt.movie_id = m.id)                               AS rating_count, -- 评分人数
    (SELECT COALESCE(SUM(r.total_price), 0) FROM `reservation` r
      WHERE r.movie_id = m.id AND r.status <> '已取消')        AS revenue      -- 票房（消费总额）
FROM `movie` m;
"""


# ============================================================
# 【区域五】初始化入口
# ============================================================
def init_db():
    """
    一键初始化：建库 -> 建表 -> 建视图。
    全部使用 IF NOT EXISTS / CREATE OR REPLACE，重复执行不会报错、也不会破坏已有数据。
    """
    # 第一步：先连"不指定数据库"的 MySQL，把库建出来
    conn = pymysql.connect(**DB_CONFIG)
    with conn.cursor() as cur:
        cur.execute(_CREATE_DATABASE_SQL)
    conn.close()

    # 第二步：连进 movie_db，依次执行建表和建视图的 DDL
    conn = get_conn()
    with conn.cursor() as cur:
        cur.execute(_CREATE_USER_SQL)
        cur.execute(_CREATE_MOVIE_SQL)
        # 索引单独建；若已存在会抛"重复索引"错误，捕获忽略即可
        try:
            cur.execute(_CREATE_MOVIE_INDEX_SQL)
        except pymysql.err.OperationalError:
            pass
        cur.execute(_CREATE_RESERVATION_SQL)
        cur.execute(_CREATE_RATING_SQL)
        cur.execute(_CREATE_VIEW_SQL)
    conn.close()
    print(f"[db] 数据库 {DB_NAME} 初始化完成（4 表 + 1 视图）")


# 直接运行本文件时：python db.py —— 只建表结构，不灌数据
if __name__ == "__main__":
    init_db()
