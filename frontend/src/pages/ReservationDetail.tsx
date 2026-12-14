/**
 * ReservationDetail.tsx —— 预约详情页
 * =====================================
 * 从"我的预约"点击某条记录进入：上半部分展示预约信息，
 * 下半部分展示该场次的座位图（我的座位高亮，拼片时标出队友已选）。
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, BASE_URL } from '../api'
import type { Reservation, SeatMap, PartyDetail as Party } from '../types'
import SeatPicker from '../components/SeatPicker'

const STATUS_CHIP: Record<string, string> = {
  '已预约': 'chip-blue',
  '已结束': 'chip-green',
  '已取消': 'chip-red',
}

export default function ReservationDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [res, setRes] = useState<Reservation | null>(null)
  const [map, setMap] = useState<SeatMap | null>(null)
  const [err, setErr] = useState('')

  const fetchRes = useCallback(() => {
    api<Reservation[]>('/reservations/my').then(async list => {
      const r = list.find(x => x.id === Number(id))
      if (!r) { setErr('预约不存在'); return }
      setRes(r)
      // 座位图接口对已开演场次会拒绝；已取消预约的座位也已释放，这两种情况不请求
      if (r.status === '已预约' && new Date(r.show_time) > new Date()) {
        let token = ''
        if (r.party_id) {
          // 预约里只有 party_id，换回分享令牌才能带出队友已选座
          try { token = `?token=${(await api<Party>(`/party/${r.party_id}`)).token}` }
          catch { /* 房间没了就不带 token */ }
        }
        api<SeatMap>(`/screenings/${r.screening_id}/seats?res_id=${r.id}${token ? '&' + token.slice(1) : ''}`)
          .then(setMap).catch(() => {})
      }
    }).catch(() => setErr('预约不存在'))
  }, [id])
  useEffect(fetchRes, [fetchRes])

  if (err) return <div className="empty">{err}</div>
  if (!res) return <div className="loading"><span className="spinner" /><span className="ml-2 align-middle">加载中…</span></div>

  const status = res.status === '已预约' && new Date(res.show_time) < new Date() ? '已结束' : res.status

  // 只读展示：把“我的座”归进 selected，走实心「已选」样式（mine 样式是选座页“可点恢复的旧座”专用的）
  const myIdx = map ? map.seats.map((s, i) => s.mine ? i : -1).filter(i => i >= 0) : []
  const viewMap = map ? {
    ...map,
    seats: map.seats.map(s => s.mine ? { ...s, mine: false } : s),
  } : null

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <button className="btn btn-sm self-start" onClick={() => navigate('/my')}>返回</button>
      <h1 className="page-title">预约详情</h1>

      <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-900 p-5">
        <div className="relative flex h-23 w-17 shrink-0 items-end justify-center overflow-hidden rounded-md pb-1.5 text-[11px] text-white/85"
          style={{ background: res.poster_color }}>
          <img src={`${BASE_URL}/movies/${res.movie_id}/poster`}
            alt={res.title}
            className="absolute inset-0 h-full w-full object-cover"
            onError={e => (e.currentTarget.style.display = 'none')} />
          <div className="absolute inset-0 bg-black/30" />
          <span className="relative">{res.title}</span>
        </div>
        <div className="flex-1">
          <div className="mb-1.5 text-xl font-bold">{res.title}</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-400">
            <span>场次：<b className="text-slate-100">{res.show_time}</b></span>
            <span>{res.cinema_name} · {res.room_name}</span>
            <span>{res.seats} 张票 · ¥{res.total_price}</span>
            <span className={`chip ${STATUS_CHIP[status]}`}>{status}</span>
          </div>
          <div className="muted mt-2 text-[13px]">下单时间 {res.created_at}</div>
        </div>
      </div>

      <div>
        {viewMap ? (
          <>
            <h2 className="section-title">座位图（{res.seats} 个座位已选）</h2>
            <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900 p-5 [&_.bg-slate-500:hover]:hover:bg-slate-500! [&_button]:cursor-default!">
              <SeatPicker map={viewMap} selected={myIdx} disabled onToggle={() => {}} />
            </div>
          </>
        ) : res.status === '已取消' ? (
          <div className="empty">预约已取消，座位已释放</div>
        ) : null}
      </div>
    </div>
  )
}