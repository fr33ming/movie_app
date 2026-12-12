# -*- coding: utf-8 -*-
"""
seed.py —— 批量模拟数据生成脚本（灌测试数据用）
================================================
课程项目没有真实业务数据，因此用 Python 的 random 库"造"一批符合业务逻辑的假数据：
  电影 40 部 | 用户 32 个（含 1 个管理员 + 1 个演示账号）
  影城 6 家 | 影厅约 20 个 | 场次数百条
  拼片房间约 10 个（都开在未来场次的场次上）
  预约记录约 600 条（全部挂在真实场次上）| 评分记录约 450 条

数据不是完全均匀乱造的，而是带了三条"业务规律"，让统计图表和推荐算法有东西可学：
  1. 电影热度不均：每部电影有隐藏的"热度权重"，热门片被预约的概率远高于冷门片；
  2. 用户活跃度不均：每个用户有"活跃权重"，有人一个月约十次，有人只约过一两次；
  3. 评分与电影质量挂钩：每部电影有隐藏"质量分"，评分围绕质量分正态波动，
     且大部分评分来自"已完成观影"的预约（看过才评分，逻辑自洽）。

场次生成规则：每个影厅每天固定 4 个标准场（10:30/13:30/16:30/19:30），
覆盖过去 90 天到未来 7 天；电影按热度权重抽排片，所以热门片场次多——
预约数据天然落在热门片上，"热度不均"的规律自动成立。

运行方式：
    python seed.py            # 清空旧数据，重新生成全部模拟数据（可重复执行）
    python seed.py --keep     # 保留旧数据，只做增量补充（一般用不上）
"""

# ============================================================
# 【区域一】导入依赖与命令行参数
# ============================================================
import argparse
import os
import random
import secrets
from datetime import datetime, timedelta

from db import init_db, get_conn, hash_password

# 海报图片目录（后端 fig/）：seed 时读出来存入 movie.poster 字段，
# 之后海报的唯一来源就是数据库；新增电影想带海报，把图放进这里再重新 seed
FIG_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fig")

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
            # 从后端 fig/ 读海报二进制存库；文件不存在则为 NULL（前端回退到 poster_color 纯色底）
            "poster": (open(os.path.join(FIG_DIR, f"{title}.png"), "rb").read()
                       if os.path.exists(os.path.join(FIG_DIR, f"{title}.png")) else None),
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
# 【区域五】生成影城 / 影厅 / 场次
# ============================================================
# -------- 影城素材：6 家 mock 影城 --------
# 元组含义：(名称, 地址, 区域, 影厅列表[(厅名, 房间人数上限), ...])
# 房间人数上限 room_max：0 = 不限（按影厅座位数兜底）
CINEMAS = [
    ("万达影城（朝阳大悦城店）", "朝阳区朝阳北路101号", "朝阳区",
     [("1号厅", 100), ("2号厅", 100), ("IMAX厅", 200), ("VIP厅", 12)]),
    ("万达影城（西单店）", "西城区西单北大街115号", "西城区",
     [("1号厅", 80), ("2号厅", 80), ("3号厅", 80)]),
    ("百老汇电影中心", "东城区香河园路1号", "东城区",
     [("1号厅", 90), ("艺术厅", 20)]),
    ("CGV影城（颐堤港店）", "朝阳区酒仙桥路18号", "朝阳区",
     [("1号厅", 100), ("2号厅", 100), ("4DX厅", 60)]),
    ("金逸影城（合生汇店）", "朝阳区西大望路甲22号", "朝阳区",
     [("1号厅", 90), ("2号厅", 90), ("3号厅", 90), ("4号厅", 90)]),
    ("卢米埃影城（长楹天街店）", "朝阳区常通路3号院", "朝阳区",
     [("激光厅", 180), ("2号厅", 90), ("3号厅", 90)]),
]
# 普通厅 80~150 座，特殊厅固定：IMAX/4DX/激光厅 200~300，VIP/艺术厅 40~60
# （座位总数 = 下面生成的座位图实际行数，seed 后回填 room.seats_total）
SEAT_RANGE_BY_NAME = {
    "IMAX厅": (220, 300), "4DX厅": (120, 160), "激光厅": (180, 240),
    "VIP厅": (40, 60), "艺术厅": (40, 60),
}


