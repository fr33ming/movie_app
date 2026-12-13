# -*- coding: utf-8 -*-
"""
app.py —— 电影预约平台·后端服务（Flask）
================================================
整个后端就是一个 Flask 应用，对外提供 HTTP 接口（REST 风格），
前端页面通过 fetch 调用这些接口完成登录、浏览、预约、评分、看统计、拿推荐。

接口总览（前缀统一为 /api）：
  认证模块  POST /auth/register        注册
            POST /auth/login           登录（返回 token）
            GET  /auth/me              查当前登录用户
  电影模块  GET  /movies               电影列表（搜索/筛选/排序/分页）
            GET  /movies/<id>          电影详情（含评分列表）
            POST /movies               新增电影        （管理员）
            PUT  /movies/<id>          修改电影        （管理员）
            DELETE /movies/<id>        删除电影        （管理员）
            GET  /meta/genres          所有类型（给筛选下拉框用）
  预约模块  POST /reservations         创建预约
            GET  /reservations/my      我的预约
            PUT  /reservations/<id>/cancel    取消预约
            GET  /qrcode               生成邀请链接对应的二维码 SVG
  评分模块  POST /ratings              打分/修改评分（一人一片一条，重复提交=修改）
  统计模块  GET  /stats/overview       总览指标
            GET  /stats/hot            热度榜（预约量+评分加权）
            GET  /stats/genre          类型分布
            GET  /stats/trend          近 N 天预约趋势
            GET  /stats/users          用户活跃榜（管理员）
  推荐模块  GET  /recommend            个性化推荐（需登录）

启动方式：
    python app.py            # 监听 http://127.0.0.1:5000
接口自测：
    浏览器打开 http://127.0.0.1:5000/docs 说明页 / 用 curl 调接口
"""

# ============================================================
# 【区域一】导入依赖与全局配置
# ============================================================
import base64
import functools
import hashlib
import io
import re
import secrets
import threading
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal

import pymysql
import pymysql.cursors
from flask import Flask, Response, g, jsonify, request
from flask.json.provider import DefaultJSONProvider
from flask_cors import CORS  # 跨域支持：前端(5173端口)和后端(5000端口)不同源，必须放行

from db import DB_NAME, get_conn, hash_password

app = Flask(__name__)

# 允许所有来源跨域访问（课程项目从简；生产环境应限制为前端域名）
CORS(app, supports_credentials=True)

# 密码摘要的盐值必须与 db.py 中一致
import db as _db
PWD_SALT = _db.PWD_SALT

# token 签名密钥：用来验证 token 没有被伪造（课程项目写死；生产环境放环境变量）
TOKEN_SECRET = "movie-app-token-secret-2024"

# ============================================================
# 【区域二】JSON 序列化配置
# ============================================================
# MySQL 查出来的日期是 datetime/date 对象、金额是 Decimal 对象，
# Flask 默认不会把它们转成 JSON，这里统一定制转换规则：
#   datetime -> "2024-06-01 18:30"   date -> "2024-06-01"   Decimal -> float
class AppJSONProvider(DefaultJSONProvider):
    ensure_ascii = False  # 中文直接输出，而不是转成 \uXXXX

    @staticmethod
    def default(obj):
        if isinstance(obj, datetime):
            return obj.strftime("%Y-%m-%d %H:%M")
        if isinstance(obj, date):
            return obj.strftime("%Y-%m-%d")
        if isinstance(obj, Decimal):
            return float(obj)
        raise TypeError(f"无法序列化的类型: {type(obj)}")


app.json = AppJSONProvider(app)


# ============================================================
# 【区域三】数据库访问小工具
# ============================================================
def _row_clean(row):
    """
    行数据清洗：把 MySQL 返回的 Decimal 统一转成 float。
    原因：DECIMAL 类型的字段（如票价、均分）不能直接与 int/float 运算，
          统一在查询出口处转换，后面所有接口的数学计算就都不用操心了。
    """
    for k, v in row.items():
        if isinstance(v, Decimal):
            row[k] = float(v)
    return row


def query(sql, args=None, one=False):
    """执行 SELECT：返回字典列表；one=True 时只返回第一条（没有则 None）。"""
    conn = get_conn()
    try:
        # DictCursor 让每行结果直接是 {列名: 值} 的字典，免去手动转字典
        with conn.cursor(pymysql.cursors.DictCursor) as cur:
            cur.execute(sql, args or ())
            rows = [_row_clean(r) for r in cur.fetchall()]
    finally:
        conn.close()
    return (rows[0] if rows else None) if one else rows


def execute(sql, args=None):
    """执行 INSERT/UPDATE/DELETE：返回受影响的行数与自增主键。"""
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, args or ())
            affected, last_id = cur.rowcount, cur.lastrowid
        conn.commit()  # 非查询语句必须 commit 才会真正落库
        return affected, last_id
    finally:
        conn.close()


def transaction(fn):
    """
    事务包装：把多条 SQL 放进同一个连接、同一个事务里执行。
    fn(cur) 全部成功才 commit；任意一步抛异常则整体回滚。
    拼片加入靠它保证"防超卖 UPDATE + 插预约记录"要么都成、要么都不成。
    """
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            result = fn(cur)
        conn.commit()
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ok(data=None, message="ok"):
    """统一成功响应格式：{code:0, message, data}。前端只看 code 是否为 0。"""
    return jsonify({"code": 0, "message": message, "data": data})


def fail(message, status=400):
    """统一失败响应：HTTP 状态码 + {code:非0, message}。"""
    return jsonify({"code": status, "message": message, "data": None}), status


# ============================================================
# 【区域四】登录认证（简化版 token 方案）
# ============================================================
# 设计思路（课程级实现，不引入 JWT 库）：
#   token = base64("用户ID|用户名") + "." + sha256(载荷+密钥) 前 16 位
#   服务端收到 token 后重新算一遍签名比对，对得上就认为合法。
#   想伪造 token 必须知道 TOKEN_SECRET，所以攻击者无法冒充别人。
#   生产环境建议换成标准 JWT（pyjwt），思路完全相同。

def make_token(user_id: int, username: str) -> str:
    """登录成功后签发 token。"""
    payload = f"{user_id}|{username}"
    b64 = base64.urlsafe_b64encode(payload.encode("utf-8")).decode()  # 载荷可逆编码
    sig = hashlib.sha256((payload + TOKEN_SECRET).encode()).hexdigest()[:16]  # 签名防篡改
    return f"{b64}.{sig}"


def parse_token(token: str):
    """校验 token，合法则返回 {'id':..,'username':..}，否则 None。"""
    try:
        b64, sig = token.split(".")
        payload = base64.urlsafe_b64decode(b64).decode("utf-8")
        expect = hashlib.sha256((payload + TOKEN_SECRET).encode()).hexdigest()[:16]
        if sig != expect:  # 签名对不上 → 被篡改
            return None
        user_id, username = payload.split("|")
        return {"id": int(user_id), "username": username}
    except Exception:
        return None


