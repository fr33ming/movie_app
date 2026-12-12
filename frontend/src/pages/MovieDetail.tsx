/**
 * MovieDetail.tsx —— 电影详情页
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, getUser, BASE_URL } from '../api'
import { useAuth } from '../auth'
import { useToast } from '../toast'
import type { Movie, Rating, Screening } from '../types'

export default function MovieDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [movie, setMovie] = useState<Movie | null>(null)
  const [ratings, setRatings] = useState<Rating[]>([])
  const [screenings, setScreenings] = useState<Screening[]>([])

  const [screeningId, setScreeningId] = useState<number | null>(null)
  const [seats, setSeats] = useState(1)

  const [myScore, setMyScore] = useState(8)
  const [myComment, setMyComment] = useState('')

  const fetchDetail = useCallback(() => {
    api<Movie>(`/movies/${id}`)
      .then(m => { setMovie(m); setRatings(m.ratings || []) })
      .catch(() => toast('电影不存在', 'error'))
  }, [id, toast])
  useEffect(fetchDetail, [fetchDetail])

  useEffect(() => {
    api<Screening[]>(`/screenings?movie_id=${id}`)
      .then(list => {
        setScreenings(list)
        setScreeningId(list.length ? list[0].id : null)
      })
      .catch(() => { })
  }, [id])

  const current = useMemo(
    () => screenings.find(s => s.id === screeningId) || null,
    [screenings, screeningId])

  const maxSeats = current ? current.seats_left : 0
  const roomMax = current ? (current.room_max || current.seats_total) : 0
  const bookLimit = roomMax ? Math.min(maxSeats, roomMax) : maxSeats
  useEffect(() => {
    if (bookLimit > 0) setSeats(s => Math.min(Math.max(1, s), bookLimit))
  }, [bookLimit])

  const totalPrice = useMemo(
    () => (movie ? movie.price * seats : 0), [movie, seats])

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
    if (party) {
      // 发起拼片：只开邀请入口，不占座；买完票回来点“用我的票加入”
      try {
        const data = await api<{ party_id: number; token: string }>(
          '/party', 'POST', { screening_id: screeningId })
        toast('拼片房间已创建，买票后即可加入，把邀请链接发给好友吧')
        navigate('/checkout', { state: {
          join_token: data.token,
          join_party_id: data.party_id,
          screening_id: screeningId,
          title: movie!.title,
          start_time: current!.start_time,
          cinema_name: current!.cinema_name,
          room_name: current!.room_name,
          price: movie!.price,
          seats: 1,
        } })
      } catch (err: any) {
        toast(err.message, 'error')
      }
      return
    }
    // 单人购票：先去假支付页，在那里才真正下单
    const mv = movie!, cur_scre = current!
    navigate('/checkout', { state: {
      screening_id: screeningId,
      title: mv.title,
      start_time: cur_scre.start_time,
      cinema_name: cur_scre.cinema_name,
      room_name: cur_scre.room_name,
      price: mv.price,
      seats,
    } })
  }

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
      toast('评分成功')
      setMyComment('')
      fetchDetail()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  if (!movie) return <div className="loading"><span className="spinner" /><span className="ml-2 align-middle">加载中…</span></div>

  const me = getUser()
  const alreadyRated = ratings.some(r => r.username === me?.username)

  return (
    <div>
      <div className="grid grid-cols-[320px_1fr] gap-8 max-lg:grid-cols-1">

        <div
          className="relative flex h-107.5 items-end rounded-lg p-5.5 overflow-hidden"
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
            <span className="chip chip-red">{movie.res_count} 人预约</span>
            {movie.hot_score !== undefined && <span className="chip chip-gold">热度 {movie.hot_score}</span>}
          </div>
          <p className="text-sm leading-[1.8] text-slate-400">
            <b className="text-slate-100">导演：</b>{movie.director || '暂无'}
            <br /><br />{movie.description || '暂无简介'}
          </p>

          <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5">
              <div className="flex flex-wrap items-end gap-3.5">
                <div className="field">场次
                  {screenings.length === 0
                    ? <span className="muted">暂无未来场次</span>
                    : (
                      <select value={screeningId ?? ''} onChange={e => setScreeningId(Number(e.target.value))}>
                        {screenings.map(s => (
                          <option key={s.id} value={s.id}>
                            {s.cinema_name} {s.start_time.slice(5, 16)}
                          </option>
                        ))}
                      </select>
                    )}
                </div>
                <div className="field">人数
                  <input type="number" min={1} max={bookLimit || undefined} value={seats}
                    disabled={screenings.length > 0 && bookLimit <= 0}
                    onChange={e => setSeats(Math.max(1, Math.min(bookLimit || 999, Number(e.target.value) || 1)))} />
                </div>
              </div>
              <div className='flex flex-col gap-2'>
                <div className="field items-end justify-end">
                  {roomMax > 0 && <span className="muted text-xs">房间最多 {roomMax} 人 · </span>}
                  <b className="text-xl leading-none text-amber-500">¥{totalPrice.toFixed(0)}</b>
                </div>
                <div className="flex items-center gap-2.5">
                  <button className="btn btn-primary" disabled={screenings.length > 0 && bookLimit <= 0}
                    onClick={() => handleSubmit(false)}>立即预约</button>
                  <button className="btn btn-sm" disabled={screenings.length > 0 && bookLimit <= 0}
                    onClick={() => handleSubmit(true)}>发起拼片</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <h2 className="section-title">我要评分（{alreadyRated ? '再次提交将覆盖原评分' : '1~10 分'}）</h2>
      <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
        <div className="flex items-center gap-3.5">
          <span className="w-11 text-[22px] font-bold text-amber-500">{myScore} 分</span>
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
        {ratings.length === 0 && <div className="empty">还没有人评分，来做第一个吧</div>}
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
