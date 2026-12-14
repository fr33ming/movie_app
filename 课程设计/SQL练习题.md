# SQL 查询练习题（基于 movie_db）

> 数据库：MySQL，库名 `movie_db`
> 涉及表：`user`、`movie`、`cinema`、`room`、`screening`、`party`、`reservation`、`rating`、`seat`，视图 `v_movie_stats`
> 难度：适中（基础查询 → 多表 JOIN → 聚合分组 → 子查询）

---

## 一、基础查询

### 1. 列出所有片长超过 120 分钟的电影，按片长从长到短排序，只显示片名、类型和片长。

**参考答案：**
```sql
SELECT title, genre, duration
FROM movie
WHERE duration > 120
ORDER BY duration DESC;
```

### 2. 查询"科幻"类型且票价低于 50 元的电影，显示片名、导演、票价。

**参考答案：**
```sql
SELECT title, director, price
FROM movie
WHERE genre = '科幻' AND price < 50;
```

### 3. 查询片名中包含"爱"两个字的所有电影（模糊匹配）。

**参考答案：**
```sql
SELECT id, title, genre
FROM movie
WHERE title LIKE '%爱%';
```

### 4. 查询 2024 年之后注册（created_at 在 2024-01-01 以后）的普通用户（role='user'），按注册时间倒序，只显示昵称和注册时间。

**参考答案：**
```sql
SELECT nickname, created_at
FROM `user`
WHERE created_at >= '2024-01-01' AND role = 'user'
ORDER BY created_at DESC;
```

---

## 二、多表 JOIN

### 5. 查询每场未来场次（start_time > 当前时间）的放映信息：电影片名、影厅名、所属影城名、开场时间，按开场时间排序。

**参考答案：**
```sql
SELECT m.title, rm.name AS room_name, c.name AS cinema_name, s.start_time
FROM screening s
JOIN movie  m  ON m.id  = s.movie_id
JOIN room   rm ON rm.id = s.room_id
JOIN cinema c  ON c.id  = rm.cinema_id
WHERE s.start_time > NOW()
ORDER BY s.start_time;
```

### 6. 查询用户"张三"（nickname = '张三'）的所有预约记录：片名、观影时间、票数、总价、预约状态。

**参考答案：**
```sql
SELECT m.title, r.show_time, r.seats, r.total_price, r.status
FROM reservation r
JOIN `user` u ON u.id = r.user_id
JOIN movie  m ON m.id = r.movie_id
WHERE u.nickname = '张三'
ORDER BY r.show_time DESC;
```

### 7. 查询"IMAX厅"里放映过的所有电影（去重），显示片名和类型。

**参考答案：**
```sql
SELECT DISTINCT m.title, m.genre
FROM screening s
JOIN room  rm ON rm.id = s.room_id
JOIN movie  m ON m.id  = s.movie_id
WHERE rm.name = 'IMAX厅';
```

### 8. 查询还没有任何预约记录（无人购票）的电影，显示片名和票价。

**参考答案：**
```sql
SELECT m.title, m.price
FROM movie m
LEFT JOIN reservation r ON r.movie_id = m.id
WHERE r.id IS NULL;
```

---

## 三、聚合与分组

### 9. 统计每部有效电影（有非取消预约的）的售票总数和总票房，只显示片名、票数、票房，按票房从高到低排序。

**参考答案：**
```sql
SELECT m.title, SUM(r.seats) AS total_seats, SUM(r.total_price) AS revenue
FROM reservation r
JOIN movie m ON m.id = r.movie_id
WHERE r.status <> '已取消'
GROUP BY m.id, m.title
ORDER BY revenue DESC;
```

### 10. 查询平均评分不低于 8 分的电影（只统计有评分的电影），显示片名、平均分、评分人数，按平均分降序。

**参考答案：**
```sql
SELECT m.title, AVG(rt.score) AS avg_score, COUNT(*) AS rating_count
FROM rating rt
JOIN movie m ON m.id = rt.movie_id
GROUP BY m.id, m.title
HAVING AVG(rt.score) >= 8
ORDER BY avg_score DESC;
```

### 11. 统计每个区域（district）的影城数量和这些影城下所有影厅的座位总数。

**参考答案：**
```sql
SELECT c.district, COUNT(DISTINCT c.id) AS cinema_count, SUM(rm.seats_total) AS total_seats
FROM cinema c
LEFT JOIN room rm ON rm.cinema_id = c.id
GROUP BY c.district;
```