def current_user():
    """
    从请求头 Authorization: Bearer <token> 里解析出当前用户。
    返回完整用户信息（含角色）；未登录或 token 无效返回 None。
    """
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    identity = parse_token(auth[7:])
    if not identity:
        return None
    return query("SELECT id, username, nickname, role FROM `user` WHERE id=%s",
                 (identity["id"],), one=True)


def require_auth(fn):
    """登录保护装饰器：没登录直接返回 401，登录了就把用户挂到 g.user 上。"""
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            return fail("未登录或登录已过期", 401)
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


# ---- 并发守卫：每个用户一把锁，防止同一用户并发重复提交预约 ----
# 全局锁只保护"取用户锁"这一瞬间，真正排队的是各自用户的锁，互不阻塞。
_user_locks = defaultdict(threading.Lock)
_locks_guard = threading.Lock()


def _user_lock(user_id):
    with _locks_guard:
        return _user_locks[user_id]


def require_admin(fn):
    """管理员保护装饰器：先走登录校验，再校验角色必须是 admin。"""
    @require_auth
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        if g.user["role"] != "admin":
            return fail("需要管理员权限", 403)
        return fn(*args, **kwargs)
    return wrapper


# ============================================================
# 【区域五】认证接口
# ============================================================
@app.post("/api/auth/register")
def register():
    """注册：校验用户名格式 → 查重 → 存入用户表（密码只存摘要）。"""
    body = request.get_json(silent=True) or {}
    username = (body.get("username") or "").strip()
    password = body.get("password") or ""
    nickname = (body.get("nickname") or username).strip()

    # ---- 参数校验：后端永远不能相信前端传来的数据 ----
    if not re.fullmatch(r"[A-Za-z0-9_]{3,20}", username):
        return fail("用户名需为 3~20 位字母/数字/下划线")
    if len(password) < 6:
        return fail("密码至少 6 位")
    if query("SELECT id FROM `user` WHERE username=%s", (username,), one=True):
        return fail("用户名已被注册")

    _, new_id = execute(
        "INSERT INTO `user` (username, password_hash, nickname) VALUES (%s,%s,%s)",
        (username, hash_password(password), nickname),
    )
    # 注册成功即视为登录成功，直接发 token，前端少跳一次登录页
    user = {"id": new_id, "username": username, "nickname": nickname, "role": "user"}
    return ok({"token": make_token(new_id, username), "user": user}, "注册成功")


@app.post("/api/auth/login")
def login():
    """登录：按用户名查摘要 → 比对 → 发 token。"""
    body = request.get_json(silent=True) or {}
    username = (body.get("username") or "").strip()
    password = body.get("password") or ""

    row = query("SELECT * FROM `user` WHERE username=%s", (username,), one=True)
    # 三个条件都过才算登录成功：用户存在 + 摘要一致
    if not row or row["password_hash"] != hash_password(password):
        return fail("用户名或密码错误")

    user = {"id": row["id"], "username": row["username"],
            "nickname": row["nickname"], "role": row["role"]}
    return ok({"token": make_token(row["id"], row["username"]), "user": user}, "登录成功")


@app.get("/api/auth/me")
@require_auth
def me():
    """前端刷新页面时用它恢复登录状态。"""
    return ok(g.user)


# ============================================================
# 【区域六】电影接口（含管理员增删改）
# ============================================================
# 热度分公式（0~100，写在这便于前后端口径统一）：
#   hot_score = 预约量 / 全站最高预约量 × 60  +  平均评分 / 10 × 40
#             （预约热度占 60%，口碑占 40%）
def hot_score_sql():
    """返回一段可复用的 SQL 表达式，给列表/详情/榜单统一计算热度分。"""
    max_res = query("SELECT GREATEST(MAX(res_count),1) AS m FROM v_movie_stats", one=True)["m"]
    return f"ROUND(res_count / {max_res} * 60 + avg_score / 10 * 40, 1)"


@app.get("/api/movies")
def movies_list():
    """
    电影列表：支持 关键词搜索 / 类型筛选 / 四种排序 / 分页。
    数据直接查统计视图 v_movie_stats —— 每部电影自带预约量、平均分、票房，
    一条 SQL 就把列表卡片需要的所有信息查齐。
    """
    search = (request.args.get("search") or "").strip()
    genre = (request.args.get("genre") or "").strip()
    sort = request.args.get("sort") or "hot"
    page = max(1, int(request.args.get("page", 1)))
    page_size = min(24, max(1, int(request.args.get("page_size", 12))))

    # ---- 动态拼接 WHERE：参数化占位符，绝不字符串拼值（防 SQL 注入）----
    where = ["1=1"]
    args = []
    if search:
        where.append("(title LIKE %s OR director LIKE %s)")
        args += [f"%{search}%", f"%{search}%"]
    if genre and genre != "全部":
        where.append("genre = %s")
        args.append(genre)
    where_sql = " AND ".join(where)

    # ---- 动态选择排序字段（白名单映射，同样防注入）----
    hs = hot_score_sql()
    order_map = {
        "hot":    f"{hs} DESC",                    # 综合热度从高到低
        "score":  "avg_score DESC, rating_count DESC",  # 评分最高
        "newest": "release_date DESC",             # 最近上映
        "price":  "price ASC",                     # 票价最低
    }
    order_sql = order_map.get(sort, order_map["hot"])

    # ---- 总数（给前端分页器）+ 当前页数据（LIMIT/OFFSET 分页）----
    total = query(f"SELECT COUNT(*) AS c FROM v_movie_stats WHERE {where_sql}",
                  args, one=True)["c"]
    sql = (f"SELECT id, title, genre, duration, release_date, price, director,"
           f" description, poster_color, res_count, avg_score, rating_count, revenue,"
           f" {hs} AS hot_score "
           f"FROM v_movie_stats WHERE {where_sql} ORDER BY {order_sql} "
           f"LIMIT %s OFFSET %s")
    items = query(sql, args + [page_size, (page - 1) * page_size])
    return ok({"total": total, "page": page, "page_size": page_size, "items": items})


@app.get("/api/movies/<int:mid>")
def movie_detail(mid):
    """电影详情：视图查基本信息 + 子查询查评分列表（带用户昵称）。"""
    movie = query(f"SELECT id, title, genre, duration, release_date, price, director,"
                  f" description, poster_color, res_count, avg_score, rating_count,"
                  f" revenue, {hot_score_sql()} AS hot_score "
                  f"FROM v_movie_stats WHERE id=%s", (mid,), one=True)
    if not movie:
        return fail("电影不存在", 404)

    ratings = query(
        """SELECT rt.id, rt.score, rt.comment, rt.created_at,
                  u.nickname, u.username
           FROM rating rt JOIN `user` u ON u.id = rt.user_id
           WHERE rt.movie_id = %s ORDER BY rt.created_at DESC LIMIT 50""", (mid,))
    movie["ratings"] = ratings
    return ok(movie)


