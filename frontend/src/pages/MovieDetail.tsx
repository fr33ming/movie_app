/**
 * MovieDetail.tsx —— 电影详情页（整个系统交互最复杂的页面）
 * =====================================
 * 三块内容：
 *   1. 电影信息（大海报 + 标签 + 简介）
 *   2. 预约面板：选真实场次（影城/影厅/时间/余座）→ 选票数 → 实时算总价
 *      → 两种购票方式：直接预约 / 发起拼片（开房间拿房间码分享）
 *   3. 评分区：大家的短评列表 + 我要评分（1~10 滑杆 + 短评）
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, getUser, BASE_URL } from '../api'
import { useAuth } from '../auth'
import { useToast } from '../toast'
import type { Movie, Rating, Screening } from '../types'

/** 按日期分组："2026-12-13" → "12月13日" */
function dayLabel(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${Number(m)}月${Number(d)}日`
}

export default function MovieDetail() {
  const { id } = useParams()          // URL 里的 :id 参数
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [movie, setMovie] = useState<Movie | null>(null)
  const [ratings, setRatings] = useState<Rating[]>([])
  const [screenings, setScreenings] = useState<Screening[]>([])

  // ---- 预约表单状态 ----
  const [screeningId, setScreeningId] = useState<number | null>(null)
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

  // 拉取未开演场次；默认选中第一场
  useEffect(() => {
    api<Screening[]>(`/screenings?movie_id=${id}`)
      .then(list => {
        setScreenings(list)
        setScreeningId(list.length ? list[0].id : null)
      })
      .catch(() => {})
  }, [id])

  // 选中的场次对象（下单/预览总价都用它）
  const current = useMemo(
    () => screenings.find(s => s.id === screeningId) || null,
    [screenings, screeningId])

  // 预约总价实时计算：票价 × 票数（useMemo 缓存，票价/票数不变就不重算）
  const totalPrice = useMemo(
    () => (movie ? movie.price * seats : 0), [movie, seats])

  /** 统一提交入口：party=true 走拼片开团，否则单独购票 */
  async function handleSubmit(party: boolean) {
    if (!user) {
      toast('请先登录再预约', 'error')
      navigate('/login', { state: { from: `/movie/${id}` } })
      return
    }
    if (!screeningId) {
      toast('这部电影暂无未来场次', 'error')
      return
    }
    try {
      if (party) {
        const data = await api<{ party_id: number; code: string }>(
          '/party', 'POST', { screening_id: screeningId, seats })
        toast(`拼片房间已创建！房间码 ${data.code}`)
        navigate(`/party/${data.party_id}`)
      } else {
        const data = await api<{ total_price: number }>('/reservations', 'POST', {
          screening_id: screeningId,
          seats,
        })
        toast(`预约成功！消费 ¥${data.total_price}`)
        fetchDetail() // 刷新预约量数字
      }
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
      <div className="grid grid-cols-[320px_1fr] gap-8 max-lg:grid-cols-1">
        
        <div
          className="relative flex h-[430px] items-end rounded-lg p-5.5 overflow-hidden"
          style={{ background: movie.poster_color }}
        >
          <img
            src={`${BASE_URL}/movies/${movie.id}/poster`}
            alt={movie.title}
            className="absolute inset-0 w-full h-full object-cover"
            onError={e => (e.currentTarget.style.display = 'none')}
          />
          <h2 className="relative text-[26px] font-bold">{movie.title}</h2>
        </div>

        <div className="flex flex-col gap-4.5">
          <h1 className="text-3xl">{movie.title}</h1>
          <div className="flex flex-wrap gap-2.5">
            <span className="chip chip-gold">{movie.genre}</span>
            <span className="chip chip-blue">{movie.duration} 分钟</span>
            <span className="chip chip-green">上映 {movie.release_date}</span>
            <span className="score-badge">★ {movie.avg_score.toFixed(1)} 分</span>
            <span className="chip chip-red">🔥 {movie.res_count} 人预约</span>
            {movie.hot_score !== undefined && <span className="chip chip-gold">热度 {movie.hot_score}</span>}
          </div>
          <p className="text-sm leading-[1.8] text-slate-400">
            <b className="text-slate-100">导演：</b>{movie.director || '暂无'}
            <br /><br />{movie.description || '暂无简介'}
          </p>

          {/* ============ 2. 预约面板 ============ */}
          <div className="flex flex-wrap items-end gap-3.5 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
            <div className="field">场次（影城 · 影厅 · 时间）
              {screenings.length === 0
                ? <span className="muted">暂无未来场次</span>
                : (
                  <select value={screeningId ?? ''} onChange={e => setScreeningId(Number(e.target.value))}>
                    {screenings.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.start_time.slice(5, 16)}｜{s.cinema_name} {s.room_name}｜余 {s.seats_left} 座
                      </option>
                    ))}
                  </select>
                )}
            </div>
            <div className="field">票数
              {/* 数字上下箭头控制 1~5 张 */}
              <input type="number" min={1} max={5} value={seats}
                onChange={e => setSeats(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} />
            </div>
            <div className="field">合计
              <span><b className="text-xl text-amber-500">¥{totalPrice.toFixed(0)}</b>　</span>
              <button className="btn btn-primary" onClick={() => handleSubmit(false)}>立即预约</button>
              <button className="btn btn-sm" onClick={() => handleSubmit(true)}>👥 发起拼片</button>
            </div>
            {current && (
              <div className="w-full text-[12px] text-slate-500">
                {dayLabel(current.start_time.slice(0, 10))} 开场 · {current.cinema_name}（{current.room_name}，共 {current.seats_total} 座，已售 {current.seats_booked}）
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ============ 3. 评分区 ============ */}
      <h2 className="section-title">我要评分（{alreadyRated ? '再次提交将覆盖原评分' : '1~10 分'}）</h2>
      <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
        <div className="flex items-center gap-3.5">
          <span className="w-11 text-[22px] font-bold text-amber-500">{myScore} 分</span>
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
      <div className="mt-3 flex flex-col gap-3.5">
        {ratings.length === 0 && <div className="empty">还没有人评分，来做第一个吧 ✨</div>}
        {ratings.map(r => (
          <div className="rounded-md border border-slate-800 bg-slate-900 px-4 py-3.5" key={r.id}>
            <div className="mb-2 flex items-center gap-2.5">
              <span className="avatar">{r.nickname.slice(0, 1)}</span>
              <b>{r.nickname}</b>
              <span className="score-badge">★ {r.score}</span>
              <span className="muted">{r.created_at}</span>
            </div>
            <p className="text-sm leading-[1.6] text-slate-300">{r.comment || '（没有留下短评）'}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
