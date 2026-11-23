# -*- coding: utf-8 -*-
"""
seed.py —— 批量模拟数据生成脚本（灌测试数据用）
================================================
课程项目没有真实业务数据，因此用 Python 的 random 库"造"一批符合业务逻辑的假数据：
  电影 40 部 | 用户 32 个（含 1 个管理员 + 1 个演示账号）
  预约记录约 600 条 | 评分记录约 450 条

数据不是完全均匀乱造的，而是带了三条"业务规律"，让统计图表和推荐算法有东西可学：
  1. 电影热度不均：每部电影有隐藏的"热度权重"，热门片被预约的概率远高于冷门片；
  2. 用户活跃度不均：每个用户有"活跃权重"，有人一个月约十次，有人只约过一两次；
  3. 评分与电影质量挂钩：每部电影有隐藏"质量分"，评分围绕质量分正态波动，
     且大部分评分来自"已完成观影"的预约（看过才评分，逻辑自洽）。

运行方式：
    python seed.py            # 清空旧数据，重新生成全部模拟数据（可重复执行）
    python seed.py --keep     # 保留已有数据，只做增量补充（一般用不上）
"""

# ============================================================
# 【区域一】导入依赖与命令行参数
# ============================================================
import argparse
import random
from datetime import datetime, timedelta

from db import init_db, get_conn, hash_password

# 固定随机种子：每次生成的数据完全一样，方便答辩/调试时结果可复现
# 想换一批数据，命令行传 --seed 123 即可
parser = argparse.ArgumentParser(description="电影预约平台·模拟数据生成器")
parser.add_argument("--seed", type=int, default=42, help="随机种子，默认 42")
parser.add_argument("--keep", action="store_true", help="保留旧数据（默认会先清空）")
args = parser.parse_args()

random.seed(args.seed)
NOW = datetime.now()  # 以"当前时间"为基准生成历史/未来场次

# ============================================================
# 【区域二】模拟数据源（写死的"素材库"）
# ============================================================

