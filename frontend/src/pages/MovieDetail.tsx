/**
 * MovieDetail.tsx —— 电影详情页
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, getUser, BASE_URL } from '../api'
import { useAuth } from '../auth'
import { useToast } from '../toast'
import CheckoutModal, { type CheckoutOrder } from '../components/CheckoutModal'
import type { Movie, Rating, Screening } from '../types'

export default function MovieDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [movie, setMovie] = useState<Movie | null>(null)
  const [ratings, setRatings] = useState<Rating[]>([])
  const [screenings, setScreenings] = useState<Screening[]>([])

  const [myScore, setMyScore] = useState(8)
  const [myComment, setMyComment] = useState('')
  const [order, setOrder] = useState<CheckoutOrder | null>(null)

  const fetchDetail = useCallback(() => {
    api<Movie>(`/movies/${id}`)
      .then(m => { setMovie(m); setRatings(m.ratings || []) })
      .catch(() => toast('电影不存在', 'error'))
  }, [id, toast])
  useEffect(fetchDetail, [fetchDetail])

  useEffect(() => {
    api<Screening[]>(`/screenings?movie_id=${id}`)
      .then(setScreenings)
      .catch(() => { })
  }, [id])

  async function handleSubmit(party: boolean) {
    if (!user) {
      toast('请先登录再预约', 'error')
      navigate('/login', { state: { from: `/movie/${id}` } })
      return
    }
    if (screenings.length === 0) {
      toast('这部电影暂无未来场次', 'error')
      return
    }
    if (party) {
      // 发起拼片：场次在 modal 里选，支付确认时才开团 + 买票 + 自动入团
      setOrder({
        create_party: true,
        title: movie!.title,
        price: movie!.price,
        screenings,
      })
      return
    }
    // 单人购票：弹 modal，选场次/选座/付款都在里面
    setOrder({
      title: movie!.title,
      price: movie!.price,
      screenings,
    })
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

          <div className="flex items-center gap-3">
            <span className="price">¥{movie.price}</span>
            <button className="btn btn-primary" disabled={screenings.length === 0}
              onClick={() => handleSubmit(false)}>立即购票</button>
            <button className="btn btn-sm" disabled={screenings.length === 0}
              onClick={() => handleSubmit(true)}>发起拼片</button>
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

      <CheckoutModal order={order} onClose={() => setOrder(null)}
        onPaid={(_resId, partyToken) => {
          setOrder(null)
          if (partyToken) navigate(`/party/${partyToken}`)
          else navigate('/my')
        }} />
    </div>
  )
}
