/**
 * MovieDetail.tsx —— 电影详情页（整个系统交互最复杂的页面）
 * =====================================
 * 三块内容：
 *   1. 电影信息（渐变大海报 + 标签 + 简介）
 *   2. 预约面板：选日期 → 选场次 → 选票数 → 实时算总价 → 提交预约
 *   3. 评分区：大家的短评列表 + 我要评分（1~10 滑杆 + 短评）
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, getUser } from '../api'
import { useAuth } from '../auth'
import { useToast } from '../toast'
import type { Movie, Rating } from '../types'

/** 生成从明天起 n 天的可选日期数组 */
function nextDays(n: number): string[] {
  const out: string[] = []
  for (let i = 1; i <= n; i++) {
    const d = new Date(Date.now() + i * 86400000)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  return out
}
/** 可选场次时间（模拟影院排片） */
const SHOW_TIMES = ['10:30', '13:00', '15:30', '18:00', '20:30', '22:00']

export default function MovieDetail() {
  const { id } = useParams()          // URL 里的 :id 参数
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [movie, setMovie] = useState<Movie | null>(null)
  const [ratings, setRatings] = useState<Rating[]>([])

  // ---- 预约表单状态 ----
  const [date, setDate] = useState(nextDays(7)[0])
  const [time, setTime] = useState(SHOW_TIMES[3])
  const [seats, setSeats] = useState(2)

  // ---- 评分表单状态 ----
  const [myScore, setMyScore] = useState(8)
  const [myComment, setMyComment] = useState('')

  // 拉取详情（评分列表嵌在详情接口里一起返回）
  const fetchDetail = useCallback(() => {
    api<Movie>(`/movies/${id}`)
      .then(m => { setMovie(m); setRatings(m.ratings || []) })
      .catch(() => toast('电影不存在', 'error'))
  }, [id, toast])
  useEffect(fetchDetail, [fetchDetail])

  // 预约总价实时计算：票价 × 票数（useMemo 缓存，票价/票数不变就不重算）
  const totalPrice = useMemo(
    () => (movie ? movie.price * seats : 0), [movie, seats])

  /** 提交预约：未登录 → 引导去登录；否则调接口 */
  async function handleReserve() {
    if (!user) {
      toast('请先登录再预约', 'error')
      navigate('/login', { state: { from: `/movie/${id}` } })
      return
    }
    try {
      const data = await api<{ total_price: number }>('/reservations', 'POST', {
        movie_id: Number(id),
        show_time: `${date} ${time}`,
        seats,
      })
      toast(`预约成功！消费 ¥${data.total_price}`)
      fetchDetail() // 刷新预约量数字
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  /** 提交评分（后端 upsert：重复提交=修改评分） */
  async function handleRate() {
    if (!user) {
      toast('请先登录再评分', 'error')
      navigate('/login', { state: { from: `/movie/${id}` } })
      return
    }
    try {
      await api('/ratings', 'POST', {
        movie_id: Number(id), score: myScore, comment: myComment,
      })
      toast('评分成功，谢谢你的反馈 ⭐')
      setMyComment('')
      fetchDetail()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  if (!movie) return <div className="loading">加载中…</div>

  // 当前登录用户是否已评过这部（决定按钮文字是"提交评分"还是"修改评分"）
  const me = getUser()
  const alreadyRated = ratings.some(r => r.username === me?.username)

  return (
    <div>
      {/* ============ 1. 电影信息 ============ */}
      <div className="detail-grid">
        <div className="detail-poster" style={{
          background: `linear-gradient(160deg, ${movie.poster_color}, #0b0d12)`,
        }}>
          <h2 className="poster-title">{movie.title}</h2>
        </div>

        <div className="detail-main">
          <h1 className="detail-title">{movie.title}</h1>
          <div className="detail-tags">
            <span className="chip chip-gold">{movie.genre}</span>
            <span className="chip chip-blue">{movie.duration} 分钟</span>
            <span className="chip chip-green">上映 {movie.release_date}</span>
            <span className="score-badge">★ {movie.avg_score.toFixed(1)} 分</span>
            <span className="chip chip-red">🔥 {movie.res_count} 人预约</span>
            {movie.hot_score !== undefined && <span className="chip chip-gold">热度 {movie.hot_score}</span>}
          </div>
          <p className="detail-desc">
            <b style={{ color: 'var(--text)' }}>导演：</b>{movie.director || '暂无'}
            <br /><br />{movie.description || '暂无简介'}
          </p>

          {/* ============ 2. 预约面板 ============ */}
          <div className="reserve-panel">
            <div className="field">观影日期
              <select value={date} onChange={e => setDate(e.target.value)}>
                {nextDays(7).map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="field">场次
              <select value={time} onChange={e => setTime(e.target.value)}>
                {SHOW_TIMES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="field">票数
              {/* 数字上下箭头控制 1~5 张 */}
              <input type="number" min={1} max={5} value={seats}
                onChange={e => setSeats(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} />
            </div>
            <div className="field reserve-total">合计
              <span><b>¥{totalPrice.toFixed(0)}</b>　</span>
              <button className="btn btn-primary" onClick={handleReserve}>立即预约</button>
            </div>
          </div>
        </div>
      </div>

      {/* ============ 3. 评分区 ============ */}
      <h2 className="section-title">我要评分（{alreadyRated ? '再次提交将覆盖原评分' : '1~10 分'}）</h2>
      <div className="rate-box">
        <div className="rate-row">
          <span className="score-num">{myScore} 分</span>
          {/* range 滑杆：value 变化实时回显数字 */}
          <input type="range" min={1} max={10} value={myScore}
            onChange={e => setMyScore(Number(e.target.value))} />
        </div>
        <textarea rows={2} placeholder="写下你的短评（可选）…" value={myComment}
          onChange={e => setMyComment(e.target.value)} />
        <div>
          <button className="btn btn-primary" onClick={handleRate}>
            {alreadyRated ? '修改我的评分' : '提交评分'}
          </button>
        </div>
      </div>

      <h2 className="section-title">大家的热评（{ratings.length}）</h2>
      <div className="rating-list">
        {ratings.length === 0 && <div className="empty">还没有人评分，来做第一个吧 ✨</div>}
        {ratings.map(r => (
          <div className="rating-item" key={r.id}>
            <div className="rating-head">
              <span className="avatar">{r.nickname.slice(0, 1)}</span>
              <b>{r.nickname}</b>
              <span className="score-badge">★ {r.score}</span>
              <span className="muted">{r.created_at}</span>
            </div>
            <p>{r.comment || '（没有留下短评）'}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