def gen_seat_layout(name: str):
    """
    生成影厅座位图：返回 [(row_no, col_no), ...]，不是规则矩形：
      - 排数不同：IMAX/激光厅 12~14 排，普通厅 7~10 排，VIP/艺术厅 4~5 排
      - 梯形看台：后排比前排宽 2~6 个座，座位逐排递增
      - 过道：中间留 1 个空位（col_no 跳号，前端按空位渲染过道）
    """
    if name in ("IMAX厅", "激光厅"):
        rows, front = random.randint(12, 14), random.randint(8, 12)
    elif name in ("VIP厅", "艺术厅"):
        rows, front = random.randint(4, 5), random.randint(4, 6)
    else:
        rows, front = random.randint(7, 10), random.randint(6, 10)
    widen = random.choice([2, 4, 6])            # 后排比前排宽几个座
    layout = []
    for r in range(1, rows + 1):
        cap = front + round((r - 1) / max(rows - 1, 1) * widen)  # 第 r 排容量
        for c in range(1, cap + 1):
            if c == cap // 2 + 1:               # 过道：跳过中间一个号
                continue
            layout.append((r, c))
    return layout

# 每厅每天的固定开场时刻（4 场/天）
SHOW_SLOTS = [(10, 30), (13, 30), (16, 30), (19, 30)]


def gen_cinemas():
    """影城 + 影厅：按素材直接翻译，座位数在合理区间随机。"""
    cinema_rows, room_rows = [], []
    for name, addr, district, halls in CINEMAS:
        cinema_rows.append({"name": name, "address": addr, "district": district})
        for hall, room_max in halls:
            layout = gen_seat_layout(hall)
            room_rows.append({"cinema_name": name, "name": hall,
                              "room_max": room_max,
                              "seats_total": len(layout),
                              "layout": layout})
    return cinema_rows, room_rows


def gen_screenings(cinemas, movies, movie_heat):
    """
    场次排片：每个影厅 过去 90 天 ~ 未来 7 天，每天 4 个固定场。
    排哪部片按"热度权重"抽：热门片占到的场次多，预约数据落在它们身上才自然。
    返回每行的 dict（cinema_name 用于后面反查 id）。
    """
    movie_titles = [m["title"] for m in movies]
    movie_weights = [movie_heat[m["title"]] for m in movies]
    rows = []
    for room in cinemas["rooms"]:
        day = -90
        while day <= 7:
            date = (NOW + timedelta(days=day)).date()
            for (hh, mm) in SHOW_SLOTS:
                title = random.choices(movie_titles, weights=movie_weights, k=1)[0]
                rows.append({
                    "cinema_id": room["cinema_id"],
                    "room_name": room["name"],
                    "room_max": room["room_max"],
                    "title": title,
                    "seats_total": room["seats_total"],
                    "start_time": datetime.combine(date, datetime.min.time()).replace(
                        hour=hh, minute=mm),
                })
            day += 1
    return rows


# ============================================================
# 【区域六】生成拼片房间
# ============================================================
def gen_party_token():
    """32 位分享令牌：邀请链接的唯一标识。"""
    return secrets.token_hex(16)


def gen_parties(future_screenings, users, movie_heat):
    """
    约 10 个拼片房间，都开在未来 1~7 天的场次上。
    没有房主概念：成员名单在 gen_reservations 里才定，这里只管开房间发 token。
    热门片的场次更可能被人开团（按热度加权抽样）。
    """
    # 候选场次按热度加权：给每个场次补上电影热度权重
    pool = []
    for s in future_screenings:
        pool.extend([s] * movie_heat[s["title"]])
    tokens, used_scre = set(), set()
    rows = []
    attempts = 0
    while len(rows) < 10 and attempts < 200:
        attempts += 1
        s = random.choice(pool)
        if s["key"] in used_scre:
            continue
        used_scre.add(s["key"])
        token = gen_party_token()
        while token in tokens:
            token = gen_party_token()
        tokens.add(token)
        rows.append({
            "scre_key": s["key"], "token": token,
            "created_at": NOW - timedelta(days=random.randint(0, 5),
                                          hours=random.randint(0, 20)),
        })
    return rows