# -------- 电影素材：40 部知名影片 --------
# 元组含义：(片名, 类型, 片长分钟, 上映日期, 票价, 导演, 一句话简介, 海报主题色)
MOVIES = [
    # —— 科幻 ——
    ("流浪地球2", "科幻", 173, "2023-01-22", 58.0, "郭帆", "太阳危机即将来袭，人类在流浪地球计划与数字生命计划之间抉择。", "#1e3a8a"),
    ("星际穿越", "科幻", 169, "2014-11-12", 45.0, "克里斯托弗·诺兰", "地球濒临毁灭，探险家穿越虫洞为人类寻找新家园。", "#0f172a"),
    ("盗梦空间", "科幻", 148, "2010-09-01", 42.0, "克里斯托弗·诺兰", "造梦师深入多层梦境，执行一场难度极高的意识植入。", "#1e293b"),
    ("沙丘", "科幻", 155, "2021-10-22", 49.0, "丹尼斯·维伦纽瓦", "少年保罗踏入厄拉科斯星球，卷入香料、帝国与预言的漩涡。", "#7c2d12"),
    ("降临", "科幻", 116, "2017-01-20", 39.0, "丹尼斯·维伦纽瓦", "语言学家与外星飞船交流，学会了一种能看见时间全貌的语言。", "#134e4a"),
    ("头号玩家", "科幻", 140, "2018-03-30", 45.0, "史蒂文·斯皮尔伯格", "在虚拟世界'绿洲'中，少年们竞逐创世者留下的三把钥匙。", "#4c1d95"),
    # —— 动作 ——
    ("复仇者联盟4：终局之战", "动作", 181, "2019-04-24", 66.0, "罗素兄弟", "复仇者们集结残存力量，向灭霸发起最后的反击。", "#7f1d1d"),
    ("蝙蝠侠：黑暗骑士", "动作", 152, "2008-07-18", 40.0, "克里斯托弗·诺兰", "蝙蝠侠与小丑在哥谭市展开一场关于秩序与混乱的对决。", "#111827"),
    ("红海行动", "动作", 138, "2018-02-16", 52.0, "林超贤", "中国海军蛟龙突击队深入战乱国家，营救被困侨民。", "#14532d"),
    ("战狼2", "动作", 123, "2017-07-27", 48.0, "吴京", "退伍军人冷锋在非洲战乱区孤身营救同胞。", "#831843"),
    ("疾速追杀4", "动作", 169, "2023-03-24", 55.0, "查德·斯塔赫斯基", "约翰·威克向高桌会发起决战，为自己赎回自由。", "#312e81"),
    ("碟中谍6：全面瓦解", "动作", 147, "2018-08-31", 50.0, "克里斯托弗·麦夸里", "伊森·亨特必须在核弹落地前追回三颗钚核心。", "#164e63"),
    # —— 动画 ——
    ("千与千寻", "动画", 125, "2001-07-20", 35.0, "宫崎骏", "少女千寻误入神灵世界，为拯救父母在汤屋打工成长。", "#155e75"),
    ("哪吒之魔童降世", "动画", 110, "2019-07-26", 46.0, "饺子", "魔丸转世的哪吒逆天改命，喊出'我命由我不由天'。", "#9a3412"),
    ("寻梦环游记", "动画", 105, "2017-11-24", 38.0, "李·昂克里奇", "小男孩米格闯入亡灵世界，追寻音乐梦想与家族记忆。", "#86198f"),
    ("疯狂动物城", "动画", 108, "2016-03-04", 36.0, "拜伦·霍华德", "兔子警官朱迪与狐狸尼克联手破获动物城大案。", "#166534"),
    ("你的名字。", "动画", 106, "2016-12-02", 39.0, "新海诚", "互换身体的两个少年少女，在彗星灾厄中寻找彼此。", "#9d174d"),
    # —— 喜剧 ——
    ("夏洛特烦恼", "喜剧", 104, "2015-09-30", 33.0, "闫非、彭大魔", "中年失意的夏洛大闹婚礼后穿越回校园，重新活了一遍。", "#a16207"),
    ("让子弹飞", "喜剧", 132, "2010-12-16", 32.0, "姜文", "土匪张麻子摇身变县长，与恶霸黄四郎斗智斗勇。", "#292524"),
    ("西虹市首富", "喜剧", 118, "2018-07-27", 38.0, "闫非、彭大魔", "落魄守门员要在一个月内花光十亿，才能继承三百亿。", "#b45309"),
    ("羞羞的铁拳", "喜剧", 100, "2017-09-30", 35.0, "宋阳、张吃鱼", "拳击手与体育记者意外互换了身体，闹出连串笑话。", "#4d7c0f"),
    ("唐人街探案3", "喜剧", 136, "2021-02-12", 52.0, "陈思诚", "唐仁秦风远赴东京，卷入一桩密室杀人奇案。", "#713f12"),
    # —— 爱情 ——
    ("泰坦尼克号", "爱情", 194, "1998-04-03", 42.0, "詹姆斯·卡梅隆", "穷画家与贵族少女在沉没的巨轮上相爱，生死永别。", "#1e40af"),
    ("爱乐之城", "爱情", 128, "2017-02-14", 40.0, "达米恩·查泽雷", "追梦的演员与爵士钢琴家在洛杉矶相爱又分开。", "#3b0764"),
    ("北京遇上西雅图", "爱情", 122, "2013-03-21", 34.0, "薛晓路", "拜金女与落魄大叔在异国他乡慢慢走近彼此。", "#334155"),
    ("花样年华", "爱情", 98, "2000-09-29", 35.0, "王家卫", "1960年代的香港，两个已婚之人在暧昧边缘欲言又止。", "#431407"),
    ("恋恋笔记本", "爱情", 123, "2004-06-25", 32.0, "尼克·卡萨维蒂", "一本写满往事的笔记本，记录着跨越阶级的一生之约。", "#701a75"),
    # —— 悬疑 ——
    ("看不见的客人", "悬疑", 106, "2017-04-04", 36.0, "奥里奥尔·保罗", "企业家被控杀人，与金牌律师在公寓中层层推演真相。", "#171717"),
    ("利刃出鞘", "悬疑", 130, "2019-11-29", 42.0, "莱恩·约翰逊", "富豪小说家离奇身亡，名侦探在家族聚会中抽丝剥茧。", "#1c1917"),
    ("消失的她", "悬疑", 119, "2023-06-22", 49.0, "陈思诚", "妻子在婚后旅行中离奇消失，丈夫的寻人背后另有隐情。", "#450a0a"),
    ("禁闭岛", "悬疑", 138, "2010-03-25", 38.0, "马丁·斯科塞斯", "联邦警官登上孤岛精神病院，调查一桩失踪案却越查越像自己。", "#27272a"),
    ("七宗罪", "悬疑", 127, "1995-09-22", 35.0, "大卫·芬奇", "连环杀手以'七宗罪'为剧本作案，警探步步追凶。", "#0c0a09"),
    # —— 剧情 ——
    ("肖申克的救赎", "剧情", 142, "1994-09-10", 32.0, "弗兰克·德拉邦特", "银行家蒙冤入狱，用二十年挖通自由之路。", "#1c1917"),
    ("阿甘正传", "剧情", 142, "1994-07-06", 30.0, "罗伯特·泽米吉斯", "智商不高的阿甘凭借纯粹与坚持跑出了传奇一生。", "#065f46"),
    ("我不是药神", "剧情", 117, "2018-07-06", 44.0, "文牧野", "保健品店主代购印度仿制药，从商人变成病友心中的'药神'。", "#134e4a"),
    ("当幸福来敲门", "剧情", 117, "2008-01-17", 30.0, "加布里尔·穆奇诺", "破产推销员带着儿子挣扎求存，终于等来幸福的敲门声。", "#7c2d12"),
    ("楚门的世界", "剧情", 103, "1998-10-01", 32.0, "彼得·威尔", "楚门的人生是一场全球直播的真人秀，他决定走向真实。", "#0e7490"),
    # —— 恐怖 ——
    ("寂静之地", "恐怖", 90, "2018-04-06", 38.0, "约翰·卡拉辛斯基", "靠声音狩猎的怪物统治世界，一家人必须安静地活着。", "#18181b"),
    ("闪灵", "恐怖", 146, "1980-05-23", 30.0, "斯坦利·库布里克", "作家带着妻儿看守 winter 酒店大雪封山，逐渐陷入疯狂。", "#450a0a"),
    ("招魂", "恐怖", 112, "2013-07-19", 33.0, "温子仁", "超自然调查夫妇协助被恶灵纠缠的农舍一家。", "#0a0a0a"),
]