@app.get("/api/movies/<int:mid>/poster")
def movie_poster(mid):
    """海报图片：从 movie.poster 字段读出二进制直接当图片响应。
    没有海报时返回 204，前端收到后回退到 poster_color 纯色底。"""
    row = query("SELECT poster FROM movie WHERE id=%s", (mid,), one=True)
    if not row or not row["poster"]:
        return Response(status=204)
    return Response(row["poster"], mimetype="image/png",
                    headers={"Cache-Control": "max-age=86400"})


@app.get("/api/meta/genres")
def meta_genres():
    """给前端筛选栏的类型下拉框：SELECT DISTINCT 后排序。"""
    rows = query("SELECT DISTINCT genre FROM movie ORDER BY genre")
    return ok(["全部"] + [r["genre"] for r in rows])


# -------- 管理员：电影增删改 --------
@app.post("/api/movies")
@require_admin
def movie_create():
    """新增电影：校验必填项后 INSERT。release_date 允许为空（未定档）。"""
    body = request.get_json(silent=True) or {}
    title = (body.get("title") or "").strip()
    genre = (body.get("genre") or "").strip()
    if not title or not genre:
        return fail("片名和类型为必填项")
    try:
        price = round(float(body.get("price") or 0), 2)
        duration = int(body.get("duration") or 120)
        assert 0 <= price <= 999 and 30 <= duration <= 300
    except (ValueError, AssertionError):
        return fail("票价/片长格式不正确")

    release = body.get("release_date") or None  # 空字符串统一为 NULL
    _, new_id = execute(
        """INSERT INTO movie (title, genre, duration, release_date, price,
             director, description, poster_color)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
        (title, genre, duration, release, price,
         (body.get("director") or "").strip(), (body.get("description") or "").strip(),
         body.get("poster_color") or "#312e81"))
    return ok({"id": new_id}, "新增成功")


@app.put("/api/movies/<int:mid>")
@require_admin
def movie_update(mid):
    """修改电影：UPDATE 指定字段，先确认电影存在。"""
    if not query("SELECT id FROM movie WHERE id=%s", (mid,), one=True):
        return fail("电影不存在", 404)
    body = request.get_json(silent=True) or {}
    try:
        price = round(float(body.get("price") or 0), 2)
        duration = int(body.get("duration") or 120)
        assert 0 <= price <= 999 and 30 <= duration <= 300
    except (ValueError, AssertionError):
        return fail("票价/片长格式不正确")
    execute(
        """UPDATE movie SET title=%s, genre=%s, duration=%s, release_date=%s,
             price=%s, director=%s, description=%s, poster_color=%s WHERE id=%s""",
        ((body.get("title") or "").strip(), (body.get("genre") or "").strip(),
         duration, body.get("release_date") or None, price,
         (body.get("director") or "").strip(), (body.get("description") or "").strip(),
         body.get("poster_color") or "#312e81", mid))
    return ok(message="修改成功")


@app.delete("/api/movies/<int:mid>")
@require_admin
def movie_delete(mid):
    """删除电影：外键 ON DELETE CASCADE 会连带删掉它的预约和评分记录。"""
    affected, _ = execute("DELETE FROM movie WHERE id=%s", (mid,))
    if not affected:
        return fail("电影不存在", 404)
    return ok(message="删除成功（关联的预约与评分已级联删除）")


# ============================================================
# 【区域七】预约接口
# ============================================================
@app.post("/api/reservations")
@require_auth
def reservation_create():
    """
    创建预约（单独购票，不拼片）：核心业务规则 ——
      1) 场次必须存在且是将来的；2) 票数 >= 1（余座由防超卖 UPDATE 兜底）；3) 总价由【后端】用票价算出；
      4) 防超卖：带条件的 UPDATE（余座 >= 票数才更新），受影响行数=0 说明被人抢先了。
    """
    body = request.get_json(silent=True) or {}

    scre = _get_screening(body.get("screening_id"))
    if not scre:
        return fail("场次不存在", 404)
    if scre["start_time"] <= datetime.now():
        return fail("预约场次必须是将来的时间")
    if scre["seats_left"] < 1:
        return fail("该场次已满座")
    room_max = scre["room_max"] or scre["seats_total"]  # 房间人数上限，0=不限

    # 并发守卫：同一用户的并发请求在这里排队，杜绝双击产生的重复预约
    # seat_ids：本次新选的座；drop_seat_ids：退选的已购旧座；两者都空则什么都不做
    try:
        seat_ids = [int(x) for x in (body.get("seat_ids") or [])]
        assert len(set(seat_ids)) == len(seat_ids)
    except (ValueError, TypeError, AssertionError):
        return fail("所选座位重复")
    try:
        drop_ids = sorted({int(x) for x in (body.get("drop_seat_ids") or [])})
    except (ValueError, TypeError):
        return fail("退选座位格式不正确")
    if not seat_ids and not drop_ids:
        return fail("请选择座位")
    # 人数上限按新选座校验（并入时的总量校验在改座接口里）
    if len(seat_ids) > room_max:
        return fail(f"该场次房间最多 {room_max} 人")

    with _user_lock(g.user["id"]):
        # 同一场次已有未入团的票就直接并进去，不另开新单（自动合并）；
        # 票数/金额一律由 新选座 + 退选座 推导，不信任前端传的座位数
        total_price = round(scre["price"] * len(seat_ids), 2)  # 新购部分的金额

        def _book(cur):
            # 防超卖的关键：把"座位还是空"写进 UPDATE 的 WHERE，由数据库原子判定；
            # 影响行数 < 选中数 = 有座位被人抢先，整体回滚
            if seat_ids:
                fmt = ",".join(["%s"] * len(seat_ids))
                cur.execute(
                    f"""UPDATE seat SET status='售' WHERE screening_id=%s
                        AND id IN ({fmt}) AND status='空'""",
                    (scre["id"], *seat_ids))
                if cur.rowcount != len(seat_ids):
                    raise RuntimeError("所选座位已被占用，请重新选座")
                cur.execute(
                    """UPDATE screening SET seats_booked = seats_booked + %s
                       WHERE id = %s AND seats_total - seats_booked >= %s""",
                    (len(seat_ids), scre["id"], len(seat_ids)))
                if cur.rowcount == 0:
                    raise RuntimeError("该场次余座不足")
            cur.execute(
                """SELECT id, seats, total_price FROM reservation
                   WHERE user_id=%s AND screening_id=%s AND party_id IS NULL
                     AND status='已预约' ORDER BY id LIMIT 1 FOR UPDATE""",
                (g.user["id"], scre["id"]))
            old = cur.fetchone()
            if old:
                # 已有未入团的票：先退选（校验/释放/扣减），再挂新座并入，
                # 票数金额按 新买 - 退选 差额累加；退光且没新座 = 整单取消
                res_id, old_seats, old_price = old
                added = len(seat_ids)
                dropped = 0
                if drop_ids:
                    dfmt = ",".join(["%s"] * len(drop_ids))
                    cur.execute(
                        f"""SELECT COUNT(*) FROM seat
                            WHERE id IN ({dfmt}) AND reservation_id=%s""",
                        (*drop_ids, res_id))
                    if cur.fetchone()[0] != len(drop_ids):
                        raise RuntimeError("退选的座位不属于你的订单")
                    cur.execute(
                        f"UPDATE seat SET status='空', reservation_id=NULL "
                        f"WHERE id IN ({dfmt})", tuple(drop_ids))
                    cur.execute(
                        """UPDATE screening SET seats_booked = seats_booked - %s
                           WHERE id = %s""", (len(drop_ids), scre["id"]))
                    dropped = len(drop_ids)
                if old_seats - dropped + added == 0:
                    cur.execute("UPDATE reservation SET status='已取消' WHERE id=%s",
                                (res_id,))
                    return None, False
                if seat_ids:
                    fmt = ",".join(["%s"] * len(seat_ids))
                    cur.execute(f"UPDATE seat SET reservation_id=%s "
                                f"WHERE screening_id=%s AND id IN ({fmt})",
                                (res_id, scre["id"], *seat_ids))
                cur.execute("""UPDATE reservation
                               SET seats=seats+%s, total_price=total_price+%s
                               WHERE id=%s""",
                            (added - dropped,
                             round(float(old_price) * (added - dropped) / old_seats
                                   + total_price, 2),
                            res_id))
                return res_id, True
            cur.execute(
                """INSERT INTO reservation (user_id, movie_id, screening_id, party_id,
                                            show_time, seats, total_price, status)
                   VALUES (%s,%s,%s,NULL,%s,%s,%s,'已预约')""",
                (g.user["id"], scre["movie_id"], scre["id"],
                 scre["start_time"], len(seat_ids), total_price))
            res_id = cur.lastrowid
            # 把锁住的座位挂到预约上（取消/改人数时按预约ID释放）
            if seat_ids:
                fmt = ",".join(["%s"] * len(seat_ids))
                cur.execute(f"UPDATE seat SET reservation_id=%s "
                            f"WHERE screening_id=%s AND id IN ({fmt})",
                            (res_id, scre["id"], *seat_ids))
            return res_id, False

        try:
            res_id, merged = transaction(_book)
        except RuntimeError as e:
            return fail(str(e))
    if res_id is None:
        return ok({"id": None, "total_price": 0}, "已退选并取消订单")
    if merged:
        return ok({"id": res_id, "total_price": total_price}, "已并入同场次的已有订单")
    return ok({"id": res_id, "total_price": total_price}, "预约成功")


@app.get("/api/reservations/my")
@require_auth
def reservation_my():
    """我的预约：带出片名/影城/影厅/房间信息，按场次倒序（最近的在最上面）。"""
    rows = query(
        """SELECT r.id, r.screening_id, r.party_id, r.show_time, r.seats,
                  r.total_price, r.status, r.created_at,
                  m.id AS movie_id, m.title, m.genre, m.poster_color, m.duration,
                  c.name AS cinema_name, rm.name AS room_name
           FROM reservation r
           JOIN movie m ON m.id = r.movie_id
           JOIN screening s ON s.id = r.screening_id
           JOIN room rm ON rm.id = s.room_id
           JOIN cinema c ON c.id = rm.cinema_id
           WHERE r.user_id = %s ORDER BY r.created_at DESC, r.id DESC""", (g.user["id"],))
    return ok(rows)


@app.put("/api/reservations/<int:res_id>/seats")
@require_auth
def reservation_update_seats(res_id):
    """
    修改预约人数/座位：
      改座：drop_seat_ids 释放旧座 + seat_ids 选新座（可换到别的座位）。
      减人：释放多余的座位（保留前排的）；加人：前端传新选的座位 id。
      减到 0 = 退房：预约置已取消，成员清空时房间自动删除。
      人数上限 room_max 校验不通过就整体回滚。
    """
    body = request.get_json(silent=True) or {}
    try:
        seats = int(body.get("seats") or 0)
        assert seats >= 0
    except (ValueError, AssertionError):
        return fail("人数格式不正确（0~N）")
    new_seat_ids = []   # 本次新选的座位 id（必须当前为空），事务里锁座用
    drop_seat_ids = []  # 本次要取消的旧座 id（必须属于本预约），事务里释放用
    if body.get("seat_ids"):
        try:
            new_seat_ids = [int(x) for x in body["seat_ids"]]
        except (ValueError, TypeError):
            return fail("座位格式不正确")
    if body.get("drop_seat_ids"):
        try:
            drop_seat_ids = [int(x) for x in body["drop_seat_ids"]]
        except (ValueError, TypeError):
            return fail("取消座位格式不正确")

    with _user_lock(g.user["id"]):
        res = query("SELECT * FROM reservation "
                    "WHERE id=%s AND user_id=%s AND status='已预约'",
                    (res_id, g.user["id"]), one=True)
        if not res:
            return fail("预约不存在或当前状态不可修改", 404)
        scre = _get_screening(res["screening_id"])
        if not scre or scre["start_time"] <= datetime.now():
            return fail("场次已开演，无法修改")
        room_max = scre["room_max"] or scre["seats_total"]  # 房间人数上限，0=不限

        def _update(cur):
            # 减到 0：等同取消预约（退座 + 成员检查），不走重新占座
            if seats == 0:
                cur.execute(
                    "UPDATE reservation SET status='已取消' WHERE id=%s", (res_id,))
                cur.execute(
                    "UPDATE screening SET seats_booked = seats_booked - %s WHERE id = %s",
                    (res["seats"], scre["id"]))
                if res["party_id"]:
                    cur.execute(
                        "SELECT COUNT(*) AS n FROM reservation "
                        "WHERE party_id=%s AND status<>'已取消'",
                        (res["party_id"],))
                    if cur.fetchone()[0] == 0:
                        cur.execute("DELETE FROM party WHERE id=%s", (res["party_id"],))
                return 0
            # 查我当前占的座位（按排号、座位号排序）
            cur.execute("SELECT id, row_no, col_no FROM seat "
                        "WHERE reservation_id=%s AND screening_id=%s "
                        "ORDER BY row_no, col_no", (res_id, scre["id"]))
            mine = cur.fetchall()
            mine_ids = {x[0] for x in mine}
            # drop_seat_ids：本次取消的旧座（必须属于本预约）
            drop_ids = [i for i in drop_seat_ids if i in mine_ids]
            # seat_ids：本次新选的座（不属于旧座的才算新座）
            add_ids = [i for i in new_seat_ids if i not in mine_ids]
            # 最终座位 = 旧座 - 取消 + 新选；seats 参数必须与之一致
            final_seats = len(mine) - len(drop_ids) + len(add_ids)
            if final_seats != seats:
                raise RuntimeError(f"座位数与人数不符（应为 {len(mine) - len(drop_ids)}"
                                   f"~{len(mine) - len(drop_ids) + len(add_ids)} 座）")
            if add_ids:
                # 新座位必须属于本场次且当前为空
                fmt = ",".join(["%s"] * len(add_ids))
                cur.execute(
                    f"UPDATE seat SET status='售' WHERE screening_id=%s "
                    f"AND id IN ({fmt}) AND status='空'",
                    (scre["id"], *add_ids))
                if cur.rowcount != len(add_ids):
                    raise RuntimeError("所选座位已被占用，请重新选座")
            if drop_ids:
                dfmt = ",".join(["%s"] * len(drop_ids))
                cur.execute(
                    f"UPDATE seat SET status='空', reservation_id=NULL "
                    f"WHERE id IN ({dfmt})",
                    tuple(drop_ids))
            keep = [x for x in mine if x[0] not in set(drop_ids)]
            # 防超卖兑底：占座总数不得超过影厅座位数
            cur.execute(
                """UPDATE screening SET seats_booked = seats_booked + %s
                   WHERE id = %s AND seats_booked + %s <= seats_total""",
                (len(add_ids), scre["id"], len(add_ids)))
            if cur.rowcount == 0 and add_ids:
                raise RuntimeError("余座不足，无法加座")
            # 把保留 + 新选的座位全部挂到本预约上
            final_ids = [x[0] for x in keep] + add_ids
            fmt = ",".join(["%s"] * len(final_ids))
            cur.execute(f"UPDATE seat SET reservation_id=%s WHERE id IN ({fmt})",
                        (res_id, *final_ids))
            cur.execute("SELECT price FROM movie WHERE id=%s", (scre["movie_id"],))
            price = cur.fetchone()[0]
            total = round(float(price) * seats, 2)
            cur.execute("UPDATE reservation SET seats=%s, total_price=%s WHERE id=%s",
                        (seats, total, res_id))
            # 人数上限：本场次有效占座总数不得超过 room_max
            cur.execute(
                "SELECT COALESCE(SUM(seats),0) FROM reservation "
                "WHERE screening_id=%s AND status<>'已取消'", (scre["id"],))
            if cur.fetchone()[0] > room_max:
                raise RuntimeError(f"房间人数已达上限（最多 {room_max} 人）")
            return total

        try:
            total = transaction(_update)
        except RuntimeError as e:
            return fail(str(e))
    if seats == 0:
        return ok({"total_price": 0}, "已退房")
    return ok({"total_price": total}, "人数已修改")


@app.put("/api/reservations/<int:res_id>/cancel")
@require_auth
def reservation_cancel(res_id):
    """取消预约：只允许取消自己名下、状态为"已预约"的记录。"""
    with _user_lock(g.user["id"]):
        res = query("SELECT * FROM reservation "
                    "WHERE id=%s AND user_id=%s AND status='已预约'",
                    (res_id, g.user["id"]), one=True)
        if not res:
            return fail("预约不存在或当前状态不可取消", 404)
        scre = _get_screening(res["screening_id"])
        if scre and scre["start_time"] <= datetime.now():
            return fail("场次已开演，无法取消")

        def _cancel(cur):
            # 先按新状态查有效成员数，再置取消；成员清空才删房间。
            # 与"退房同时有人加入"的竞态：取消的 UPDATE 会锁住本预约行，
            # 并发的加入/购票在事务里要读这张表（room_max 统计）会被挡住，
            # 排在后面——它们看到的是已取消状态，不会把刚要删的房间算进去。
            cur.execute(
                "UPDATE reservation SET status='已取消' "
                "WHERE id=%s AND user_id=%s AND status='已预约'",
                (res_id, g.user["id"]))
            if cur.rowcount == 0:
                raise RuntimeError("gone")
            if scre:
                # 释放本预约占的座位（旧数据可能没挂预约ID，按排/座号兑底）
                cur.execute("UPDATE seat SET status='空', reservation_id=NULL "
                            "WHERE reservation_id=%s", (res_id,))
                cur.execute(
                    "UPDATE screening SET seats_booked = seats_booked - %s WHERE id = %s",
                    (res["seats"], scre["id"]))
            if res["party_id"]:
                cur.execute(
                    "SELECT COUNT(*) AS n FROM reservation "
                    "WHERE party_id=%s AND status<>'已取消'",
                    (res["party_id"],))
                if cur.fetchone()[0] == 0:
                    cur.execute("DELETE FROM party WHERE id=%s", (res["party_id"],))

        try:
            transaction(_cancel)
        except RuntimeError:
            return fail("预约不存在或当前状态不可取消", 404)
    return ok(message="已取消预约")


# ============================================================
# 【区域八】评分接口
# ============================================================
@app.post("/api/ratings")
@require_auth
def rating_upsert():
    """
    打分（1~10 分）+ 短评。
    数据库有 UNIQUE(user_id, movie_id) 联合唯一约束，配合
    INSERT ... ON DUPLICATE KEY UPDATE 实现"首次打分插入、再次提交变修改"，
    一条 SQL 同时完成两种语义（upsert）。
    """
    body = request.get_json(silent=True) or {}
    try:
        score = int(body.get("score"))
        assert 1 <= score <= 10
    except (ValueError, TypeError, AssertionError):
        return fail("评分必须是 1~10 的整数")
    comment = (body.get("comment") or "").strip()[:500]
    movie_id = body.get("movie_id")
    if not query("SELECT id FROM movie WHERE id=%s", (movie_id,), one=True):
        return fail("电影不存在", 404)

    execute(
        """INSERT INTO rating (user_id, movie_id, score, comment)
           VALUES (%s,%s,%s,%s)
           ON DUPLICATE KEY UPDATE score = VALUES(score), comment = VALUES(comment)""",
        (g.user["id"], movie_id, score, comment))
    return ok(message="评分成功")


# ============================================================
# 【区域九】统计接口（热度分析）
# ============================================================
@app.get("/api/stats/overview")
def stats_overview():
    """总览：几张卡片上的大数字，COUNT/SUM/AVG 聚合函数一次查完。"""
    row = query(
        """SELECT
             (SELECT COUNT(*) FROM movie)                          AS movie_count,
             (SELECT COUNT(*) FROM `user`)                         AS user_count,
             (SELECT COUNT(*) FROM reservation WHERE status<>'已取消') AS res_count,
             (SELECT COUNT(*) FROM rating)                         AS rating_count,
             (SELECT COALESCE(SUM(total_price),0) FROM reservation
                WHERE status<>'已取消')                            AS total_revenue,
             (SELECT COALESCE(AVG(score),0) FROM rating)           AS avg_score""",
        one=True)
    row["avg_score"] = round(row["avg_score"], 1)
    return ok(row)


@app.get("/api/stats/hot")
def stats_hot():
    """
    热度榜：按 hot_score（预约量60% + 口碑40%）排序，
    同时返回预约量、平均分、票房，供前端表格和柱状图使用。
    """
    limit = min(40, max(1, int(request.args.get("limit", 10))))
    hs = hot_score_sql()
    rows = query(
        f"""SELECT id, title, genre, poster_color, res_count, avg_score,
                   rating_count, revenue, {hs} AS hot_score
            FROM v_movie_stats ORDER BY hot_score DESC LIMIT %s""", (limit,))
    return ok(rows)


@app.get("/api/stats/genre")
def stats_genre():
    """类型分布：对统计视图按 genre GROUP BY，得到各类型的片量/预约量/口碑/票房。"""
    rows = query(
        """SELECT genre, COUNT(*) AS movie_count, SUM(res_count) AS res_count,
                  ROUND(AVG(avg_score),1) AS avg_score, SUM(revenue) AS revenue
           FROM v_movie_stats GROUP BY genre ORDER BY res_count DESC""")
    return ok(rows)


@app.get("/api/stats/trend")
def stats_trend():
    """
    近 N 天预约趋势（默认 30 天）。
    难点：没预约的日期也要出现在折线图上（否则图会"缺牙"）。
    解法：WITH RECURSIVE 先造出连续日期序列，再 LEFT JOIN 预约表按天聚合，
          没数据的日期补 0。这是 MySQL 8 的递归 CTE 语法。
    """
    days = min(90, max(7, int(request.args.get("days", 30))))
    rows = query(
        """WITH RECURSIVE dates AS (
               SELECT DATE_SUB(CURDATE(), INTERVAL %s DAY) AS d
               UNION ALL
               SELECT DATE_ADD(d, INTERVAL 1 DAY) FROM dates WHERE d < CURDATE()
           )
           SELECT DATE_FORMAT(d, '%%m-%%d') AS day,
                  COALESCE(COUNT(r.id), 0)  AS count,
                  COALESCE(SUM(r.total_price), 0) AS revenue
           FROM dates
           LEFT JOIN reservation r
             ON DATE(r.created_at) = d AND r.status <> '已取消'
           GROUP BY d ORDER BY d""", (days - 1,))
    return ok(rows)


@app.get("/api/stats/users")
@require_admin
def stats_users():
    """用户活跃榜（管理员可见）：LEFT JOIN 统计每人的预约量与消费额。"""
    rows = query(
        """SELECT u.id, u.username, u.nickname, u.role, u.created_at,
                  COUNT(r.id) AS res_count,
                  COALESCE(SUM(r.total_price),0) AS total_spend
           FROM `user` u
           LEFT JOIN reservation r
             ON r.user_id = u.id AND r.status <> '已取消'
           GROUP BY u.id ORDER BY res_count DESC, total_spend DESC""")
    return ok(rows)


# ============================================================
# 【区域十】个性化推荐（简易内容推荐算法）
# ============================================================
@app.get("/api/recommend")
@require_auth
def recommend():
    """
    简易个性化推荐：完全基于该用户的 评分 + 预约 + 消费 三类行为数据。
    算法四步（纯 Python 实现，便于理解原理）：

      第 1 步  行为收集：拉出用户所有评分与有效预约记录；
      第 2 步  画像构建：把行为折算成"类型兴趣分"——
                 评分行为：score/10 × 3 分（越喜欢权重越高）
                 预约行为：已结束 +2 分（看完=强兴趣），已预约 +1 分
                 消费行为：每消费 50 元 +1 分（花得多=真爱）
               → 得到 {'科幻': 8.4, '动画': 5.1, ...} 的兴趣字典；
      第 3 步  候选筛选：排除已评分/已预约过的电影（推荐"新"内容）；
      第 4 步  打分排序：候选电影得分 = 类型兴趣分 + 全站均分/10 × 2（口碑加成）
               → 取 TopN，并换算成"匹配度百分比"返回。

      冷启动：新用户没有任何行为数据时，退化为"全站热门推荐"。
    """
    top_n = min(12, max(1, int(request.args.get("top", 8))))
    uid = g.user["id"]

    # ---------- 第 1 步：收集行为 ----------
    # 一次把"电影ID → 类型"的映射查好（40 部电影），后面就不用每条记录单独查库了
    genre_of = {m["id"]: m["genre"] for m in query("SELECT id, genre FROM movie")}
    rated_rows = query("SELECT movie_id, score FROM rating WHERE user_id=%s", (uid,))
    res_rows = query(
        "SELECT movie_id, status, total_price FROM reservation "
        "WHERE user_id=%s AND status<>'已取消'", (uid,))
    seen_movie_ids = {r["movie_id"] for r in rated_rows} | {r["movie_id"] for r in res_rows}

    # ---------- 第 2 步：构建类型兴趣画像 ----------
    genre_interest = {}
    for r in rated_rows:                      # 评分行为
        gname = genre_of.get(r["movie_id"])
        if gname:
            genre_interest[gname] = genre_interest.get(gname, 0) + r["score"] / 10 * 3
    for r in res_rows:                        # 预约行为 + 消费行为
        gname = genre_of.get(r["movie_id"])
        if gname:
            base = 2 if r["status"] == "已结束" else 1
            # 注意：MySQL 的 DECIMAL 字段返回 Decimal 类型，必须先转 float 才能与 int 相加
            genre_interest[gname] = genre_interest.get(gname, 0) \
                + base + float(r["total_price"]) / 50

    # ---------- 冷启动：无行为数据 → 全站热门兜底 ----------
    if not genre_interest:
        hs = hot_score_sql()
        rows = query(
            f"""SELECT id, title, genre, duration, poster_color, price, avg_score,
                       rating_count, res_count, {hs} AS hot_score
                FROM v_movie_stats ORDER BY hot_score DESC LIMIT %s""", (top_n,))
        for r in rows:
            r["match"] = 60
            r["reason"] = "全站热门影片，先从大家都在看的开始"
        return ok(rows)

    # ---------- 第 3 步：筛选候选电影（没看过的） ----------
    all_movies = query(f"""SELECT id, title, genre, duration, poster_color, price,
                                  avg_score, rating_count, res_count,
                                  {hot_score_sql()} AS hot_score
                           FROM v_movie_stats""")
    candidates = [m for m in all_movies if m["id"] not in seen_movie_ids]

    # ---------- 第 4 步：给候选电影打分并排序 ----------
    scored = []
    for m in candidates:
        # 类型兴趣分（该类型用户没接触过则为 0）+ 口碑加成
        s = genre_interest.get(m["genre"], 0) + (m["avg_score"] or 0) / 10 * 2
        m["_score"] = round(s, 2)
        scored.append(m)
    scored.sort(key=lambda x: x["_score"], reverse=True)
    top = scored[:top_n]

    # 换算匹配度：最高分者 100%，其余按比例缩到 40% 以上（视觉更好看）
    max_s = top[0]["_score"] if top and top[0]["_score"] > 0 else 1
    for m in top:
        m["match"] = int(40 + 60 * m["_score"] / max_s)
        # 推荐理由：找出用户最感兴趣的 1~2 个类型
        fav = sorted(genre_interest.items(), key=lambda kv: kv[1], reverse=True)[:2]
        if m["genre"] in [k for k, _ in fav]:
            m["reason"] = f"与你偏好的「{m['genre']}」类型高度匹配"
        else:
            m["reason"] = f"{m['genre']}片中的高口碑之作（均分 {m['avg_score']}）"
        del m["_score"]  # 内部字段不返回给前端
    return ok(top)


# ============================================================
# 【区域十一】影城/场次/拼片房间接口
# ============================================================
def _get_screening(screening_id):
    """查场次详情（带电影票价/片名、影城/影厅/房间人数上限），不存在返回 None。"""
    if screening_id is None:
        return None
    return query(
        """SELECT s.id, s.movie_id, s.start_time, s.seats_total, s.seats_booked,
                  s.room_max, s.seats_total - s.seats_booked AS seats_left,
                  m.title, m.price, m.poster_color,
                  c.name AS cinema_name, rm.name AS room_name
           FROM screening s
           JOIN movie m ON m.id = s.movie_id
           JOIN room rm ON rm.id = s.room_id
           JOIN cinema c ON c.id = rm.cinema_id
           WHERE s.id = %s""", (screening_id,), one=True)


@app.get("/api/cinemas")
def cinemas_list():
    """影城列表：带影厅数，给前端选场次时展示用。"""
    rows = query(
        """SELECT c.id, c.name, c.address, c.district, COUNT(rm.id) AS room_count
           FROM cinema c LEFT JOIN room rm ON rm.cinema_id = c.id
           GROUP BY c.id ORDER BY c.district, c.id""")
    return ok(rows)


@app.get("/api/screenings/<int:scre_id>/seats")
def screening_seats(scre_id):
    """
    场次的座位图：返回布局（rows 行 × cols 列）+ 每个座位的状态。
      - 前端按 cols 宽度逐行渲染，座位号跳号处即过道（col_no 在 seed 里跳过中间号）
      - status：空 / 售；mine=1 表示是当前用户自己买的座（改人数时高亮可释放）
    只返回未开演的场次；已开演/不存在的场次拒绝（选座购票只面向未来场次）。
    """
    scre = _get_screening(scre_id)
    if not scre:
        return fail("场次不存在", 404)
    if scre["start_time"] <= datetime.now():
        return fail("场次已开演，无法选座")
    rows = query(
        "SELECT row_no, col_no, status, reservation_id FROM seat "
        "WHERE screening_id=%s ORDER BY row_no, col_no", (scre_id,))
    me = current_user()   # 座位图未登录也能看（只是看不出哪些是自己买的）
    my_res_ids = {r["id"] for r in query(
        "SELECT id FROM reservation WHERE user_id=%s AND screening_id=%s "
        "AND status='已预约'", (me["id"], scre_id))} if me else set()
    # 拼片房间上下文（带 token 查询）：标出房间其他成员已选的座位，
    # 并带上队友昵称（前端 tooltip 展示"XX 已选"）
    token = (request.args.get("token") or "").strip().lower()
    party_by_res = {}
    if token:
        p = query("SELECT id FROM party WHERE token=%s", (token,), one=True)
        if p:
            party_by_res = {r["id"]: r["nickname"] for r in query(
                """SELECT r.id, u.nickname FROM reservation r
                   JOIN `user` u ON u.id = r.user_id
                   WHERE r.party_id=%s AND r.status='已预约'""", (p["id"],))}
    return ok({
        "screening_id": scre_id,
        "rows": max((r["row_no"] for r in rows), default=0),
        "cols": max((r["col_no"] for r in rows), default=0),
        "seats": [{"row": r["row_no"], "col": r["col_no"], "status": r["status"],
                   "mine": r["reservation_id"] in my_res_ids,
                   "party_by": party_by_res.get(r["reservation_id"]) if (
                       r["reservation_id"] in party_by_res
                       and r["reservation_id"] not in my_res_ids) else None}
                  for r in rows],
    })


@app.post("/api/screenings/<int:scre_id>/seat-ids")
def screening_seat_ids(scre_id):
    """把前端选中的 (row, col) 换成座位自增 id 列表（座位图接口不暴露 id）。
    只换 id 不锁座；真正的锁定在购票/改人数事务里带 status='空' 条件执行。"""
    body = request.get_json(silent=True) or {}
    try:
        picks = body.get("seats") or []
        assert isinstance(picks, list) and picks
    except (AssertionError, TypeError):
        return fail("选座列表格式不正确")
    ids = []
    for p in picks:
        row = query("SELECT id FROM seat WHERE screening_id=%s AND row_no=%s AND col_no=%s",
                    (scre_id, int(p["row"]), int(p["col"])), one=True)
        if not row:
            return fail("座位不存在，请刷新重试")
        ids.append(row["id"])
    return ok(ids)


@app.get("/api/screenings")
def screenings_list():
    """某部电影的未开演场次（可选按影城过滤），按开场时间正序。"""
    movie_id = request.args.get("movie_id")
    cinema_id = request.args.get("cinema_id")
    if not movie_id:
        return fail("缺少 movie_id 参数")
    where = ["s.start_time > NOW()", "s.movie_id = %s"]
    args = [movie_id]
    if cinema_id:
        where.append("rm.cinema_id = %s")
        args.append(cinema_id)
    rows = query(
        f"""SELECT s.id, s.movie_id, s.start_time, s.seats_total, s.seats_booked,
                   s.room_max, s.seats_total - s.seats_booked AS seats_left,
                   c.id AS cinema_id, c.name AS cinema_name, rm.name AS room_name
            FROM screening s
            JOIN room rm ON rm.id = s.room_id
            JOIN cinema c ON c.id = rm.cinema_id
            WHERE {' AND '.join(where)}
            ORDER BY s.start_time LIMIT 100""", args)
    return ok(rows)


def _gen_party_token():
    """32 位分享令牌：邀请链接的唯一标识；碰撞就重新生成（UNIQUE 约束兜底）。"""
    return secrets.token_hex(16)


@app.post("/api/party")
@require_auth
def party_create():
    """
    发起拼片：只开一个邀请入口（场次 + token），不占座不产生预约。
    成员必须先购票再“用票加入”（见 /party/join），第一个进来的人也不例外。
    """
    body = request.get_json(silent=True) or {}
    scre = _get_screening(body.get("screening_id"))
    if not scre:
        return fail("场次不存在", 404)
    if scre["start_time"] <= datetime.now():
        return fail("拼片场次必须是将来的时间")
    if scre["seats_left"] < 1:
        return fail("该场次已满座")
    room_max = scre["room_max"] or scre["seats_total"]  # 房间人数上限，0=不限
    if room_max < 1:
        return fail("该场次房间已满")

    with _user_lock(g.user["id"]):
        taken = query("SELECT COALESCE(SUM(r.seats),0) AS n FROM reservation r "
                      "WHERE r.screening_id=%s AND r.status<>'已取消'",
                      (scre["id"],), one=True)["n"]
        if taken >= room_max:
            return fail(f"该场次房间人数已达上限（最多 {room_max} 人）")

        token = _gen_party_token()
        for _ in range(10):  # 令牌碰撞重试
            if not query("SELECT id FROM party WHERE token=%s", (token,), one=True):
                break
            token = _gen_party_token()
        execute("INSERT INTO party (screening_id, token) VALUES (%s,%s)",
                (scre["id"], token))
        party_id = query("SELECT id FROM party WHERE token=%s", (token,), one=True)["id"]
    return ok({"party_id": party_id, "token": token}, "拼片房间已创建")


def _party_detail(party_id):
    """房间详情：房间信息 + 场次 + 成员列表（成员 = 挂在本房间的预约记录）。
    没有 status 字段：有效性实时由场次开演时间推导，由调用方补进返回值。"""
    party = query(
        "SELECT id, token, created_at, screening_id FROM party WHERE id = %s",
        (party_id,), one=True)
    if not party:
        return None
    party["screening"] = _get_screening(party["screening_id"])
    party["members"] = query(
        """SELECT r.id, r.seats, r.total_price, u.nickname, u.username
           FROM reservation r JOIN `user` u ON u.id = r.user_id
           WHERE r.party_id = %s AND r.status <> '已取消'
           ORDER BY r.id""", (party_id,))
    party["seats_booked"] = sum(m["seats"] for m in party["members"])
    return party


@app.get("/api/party/preview")
def party_preview():
    """
    凭房间码预览房间（SNS 分享落地页用）：未登录也能看。
    只展示影片/场次/成员概况，加入必须登录。
    """
    token = (request.args.get("token") or "").strip().lower()
    party = query("SELECT id FROM party WHERE token=%s", (token,), one=True)
    if not party:
        return fail("邀请链接无效或房间不存在", 404)
    detail = _party_detail(party["id"])
    detail["active"] = detail["screening"]["start_time"] > datetime.now()
    return ok(detail)


@app.get("/api/qrcode")
def qrcode_png():
    """把邀请链接转成二维码 SVG（qrcode 库，无额外系统依赖）。"""
    url = request.args.get("url") or ""
    if not url.startswith("http"):
        return fail("缺少合法的链接")
    import qrcode
    import qrcode.image.svg
    buf = io.BytesIO()
    qrcode.make(url, image_factory=qrcode.image.svg.SvgImage).save(buf)
    return Response(buf.getvalue(), mimetype="image/svg+xml",
                    headers={"Cache-Control": "max-age=86400"})


@app.post("/api/party/join")
@require_auth
def party_join():
    """
    凭房间码加入拼片。加入 = 转移：不新建预约、不动座位，
    把你在该场次的一张未挂房间的已预约记录 party_id 指向本房间。
    没票就先去买票（购票链路本身防超卖），这里只校验房间有效 + room_max。
    """
    body = request.get_json(silent=True) or {}
    token = (body.get("token") or "").strip().lower()

    with _user_lock(g.user["id"]):
        party = query("SELECT * FROM party WHERE token=%s", (token,), one=True)
        if not party:
            return fail("邀请链接无效或房间不存在", 404)
        scre = _get_screening(party["screening_id"])
        if scre["start_time"] <= datetime.now():
            return fail("场次已开演，无法加入")
        dup = query("SELECT id FROM reservation "
                    "WHERE party_id=%s AND user_id=%s AND status='已预约'",
                    (party["id"], g.user["id"]), one=True)
        if dup:
            return fail("你已经在这个房间里了")
        room_max = scre["room_max"] or scre["seats_total"]  # 房间人数上限，0=不限
        taken = query("SELECT COALESCE(SUM(seats),0) AS n FROM reservation "
                      "WHERE screening_id=%s AND status<>'已取消'",
                      (scre["id"],), one=True)["n"]
        if taken >= room_max:
            return fail(f"房间人数已达上限（最多 {room_max} 人）")

        # 找我在该场次未挂房间的票，把它们全部挂进本房间
        def _join(cur):
            cur.execute(
                """UPDATE reservation SET party_id=%s
                   WHERE user_id=%s AND screening_id=%s AND party_id IS NULL
                     AND status='已预约'""",
                (party["id"], g.user["id"], scre["id"]))
            if cur.rowcount == 0:
                raise RuntimeError("你先买一张该场次的票，再回来加入房间")
            return cur.rowcount

        try:
            moved = transaction(_join)
        except RuntimeError as e:
            return fail(str(e))
    return ok({"party_id": party["id"], "moved": moved}, "已加入拼片")


@app.get("/api/party/my")
@require_auth
def party_my():
    """我参与的拼片：我发起的 + 我加入的，只返回未来场次且预约未取消的。"""
    rows = query(
        """SELECT DISTINCT p.id, p.token, s.start_time,
                  m.title, c.name AS cinema_name, rm.name AS room_name
           FROM party p
           JOIN reservation r ON r.party_id = p.id AND r.user_id = %s
           JOIN screening s ON s.id = p.screening_id
           JOIN movie m ON m.id = s.movie_id
           JOIN room rm ON rm.id = s.room_id
           JOIN cinema c ON c.id = rm.cinema_id
           WHERE r.status = '已预约' AND s.start_time > NOW()
           ORDER BY s.start_time""", (g.user["id"], g.user["id"]))
    return ok(rows)


@app.get("/api/party/<int:party_id>")
@require_auth
def party_detail(party_id):
    """房间详情（登录后看）：开演后也能看，只是不能再加入。"""
    detail = _party_detail(party_id)
    if not detail:
        return fail("房间不存在", 404)
    detail["active"] = detail["screening"]["start_time"] > datetime.now()
    return ok(detail)


# ============================================================
# 【区域十二】全局异常兜底与启动入口
# ============================================================
@app.errorhandler(Exception)
def on_error(e):
    """任何接口抛出的未处理异常都兜到这里，返回 500 JSON（而不是 HTML 错误页）。"""
    import traceback
    traceback.print_exc()  # 控制台打印完整堆栈，方便调试
    return jsonify({"code": 500, "message": f"服务器内部错误: {e}", "data": None}), 500


if __name__ == "__main__":
    from db import init_db
    init_db()  # 启动前自动确保库表存在（没跑过 db.py 也能直接启动）
    # debug=True：代码改动自动重启 + 报错详情；生产环境必须关闭
    app.run(host="127.0.0.1", port=5000, debug=True)