### 12. 统计每个用户的消费总额和下单次数（排除已取消的预约），只显示消费超过 200 元的用户昵称、消费总额、下单次数。

**参考答案：**
```sql
SELECT u.nickname, SUM(r.total_price) AS total_spent, COUNT(*) AS order_count
FROM reservation r
JOIN `user` u ON u.id = r.user_id
WHERE r.status <> '已取消'
GROUP BY u.id, u.nickname
HAVING SUM(r.total_price) > 200
ORDER BY total_spent DESC;
```

### 13. 查询各类型（genre）电影的数量、平均票价和平均片长。

**参考答案：**
```sql
SELECT genre, COUNT(*) AS movie_count,
       AVG(price) AS avg_price, AVG(duration) AS avg_duration
FROM movie
GROUP BY genre
ORDER BY movie_count DESC;
```

---

## 四、子查询

### 14. 查询平均分高于全体电影平均分（6 分）的电影，显示片名和平均分。

**参考答案：**
```sql
SELECT m.title, AVG(rt.score) AS avg_score
FROM rating rt
JOIN movie m ON m.id = rt.movie_id
GROUP BY m.id, m.title
HAVING avg_score > (SELECT AVG(score) FROM rating);
```

### 15. 查询购买过电影《流浪地球》（title = '流浪地球'）的用户昵称（去重）。

**参考答案：**
```sql
SELECT DISTINCT u.nickname
FROM reservation r
JOIN `user` u ON u.id = r.user_id
WHERE r.movie_id = (SELECT id FROM movie WHERE title = '流浪地球')
  AND r.status <> '已取消';
```

### 16. 查询销量最高（有效预约的总票数最多）的那一部电影的片名和总票数。

**参考答案：**
```sql
SELECT m.title, SUM(r.seats) AS total_seats
FROM reservation r
JOIN movie m ON m.id = r.movie_id
WHERE r.status <> '已取消'
GROUP BY m.id, m.title
ORDER BY total_seats DESC
LIMIT 1;
```

### 17. 查询从未被任何用户评分过的电影，显示片名和类型。

**参考答案：**
```sql
SELECT m.title, m.genre
FROM movie m
WHERE NOT EXISTS (
    SELECT 1 FROM rating rt WHERE rt.movie_id = m.id
);
```

---

## 五、综合应用

### 18. 统计每个拼片房间（party）的成员人数和总花费，只显示成员数大于等于 3 的房间：房间ID、片名、成员数、总花费。

**参考答案：**
```sql
SELECT p.id AS party_id, m.title, COUNT(*) AS member_count, SUM(r.total_price) AS party_cost
FROM party p
JOIN reservation r ON r.party_id = p.id
JOIN screening s   ON s.id = p.screening_id
JOIN movie m       ON m.id = s.movie_id
GROUP BY p.id, m.title
HAVING COUNT(*) >= 3;
```

### 19. 查询某个指定场次（screening_id = 1）的座位占用情况：总座位数、已售数、剩余可售数。

**参考答案：**
```sql
SELECT s.seats_total,
       s.seats_booked,
       s.seats_total - s.seats_booked AS seats_left
FROM screening s
WHERE s.id = 1;
```

也可以直接从座位表实时统计（与 seats_booked 字段互相验证）：
```sql
SELECT COUNT(*) AS seats_total,
       SUM(status = '售') AS seats_sold,
       SUM(status = '空') AS seats_left
FROM seat
WHERE screening_id = 1;
```

### 20. 使用视图 v_movie_stats，查询平均评分不低于 7 且有效预约数不少于 5 的电影，显示片名、类型、平均分、预约数、票房，按票房降序。

**参考答案：**
```sql
SELECT title, genre, avg_score, res_count, revenue
FROM v_movie_stats
WHERE avg_score >= 7 AND res_count >= 5
ORDER BY revenue DESC;
```

---

## 附：知识点覆盖一览

| 题号 | 知识点 |
| ---- | ---- |
| 1~4  | SELECT / WHERE / ORDER BY / LIKE / 比较运算 |
| 5~8  | INNER JOIN / LEFT JOIN / DISTINCT / 去重 |
| 9~13 | GROUP BY / 聚合函数 / HAVING |
| 14~17| 子查询 / EXISTS / 嵌套聚合 |
| 18~20| 综合（JOIN + 聚合 + 视图） |