# -------- 用户昵称素材（比 user01 这种更有真实感） --------
NICKNAMES = [
    "林晚风", "光影收藏家", "爆米花大师", "午夜场常客", "银河放映员", "柠檬汽水泡芙",
    "沙发土豆星人", "片尾字幕党", "三号厅钉子户", "胶片与猫", "网易云逃兵", "半糖去冰",
    "深巷旧影", "追风逐影客", "字幕不留人", "薄荷味晚风", "第七排靠窗", "一颗狮子头",
    "穿堂风过境", "黛青色黄昏", "放映机爷爷", "爆米花不加了", "十点半的地铁", "纸月亮升起",
    "海边的卡夫卡", "橘子汽水铺", "雾岛听风", "迟到的彩蛋", "银河铁道之夜", "摄影机不要停",
]

# -------- 评分短评语料：按分数段挑选，评分高的配好评、低的配差评 --------
COMMENTS_GREAT = [  # 9~10 分
    "年度最佳，二刷预定！", "剧本、表演、视听全是教科书级别。", "走出影院还想立刻再看一遍。",
    "这个体验值得所有掌声，太震撼了。", "无可挑剔的杰作，强烈推荐。", "视听盛宴，情绪完全被带着走。",
]
COMMENTS_GOOD = [  # 7~8 分
    "整体很扎实，中后段渐入佳境。", "值得一张电影票，节奏控制得不错。", "有几场戏相当惊艳，瑕不掩瑜。",
    "比预期好不少，推荐给朋友们了。", "氛围感拉满，主创很用心。", "中规中矩之上，配得上口碑。",
]
COMMENTS_MID = [  # 5~6 分
    "还行吧，及格线附近晃悠。", "前半段有点拖，结局救回来了。", "没传得那么神，但也不算难看。",
    "剧本一般，胜在场面。", "期待有点高，观感平平。", "适合随便看看，别抱太大期望。",
]
COMMENTS_BAD = [  # 1~4 分
    "看得昏昏欲睡，剧情太空了。", "除了特效没什么可说的。", "和预告片完全是两部电影，失望。",
    "节奏稀碎，逻辑也站不住。", "浪费了不错的题材，可惜。", "不太行，票钱有点亏。",
]


