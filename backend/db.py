# -*- coding: utf-8 -*-
"""
db.py —— 数据库基础模块（连接管理 + 建库建表）
================================================
本模块是整个后端的"地基"，负责两件事：
  1. 提供一个函数 get_conn()：每次调用都返回一条全新的 MySQL 连接，
     所有 SQL 操作都通过它拿到连接后执行。
  2. 提供 init_db()：自动创建数据库 movie_db、8 张业务表和 1 张统计视图，
     这样无论谁拿到项目，只要 MySQL 能连上，跑一下脚本表结构就齐了。
  3. 提供 reset_db()：整库删掉重建（数据都是 seed 生成的 mock 数据，推倒重来最省事）。

表结构设计（9 张表 + 1 视图）：
  user        用户表      —— 登录账号、密码摘要、昵称、角色
  movie       电影表      —— 片名、类型、时长、票价、导演、简介等
  cinema      影城表      —— mock 的影城（名称/地址/区域）
  room        影厅表      —— 影城下的影厅（座位总数）
  screening   场次表      —— 某影厅某电影的一场放映：开场时间 + 总座位/已售座位
  party       拼片房间表   —— 挂在一个场次上，发起人 + 6 位房间码，凭码/链接加入
  reservation 预约表      —— 谁买了哪一场的票、几张、总价、状态；可挂拼片房间
  rating      评分表      —— 用户对电影的打分(1~10)和评论，一人一片一条
  seat        座位表      —— 每个场次的每个座位一行；选座=锁行，天然防超卖
  v_movie_stats 统计视图  —— 把每部电影的有效预约数/平均分/票房预先聚合好，
                            电影列表/详情直接查视图，SQL 更简洁（也是视图知识点演示）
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
# poster_color 存的是一个十六进制纯色，作为海报图的兑底背景（图片缺失/加载失败时显示色块）
_CREATE_MOVIE_SQL = """
CREATE TABLE IF NOT EXISTS `movie` (
    `id`           INT AUTO_INCREMENT PRIMARY KEY COMMENT '电影ID',
    `title`        VARCHAR(100) NOT NULL            COMMENT '片名',
    `genre`        VARCHAR(50)  NOT NULL            COMMENT '类型：科幻/动作/喜剧等',
    `duration`     INT          NOT NULL DEFAULT 120 COMMENT '片长（分钟）',
    `price`        DECIMAL(6,2) NOT NULL DEFAULT 40 COMMENT '票价（元）',
    `director`     VARCHAR(50)  NOT NULL DEFAULT '' COMMENT '导演',
    `description`  TEXT                             COMMENT '剧情简介',
    `poster_color` VARCHAR(10)  NOT NULL DEFAULT '#666666' COMMENT '海报主题色（前端渲染用）',
    `poster`       LONGBLOB     NULL                  COMMENT '海报图片二进制（LONGBLOB，最大 4GB）',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '录入时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='电影表';
"""
# 索引不能写在列定义里，需要单独建：给 genre 建索引，加快"按类型筛选电影"的查询
_CREATE_MOVIE_INDEX_SQL = "CREATE INDEX idx_movie_genre ON `movie` (`genre`)"

# 3) 影城表（mock） -----------------------------------------
_CREATE_CINEMA_SQL = """
CREATE TABLE IF NOT EXISTS `cinema` (
    `id`       INT AUTO_INCREMENT PRIMARY KEY COMMENT '影城ID',
    `name`     VARCHAR(50) NOT NULL UNIQUE    COMMENT '影城名称',
    `address`  VARCHAR(100) NOT NULL DEFAULT '' COMMENT '详细地址',
    `district` VARCHAR(20)  NOT NULL DEFAULT '' COMMENT '所在区域（如 朝阳区）',
    `created_at` DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='影城表（mock 数据）';
"""

# 4) 影厅表 ------------------------------------------------
# seats_total：该厅座位总数，场次的 seats_total 从这里带过来
_CREATE_ROOM_SQL = """
CREATE TABLE IF NOT EXISTS `room` (
    `id`          INT AUTO_INCREMENT PRIMARY KEY COMMENT '影厅ID',
    `cinema_id`   INT         NOT NULL COMMENT '所属影城',
    `name`        VARCHAR(20) NOT NULL COMMENT '厅名：1号厅/IMAX厅等',
    `seats_total` INT         NOT NULL DEFAULT 100 COMMENT '座位总数',
    CONSTRAINT fk_room_cinema FOREIGN KEY (`cinema_id`) REFERENCES `cinema`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='影厅表';
"""

# 5) 场次表 ------------------------------------------------
# 拼片/购票的核心实体：哪部电影、在哪个厅、几点开演、总共几个座、已卖几个座。
# seats_booked 由后端在购票/加入拼片的事务里维护，带条件 UPDATE 防超卖。
_CREATE_SCREENING_SQL = """
CREATE TABLE IF NOT EXISTS `screening` (
    `id`           INT AUTO_INCREMENT PRIMARY KEY COMMENT '场次ID',
    `movie_id`     INT      NOT NULL COMMENT '放映的电影',
    `room_id`      INT      NOT NULL COMMENT '放映的影厅',
    `start_time`   DATETIME NOT NULL COMMENT '开场时间',
    `end_time`     DATETIME NULL     COMMENT '散场时间（NULL=按片长推算，管理员排片时精确指定）',
    `room_max`     INT      NOT NULL DEFAULT 0 COMMENT '房间最多人数（0=不限，按影厅座位数）',
    `seats_total`  INT      NOT NULL COMMENT '总座位数（取自影厅）',
    `seats_booked` INT      NOT NULL DEFAULT 0 COMMENT '已售座位数',
    CONSTRAINT fk_scre_movie FOREIGN KEY (`movie_id`) REFERENCES `movie`(`id`) ON DELETE CASCADE,
    CONSTRAINT fk_scre_room  FOREIGN KEY (`room_id`)  REFERENCES `room`(`id`)  ON DELETE CASCADE,
    INDEX idx_scre_movie_time (`movie_id`, `start_time`),
    INDEX idx_scre_time (`start_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='场次表';
"""

# 5.5) 座位表 ------------------------------------------------
# 一个场次的每个座位一行（seed 建场次时按影厅布局灌入）。
# 选座购票时把选中行锁成'售'：UPDATE ... WHERE status='空'，
# 影响行数不足即被人抢先，事务回滚——和带条件 UPDATE 防超卖同一路子。
# 布局不规则：每排座位数可不同（梯形看台），每排前有独立过道。
_CREATE_SEAT_SQL = """
CREATE TABLE IF NOT EXISTS `seat` (
    `id`        INT AUTO_INCREMENT PRIMARY KEY COMMENT '座位ID',
    `screening_id` INT      NOT NULL COMMENT '所属场次',
    `row_no`    INT      NOT NULL COMMENT '排号（1 起，1 为最前排）',
    `col_no`    INT      NOT NULL COMMENT '座位号（1 起，从左往右）',
    `status`    VARCHAR(10) NOT NULL DEFAULT '空' COMMENT '状态：空 / 售',
    `reservation_id` INT NULL COMMENT '售出时挂的预约ID',
    CONSTRAINT fk_seat_scre FOREIGN KEY (`screening_id`) REFERENCES `screening`(`id`) ON DELETE CASCADE,
    CONSTRAINT fk_seat_res  FOREIGN KEY (`reservation_id`) REFERENCES `reservation`(`id`) ON DELETE SET NULL,
    UNIQUE KEY uk_scre_seat (`screening_id`, `row_no`, `col_no`),
    INDEX idx_seat_scre_status (`screening_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='场次座位表';
"""

# 6) 拼片房间表 ----------------------------------------------
# 一个房间挂在"一个场次"上，只是一条邀请入口：任何成员开出房间都拿得到链接，
# 没有房主概念。成员不另建表，就是 reservation 里 party_id = 本房间 的购票记录；
# 房间也没有 status——是否有效实时看：场次未开演 = 有效，人退光 = 行已删（邀请自动失效）。
_CREATE_PARTY_SQL = """
CREATE TABLE IF NOT EXISTS `party` (
    `id`           INT AUTO_INCREMENT PRIMARY KEY COMMENT '房间ID',
    `screening_id` INT         NOT NULL COMMENT '拼的场次',
    `token`        VARCHAR(32) NOT NULL UNIQUE COMMENT '分享令牌（只走邀请链接，扫码/点开即加入）',
    `created_at`   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '开房时间',
    CONSTRAINT fk_party_scre FOREIGN KEY (`screening_id`) REFERENCES `screening`(`id`) ON DELETE CASCADE,
    INDEX idx_party_scre (`screening_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='拼片房间表';
"""

# 7) 预约表 ------------------------------------------------
# 在老结构基础上加两列：
#   screening_id：买的哪一场（必填，购票一律选固定场次，不再自由填时间）
#   party_id：    属于哪个拼片房间（NULL = 单独购票）
# show_time 仍保留冗余一份（从场次带过来），预约列表/详情页直接显示观影时间，不用再 JOIN 场次表。
_CREATE_RESERVATION_SQL = """
CREATE TABLE IF NOT EXISTS `reservation` (
    `id`           INT AUTO_INCREMENT PRIMARY KEY COMMENT '预约ID',
    `user_id`      INT          NOT NULL COMMENT '预约的用户',
    `movie_id`     INT          NOT NULL COMMENT '预约的电影（冗余，便于统计）',
    `screening_id` INT          NOT NULL COMMENT '购买的场次',
    `party_id`     INT          NULL     COMMENT '所属拼片房间，NULL=单独购票',
    `show_time`    DATETIME     NOT NULL COMMENT '观影场次时间（冗余）',
    `seats`        INT          NOT NULL DEFAULT 1 COMMENT '票数（张）',
    `total_price`  DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '消费总额 = 票价 × 张数',
    `status`       VARCHAR(10)  NOT NULL DEFAULT '已预约' COMMENT '状态：已预约/已结束/已取消',
    `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '下单时间',
    CONSTRAINT fk_res_user      FOREIGN KEY (`user_id`)      REFERENCES `user`(`id`)      ON DELETE CASCADE,
    CONSTRAINT fk_res_movie     FOREIGN KEY (`movie_id`)     REFERENCES `movie`(`id`)     ON DELETE CASCADE,
    CONSTRAINT fk_res_screening FOREIGN KEY (`screening_id`) REFERENCES `screening`(`id`) ON DELETE CASCADE,
    CONSTRAINT fk_res_party     FOREIGN KEY (`party_id`)     REFERENCES `party`(`id`)     ON DELETE SET NULL,
    INDEX idx_res_user  (`user_id`),
    INDEX idx_res_movie (`movie_id`),
    INDEX idx_res_time  (`show_time`),
    INDEX idx_res_scre  (`screening_id`),
    INDEX idx_res_party (`party_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='预约记录表';
"""

# 8) 评分表 ------------------------------------------------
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
# 电影列表/详情接口直接查视图，避免每次都写一大段 JOIN+GROUP BY。
# 注意 COALESCE(x, 0)：没有评分的电影 AVG 结果是 NULL，统一兜底成 0。
_CREATE_VIEW_SQL = """
CREATE OR REPLACE VIEW `v_movie_stats` AS
SELECT
    m.id,
    m.title,
    m.genre,
    m.duration,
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
# 【区域五】初始化 / 重置入口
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

    # 第二步：连进 movie_db，按外键依赖顺序建表（先父表后子表），最后建视图
    conn = get_conn()
    with conn.cursor() as cur:
        cur.execute(_CREATE_USER_SQL)
        cur.execute(_CREATE_MOVIE_SQL)
        try:
            cur.execute(_CREATE_MOVIE_INDEX_SQL)
        except pymysql.err.OperationalError:
            pass
        cur.execute(_CREATE_CINEMA_SQL)
        cur.execute(_CREATE_ROOM_SQL)
        cur.execute(_CREATE_SCREENING_SQL)
        cur.execute(_CREATE_PARTY_SQL)
        cur.execute(_CREATE_RESERVATION_SQL)
        cur.execute(_CREATE_RATING_SQL)
        cur.execute(_CREATE_SEAT_SQL)
        cur.execute(_CREATE_VIEW_SQL)

        # ---- 旧库增量迁移（新库建表时已是新结构，语句报错直接忽略）----
        # 1) 下线 movie.release_date：影片信息不再包含上映日期
        try:
            cur.execute("ALTER TABLE `movie` DROP COLUMN `release_date`")
        except pymysql.err.OperationalError:
            pass
        # 2) 上线 screening.end_time：管理员排片时精确指定散场时间；
        #    旧数据没有该列，加上后按"开场 + 片长"回填
        try:
            cur.execute("ALTER TABLE `screening` ADD COLUMN `end_time` DATETIME NULL "
                        "COMMENT '散场时间' AFTER `start_time`")
        except pymysql.err.OperationalError:
            pass
        cur.execute("""UPDATE screening s JOIN movie m ON m.id = s.movie_id
                       SET s.end_time = s.start_time + INTERVAL m.duration MINUTE
                       WHERE s.end_time IS NULL""")
    conn.close()
    print(f"[db] 数据库 {DB_NAME} 初始化完成（9 表 + 1 视图）")


def reset_db():
    """
    推倒重来：整库 DROP 后重建。
    数据全部来自 seed.py 的 mock 生成，丢没有任何成本，所以不做增量迁移。
    """
    conn = pymysql.connect(**DB_CONFIG)
    with conn.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {DB_NAME}")
    conn.close()
    print(f"[db] 已删除旧库 {DB_NAME}")
    init_db()


# 直接运行本文件时：python db.py --reset —— 删库重建表结构，不灌数据
if __name__ == "__main__":
    import sys
    if "--reset" in sys.argv:
        reset_db()
    else:
        init_db()