# ============================================================
# 【区域七】生成预约数据（全部挂在真实场次上）
# ============================================================
def gen_reservations(users, movies, screenings, parties_by_scre):
    """
    约 600 条预约记录，每条都挂在一个真实场次上：
      随机用户 ×（按热度）随机场次 → 决定票数/总价/状态 → 拼片场次的部分成员挂 party_id。
    拼片房间的成员在生成时就占好座位：先登记拼片成员，再把剩余名额分给单独购票者。
    """
    rows = []
    user_weights = [u["activity"] for u in users]
    movie_heat = {m["title"]: random.randint(1, 10) for m in movies}
    scre_weights = [movie_heat[s["title"]] for s in screenings]
    booked = {s["key"]: 0 for s in screenings}   # 每场次已占座位数，防止超过总座位

    # ---- 第 1 步：先把拼片房间的成员安排进场次（随机 1~4 人，无房主之分）----
    party_rows = []
    for p in parties_by_scre:
        s = p["screening"]
        members = []
        for u in random.sample(users, k=random.randint(1, 4)):
            seats = random.randint(1, 2)
            if booked[s["key"]] + seats > s["seats_total"]:
                continue
            booked[s["key"]] += seats
            members.append((u, seats))
        if not members:  # 座位不够，房间空着也没意义
            continue
        for (u, seats) in members:
            party_rows.append({
                "user": u, "screening": s, "party": p,
                "seats": seats,
                "total_price": round(s["movie"]["price"] * seats, 2),
                "status": "已预约",   # 拼片房间都在未来场次，状态统一为已预约
                "created_at": max(p["created_at"],
                                  NOW - timedelta(days=random.randint(1, 7))),
                "_watched": False,
            })
    rows.extend(party_rows)

    # ---- 第 2 步：单独购票 600 条 ----
    added = 0
    attempts = 0
    while added < 600 and attempts < 5000:
        attempts += 1
        user = random.choices(users, weights=user_weights, k=1)[0]
        s = random.choices(screenings, weights=scre_weights, k=1)[0]
        seats = random.randint(1, 3)
        # 场次余座不够就换一个
        if booked[s["key"]] + seats > s["seats_total"]:
            continue
        booked[s["key"]] += seats
        movie = s["movie"]
        show_time = s["start_time"]
        offset = (show_time - NOW).days

        if offset < 0:
            status = random.choices(["已完成", "已取消"], weights=[85, 15], k=1)[0]
        else:
            status = random.choices(["已预约", "已取消"], weights=[90, 10], k=1)[0]
        created_at = show_time - timedelta(days=random.randint(1, 15))

        rows.append({
            "user": user, "screening": s, "party": None,
            "seats": seats,
            "total_price": round(movie["price"] * seats, 2),
            "status": status,
            "created_at": created_at,
            "_watched": offset < 0 and status == "已完成",
        })
        added += 1
    return rows