def comment_for(score: int) -> str:
    """根据分数段随机挑一条符合情绪的短评，让评分数据看起来真实。"""
    if score >= 9:
        return random.choice(COMMENTS_GREAT)
    if score >= 7:
        return random.choice(COMMENTS_GOOD)
    if score >= 5:
        return random.choice(COMMENTS_MID)
    return random.choice(COMMENTS_BAD)


# ============================================================
# 【区域三】生成电影数据
# ============================================================
def gen_movies():
    """把 MOVIES 素材翻译成待插入的行；同时给每部电影发一个隐藏'质量分'和'热度权重'。"""
    rows = []
    for (title, genre, dur, rel, price, director, desc, color) in MOVIES:
        rows.append({
            "title": title,
            "genre": genre,
            "duration": dur,
            # 把 '2023-01-22' 字符串转成 datetime.date 对象再入库
            "release_date": datetime.strptime(rel, "%Y-%m-%d").date(),
            "price": price,
            "director": director,
            "description": desc,
            "poster_color": color,
        })
    return rows


# ============================================================
# 【区域四】生成用户数据
# ============================================================
def gen_users():
    """
    32 个用户：admin（管理员）+ demo（演示账号）+ 30 个随机活跃度普通用户。
    所有用户密码统一 123456（admin 是 admin123），入库前先做 SHA256 加盐摘要。
    activity：1~5 的活跃权重，后面生成预约时按它加权抽样，模拟'有人狂约、有人偶尔看'。
    """
    rows = [
        {"username": "admin", "password_hash": hash_password("admin123"),
         "nickname": "平台管理员", "role": "admin", "activity": 0},
        {"username": "demo", "password_hash": hash_password("123456"),
         "nickname": "演示用户小影", "role": "user", "activity": 4},
    ]
    for i, nick in enumerate(NICKNAMES, start=1):
        rows.append({
            "username": f"user{i:02d}",                       # user01 ~ user30
            "password_hash": hash_password("123456"),
            "nickname": nick,
            "role": "user",
            "activity": random.randint(1, 5),                 # 活跃权重
        })
    return rows


# ============================================================
# 【区域五】生成预约数据
# ============================================================
def gen_reservations(users, movies):
    """
    核心数据生成器，产出约 600 条预约记录。每条记录按真实业务逻辑推演：
      随机用户 ×（按热度）随机电影 → 随机场次时间 → 决定票数与总价 → 按时间决定状态。
    """
    rows = []
    # 用户抽样权重列表：activity 越高的用户被抽中概率越大
    user_weights = [u["activity"] for u in users]
    # 电影抽样权重列表：给每部电影随机发一个 1~10 的"热度权重"
    # （热门片 weight=10 被抽中概率是冷门片 weight=1 的十倍）
    movie_heat = {m["title"]: random.randint(1, 10) for m in movies}
    movie_weights = [movie_heat[m["title"]] for m in movies]

    for _ in range(600):
        user = random.choices(users, weights=user_weights, k=1)[0]
        movie = random.choices(movies, weights=movie_weights, k=1)[0]

        # 场次时间：以今天为基准，往回 90 天 ~ 往前 14 天之间随机
        #（既有大量"历史已观影"，又有少量"未来待观影"，时间趋势图才有形状）
        offset = random.randint(-90, 14)
        show_time = NOW + timedelta(days=offset,
                                    hours=random.randint(9, 21),    # 场次在 9:00~21:59
                                    minutes=random.choice([0, 10, 20, 30, 40, 50]))

        # 票数 1~3 张，总价 = 票价 × 张数 —— 这就是"消费行为数据"的来源
        seats = random.randint(1, 3)
        total_price = round(movie["price"] * seats, 2)

        # 状态规则：场次已过的 → 大概率"已完成"、小概率"已取消"；
        #          场次未来的 → 大概率"已预约"、小概率"已取消"
        if offset < 0:
            status = random.choices(["已完成", "已取消"], weights=[85, 15], k=1)[0]
        else:
            status = random.choices(["已预约", "已取消"], weights=[90, 10], k=1)[0]

        # 下单时间：比场次早 1~15 天（提前买票，符合直觉）
        created_at = show_time - timedelta(days=random.randint(1, 15))

        rows.append({
            "username": user["username"],
            "title": movie["title"],
            "show_time": show_time,
            "seats": seats,
            "total_price": total_price,
            "status": status,
            "created_at": created_at,
            "_watched": offset < 0 and status == "已完成",  # 内部标记：这场是否真的看过（给评分用）
        })
    return rows


# ============================================================
# 【区域六】生成评分数据
# ============================================================
def gen_ratings(users, movies, reservations):
    """
    评分来源分两部分：
      A. 已完成观影的预约 → 75% 概率留下评分（看过的人大多会评分）；
      B. 部分活跃用户对没约过的电影直接评分（现实中也存在'云评分'）。
    每部电影有一个隐藏质量分 q ∈ [5,9.5]，用户评分 = 以 q 为中心的正态波动并裁剪到 1~10，
    于是不同电影会自然形成'高分口碑片'和'低分烂片'，平均分统计才有区分度。
    """
    # 每部电影随机一个质量分（保留一位小数）
    quality = {m["title"]: random.uniform(5.0, 9.5) for m in movies}
    rated = set()          # 记录已评分的 (用户, 电影) 组合 —— 数据库有联合唯一约束，不能重复
    rows = []

    # -------- A. 从"已完成"的预约里长出评分 --------
    for r in reservations:
        if not r["_watched"] or random.random() > 0.75:
            continue
        if (r["username"], r["title"]) in rated:
            continue  # 该用户已评过这部（模拟数据里同一用户可能多次预约同一部）
        rated.add((r["username"], r["title"]))
        # 正态波动：均值=电影质量分，标准差 1.3，裁剪到 [1,10] 并取整
        score = int(max(1, min(10, round(random.gauss(quality[r["title"]], 1.3)))))
        rows.append({
            "username": r["username"], "title": r["title"], "score": score,
            "comment": comment_for(score),
            # 评分时间 = 观影之后 0~72 小时
            "created_at": r["show_time"] + timedelta(hours=random.uniform(2, 72)),
        })

    # -------- B. 活跃用户的"云评分"补充 --------
    user_pool = [u for u in users if u["activity"] >= 3]   # 只让较活跃的用户云评分
    attempts = 0
    while attempts < 400 and len(rows) < 460:
        attempts += 1
        u = random.choice(user_pool)
        m = random.choice(movies)
        if (u["username"], m["title"]) in rated:
            continue
        rated.add((u["username"], m["title"]))
        score = int(max(1, min(10, round(random.gauss(quality[m["title"]], 1.5)))))
        rows.append({
            "username": u["username"], "title": m["title"], "score": score,
            "comment": comment_for(score),
            "created_at": NOW - timedelta(days=random.randint(0, 60),
                                          hours=random.randint(0, 23)),
        })
    return rows