# ============================================================
# 【区域八】生成评分数据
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
        if (r["user"]["username"], r["screening"]["movie"]["title"]) in rated:
            continue  # 该用户已评过这部（模拟数据里同一用户可能多次预约同一部）
        rated.add((r["user"]["username"], r["screening"]["movie"]["title"]))
        title = r["screening"]["movie"]["title"]
        # 正态波动：均值=电影质量分，标准差 1.3，裁剪到 [1,10] 并取整
        score = int(max(1, min(10, round(random.gauss(quality[title], 1.3)))))
        rows.append({
            "username": r["user"]["username"], "title": title, "score": score,
            "comment": comment_for(score),
            # 评分时间 = 观影之后 0~72 小时
            "created_at": r["screening"]["start_time"] + timedelta(hours=random.uniform(2, 72)),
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
# 【区域九】主流程：清空旧数据 → 灌入新数据 → 打印报告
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
        for t in ("rating", "reservation", "party", "seat", "screening", "room",
                  "cinema", "user", "movie"):
            cur.execute(f"TRUNCATE TABLE `{t}`")
        cur.execute("SET FOREIGN_KEY_CHECKS = 1")
        print("[seed] 已清空旧数据")

    # ---- 第 2 步：生成并插入电影 ----
    movies = gen_movies()
    cur.executemany(
        """INSERT INTO movie (title, genre, duration, release_date, price, director,
                               description, poster_color, poster)
           VALUES (%(title)s, %(genre)s, %(duration)s, %(release_date)s, %(price)s,
                   %(director)s, %(description)s, %(poster_color)s, %(poster)s)""",
        movies,
    )

    # ---- 第 3 步：生成并插入用户 ----
    users = gen_users()
    cur.executemany(
        """INSERT INTO `user` (username, password_hash, nickname, role)
           VALUES (%(username)s, %(password_hash)s, %(nickname)s, %(role)s)""",
        users,
    )

    # ---- 第 4 步：生成并插入影城 / 影厅 ----
    cinema_rows, room_rows = gen_cinemas()
    cur.executemany(
        "INSERT INTO cinema (name, address, district) "
        "VALUES (%(name)s, %(address)s, %(district)s)", cinema_rows)
    cur.execute("SELECT id, name FROM cinema")
    cid_of = {name: cid for cid, name in cur.fetchall()}
    for r in room_rows:
        r["cinema_id"] = cid_of[r.pop("cinema_name")]
    cur.executemany(
        "INSERT INTO room (cinema_id, name, seats_total) "
        "VALUES (%(cinema_id)s, %(name)s, %(seats_total)s)", room_rows)
    # 座位图跟着影厅走：按厅名找回生成好的布局（同布局的厅共享一张图）
    layout_of = {r["name"]: r["layout"] for r in room_rows}
    # ---- 第 5 步：建各类 ID 映射，后续生成只存数字外键 ----
    cur.execute("SELECT id, username FROM `user`")
    uid_of = {name: uid for uid, name in cur.fetchall()}
    cur.execute("SELECT id, title FROM `movie`")
    mid_of = {title: mid for mid, title in cur.fetchall()}
    cur.execute("SELECT id, name FROM room")
    room_of = {name: rid for rid, name in cur.fetchall()}

    # ---- 第 6 步：生成并插入场次（按热度排片）----
    movie_heat = {m["title"]: random.randint(1, 10) for m in movies}
    movie_of = {m["title"]: m for m in movies}
    for m in movies:  # 回填电影自增 id，后续外键/排片都要用
        m["id"] = mid_of[m["title"]]
    screenings = gen_screenings({"rooms": room_rows}, movies, movie_heat)
    for s in screenings:
        s["movie"] = movie_of[s["title"]]
        s["room_id"] = room_of[s["room_name"]]
        s["layout"] = layout_of[s["room_name"]]      # 影厅的座位图（场次共用）
        s["key"] = (s["room_id"], s["start_time"])   # 场次唯一键（反查用）
    cur.executemany(
        """INSERT INTO screening (movie_id, room_id, start_time, seats_total, room_max)
           VALUES (%s,%s,%s,%s,%s)""",
        [(s["movie"]["id"], s["room_id"], s["start_time"], s["seats_total"], s["room_max"])
         for s in screenings],
    )
    # 自增 id 是连续分配的：从第一条的 lastrowid 开始按插入顺序对应回去
    base_id = cur.lastrowid
    for i, s in enumerate(screenings):
        s["id"] = base_id + i

    # ---- 第 7 步：生成并插入拼片房间（只开在未来场次上）----
    future = [s for s in screenings if s["start_time"] > NOW]
    parties = gen_parties(future, users, movie_heat)
    scre_by_key = {s["key"]: s for s in screenings}
    for p in parties:
        p["screening"] = scre_by_key[p["scre_key"]]
        cur.execute(
            "INSERT INTO party (screening_id, token, created_at) "
            "VALUES (%s,%s,%s)",
            (p["screening"]["id"], p["token"], p["created_at"]))
        p["id"] = cur.lastrowid

    # ---- 第 8 步：生成并插入预约（挂场次；拼片成员挂房间）----
    # 拼片房间按场次分组，供 gen_reservations 先占座
    parties_by_scre = {}
    for p in parties:
        parties_by_scre.setdefault(p["scre_key"], []).append(p)
    # gen_parties 已保证一个场次最多一个房间，这里压平成列表传进去
    reservations = gen_reservations(users, movies, screenings,
                                    [p for ps in parties_by_scre.values() for p in ps])
    cur.executemany(
        """INSERT INTO reservation (user_id, movie_id, screening_id, party_id,
                                    show_time, seats, total_price, status, created_at)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        [(uid_of[r["user"]["username"]], r["screening"]["movie"]["id"],
          r["screening"]["id"], r["party"]["id"] if r["party"] else None,
          r["screening"]["start_time"], r["seats"], r["total_price"],
          r["status"], r["created_at"])
         for r in reservations],
    )

    # ---- 第 9 步：生成每个场次的座位图（布局取自影厅，排数/宽度/过道各厅不同）----
    # 座位行一次性全量灌入：一个场次几十到几百行，几百个场次共几十万行，批量插也很快
    cur.executemany(
        "INSERT INTO seat (screening_id, row_no, col_no) VALUES (%s,%s,%s)",
        [(s["id"], r, c) for s in screenings for (r, c) in s["layout"]])

    # ---- 第 10 步：按座位图锁座 —— 有效预约的每条记录随机挑未占座位锁成'售' ----
    # 随机未占 = 座位图上零星散落的已售座
    # 每场次只查一次座位 id，分配时按排/座号排序后随机抽样（避免逐座查库）
    cur.execute("SELECT screening_id, id, row_no, col_no FROM seat "
                "ORDER BY screening_id, row_no, col_no")
    free_by_scre = {}
    for sid, seat_id, _, _ in cur.fetchall():
        free_by_scre.setdefault(sid, []).append(seat_id)
    cur.execute("SELECT screening_id, id, seats FROM reservation "
                "WHERE status <> '已取消'")
    active = [list(x) for x in cur.fetchall()]
    random.shuffle(active)
    lock_sql = "UPDATE seat SET status='售', reservation_id=%s WHERE id=%s"
    locked = 0
    for sid, res_id, n in active:
        pool = free_by_scre.get(sid) or []
        if len(pool) < n:      # 余座不够（正常不会发生）就跳过这条预约
            continue
        chosen = random.sample(pool, n)
        cur.executemany(lock_sql, [(res_id, seat_id) for seat_id in chosen])
        free_by_scre[sid] = [x for x in pool if x not in set(chosen)]
        locked += n
    print(f"[seed] 座位锁定完成：共锁 {locked} 座")

    # ---- 第 10.5 步：给未来场次随机撒一批"已被别人买走"的座（不挂预约）----
    # 不撒的话未来场次几乎全空，选座图看不到竞争感；热门片场次卖得更满
    cur.execute("SELECT id, movie_id FROM screening WHERE start_time > %s", (NOW,))
    future_ids = {sid: mid for sid, mid in cur.fetchall()}
    heat_of = {m["id"]: movie_heat[m["title"]] for m in movies}
    ghost_total = 0
    for sid in future_ids:
        pool = free_by_scre.get(sid) or []
        if not pool:
            continue
        # 售出比例随热度走：冷门片 10%~30%，热门片 40%~85%
        h = heat_of.get(future_ids[sid], 5)
        ratio = random.uniform(0.10, 0.30) if h <= 4 else random.uniform(0.40, 0.85)
        n = min(len(pool), int(len(pool) * ratio))
        if n <= 0:
            continue
        chosen = random.sample(pool, n)
        # reservation_id 留 NULL：这些座不属于任何预约，取消预约不会误释放
        cur.executemany("UPDATE seat SET status='售' WHERE id=%s",
                        [(x,) for x in chosen])
        free_by_scre[sid] = [x for x in pool if x not in set(chosen)]
        ghost_total += n
    print(f"[seed] 未来场次随机已售：共 {ghost_total} 座")

    # ---- 第 11 步：回填 seats_booked（= 已售座位数，与座位图一致）----
    cur.execute(
        """UPDATE screening s LEFT JOIN (
               SELECT screening_id, COUNT(*) AS n FROM seat
               WHERE status='售' GROUP BY screening_id) x
           ON x.screening_id = s.id
           SET s.seats_booked = COALESCE(x.n, 0)""")

    # ---- 第 12 步：生成并插入评分 ----
    ratings = gen_ratings(users, movies, reservations)
    cur.executemany(
        """INSERT INTO rating (user_id, movie_id, score, comment, created_at)
           VALUES (%s,%s,%s,%s,%s)""",
        [(uid_of[r["username"]], mid_of[r["title"]], r["score"], r["comment"],
          r["created_at"]) for r in ratings],
    )

    # ---- 第 11 步：打印数据报告（验证数据分布是否符合预期）----
    report = []
    for label, sql in [
        ("电影", "SELECT COUNT(*) FROM movie"),
        ("用户", "SELECT COUNT(*) FROM `user`"),
        ("影城", "SELECT COUNT(*) FROM cinema"),
        ("影厅", "SELECT COUNT(*) FROM room"),
        ("场次", "SELECT COUNT(*) FROM screening"),
        ("拼片房间", "SELECT COUNT(*) FROM party"),
        ("预约", "SELECT COUNT(*) FROM reservation"),
        ("座位", "SELECT COUNT(*) FROM seat"),
        ("评分", "SELECT COUNT(*) FROM rating"),
    ]:
        cur.execute(sql)
        report.append(f"{label} {cur.fetchone()[0]}")
    print("[seed] 完成！" + " | ".join(report))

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