# ============================================================
# 【区域七】主流程：清空旧数据 → 灌入新数据 → 打印报告
# ============================================================
def main():
    print(f"[seed] 随机种子 = {args.seed}，开始生成模拟数据 ...")
    init_db()  # 确保库和表都存在

    conn = get_conn()
    cur = conn.cursor()

    # ---- 第 1 步：清空旧数据（保证可重复执行、数据不叠加）----
    # 顺序必须先子表后父表，否则外键约束会报错
    if not args.keep:
        cur.execute("SET FOREIGN_KEY_CHECKS = 0")   # 临时关闭外键检查，TRUNCATE 更省事
        cur.execute("TRUNCATE TABLE `rating`")
        cur.execute("TRUNCATE TABLE `reservation`")
        cur.execute("TRUNCATE TABLE `user`")
        cur.execute("TRUNCATE TABLE `movie`")
        cur.execute("SET FOREIGN_KEY_CHECKS = 1")
        print("[seed] 已清空旧数据")

    # ---- 第 2 步：生成并插入电影 ----
    movies = gen_movies()
    cur.executemany(
        """INSERT INTO movie (title, genre, duration, release_date, price, director,
                               description, poster_color)
           VALUES (%(title)s, %(genre)s, %(duration)s, %(release_date)s, %(price)s,
                   %(director)s, %(description)s, %(poster_color)s)""",
        movies,
    )

    # ---- 第 3 步：生成并插入用户 ----
    users = gen_users()
    cur.executemany(
        """INSERT INTO `user` (username, password_hash, nickname, role)
           VALUES (%(username)s, %(password_hash)s, %(nickname)s, %(role)s)""",
        users,
    )

    # ---- 第 4 步：建"用户名→ID / 片名→ID"映射，预约评分只存数字外键 ----
    cur.execute("SELECT id, username FROM `user`")
    uid_of = {name: uid for uid, name in cur.fetchall()}
    cur.execute("SELECT id, title FROM `movie`")
    mid_of = {title: mid for mid, title in cur.fetchall()}

    # ---- 第 5 步：生成并插入预约 ----
    reservations = gen_reservations(users, movies)
    res_rows = [{
        "user_id": uid_of[r["username"]],
        "movie_id": mid_of[r["title"]],
        "show_time": r["show_time"],
        "seats": r["seats"],
        "total_price": r["total_price"],
        "status": r["status"],
        "created_at": r["created_at"],
    } for r in reservations]
    cur.executemany(
        """INSERT INTO reservation (user_id, movie_id, show_time, seats, total_price,
                                    status, created_at)
           VALUES (%(user_id)s, %(movie_id)s, %(show_time)s, %(seats)s,
                   %(total_price)s, %(status)s, %(created_at)s)""",
        res_rows,
    )

    # ---- 第 6 步：生成并插入评分 ----
    ratings = gen_ratings(users, movies, reservations)
    rate_rows = [{
        "user_id": uid_of[r["username"]],
        "movie_id": mid_of[r["title"]],
        "score": r["score"],
        "comment": r["comment"],
        "created_at": r["created_at"],
    } for r in ratings]
    cur.executemany(
        """INSERT INTO rating (user_id, movie_id, score, comment, created_at)
           VALUES (%(user_id)s, %(movie_id)s, %(score)s, %(comment)s, %(created_at)s)""",
        rate_rows,
    )

    # ---- 第 7 步：打印数据报告（验证数据分布是否符合预期）----
    cur.execute("SELECT COUNT(*) FROM movie");    n_movie = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM `user`");   n_user = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM reservation"); n_res = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM rating");   n_rate = cur.fetchone()[0]
    print(f"[seed] 完成！电影 {n_movie} 部 | 用户 {n_user} 个 | 预约 {n_res} 条 | 评分 {n_rate} 条")

    # 预约量 Top5 —— 直观展示"热度不均"是否生效
    cur.execute("""SELECT m.title, COUNT(*) AS c FROM reservation r
                   JOIN movie m ON m.id = r.movie_id
                   GROUP BY m.title ORDER BY c DESC LIMIT 5""")
    print("[seed] 预约量 Top5：")
    for title, c in cur.fetchall():
        print(f"       {title}  {c} 次")

    conn.close()


if __name__ == "__main__":
    main()
