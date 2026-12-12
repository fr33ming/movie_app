/**
 * MyReservations.tsx —— 我的预约页
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, BASE_URL } from '../api'
import { useToast } from '../toast'
import type { Reservation, PartyDetail as Party } from '../types'

const STATUS_CHIP: Record<string, string> = {
  '已预约': 'chip-blue',
  '已完成': 'chip-green',
  '已取消': 'chip-red',
}

export default function MyReservations() {
  const [list, setList] = useState<Reservation[]>([])
  const toast = useToast()
  const navigate = useNavigate()

  const fetchList = useCallback(() => {
    api<Reservation[]>('/reservations/my').then(setList)
  }, [])
  useEffect(fetchList, [fetchList])

  async function cancel(id: number) {
    if (!confirm('确定取消这场预约吗？')) return
    try {
      await api(`/reservations/${id}/cancel`, 'PUT')
      toast('已取消预约')
      fetchList()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  async function complete(id: number) {
    try {
      await api(`/reservations/${id}/complete`, 'PUT')
      toast('已标记完成，记得评分')
      fetchList()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  return (
    <div>
      <h1 className="page-title">我的预约</h1>
      <p className="page-desc">共 {list.length} 条记录（已完成的观影会进入你的推荐画像）</p>

      {list.length === 0 && <div className="empty">还没有预约记录，去电影广场逛逛吧</div>}

      <div className="flex flex-col gap-3.5">
        {list.map(r => (
          <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-900 px-4.5 py-3.5" key={r.id}>
            <div
              className="relative flex h-[72px] w-[54px] shrink-0 items-end justify-center overflow-hidden rounded-md pb-1 text-[10px] text-white/85"
              style={{ background: r.poster_color }}
            >
              <img
                src={`${BASE_URL}/movies/${r.movie_id}/poster`}
                alt={r.title}
                className="absolute inset-0 h-full w-full object-cover"
                onError={e => (e.currentTarget.style.display = 'none')}
              />
              <div className="absolute inset-0 bg-black/30" />
              <span className="relative">{r.genre}</span>
            </div>

            <div className="flex-1">
              <div className="mb-1 text-base font-bold">{r.title}</div>
              <div className="flex flex-wrap gap-4 text-[13px] text-slate-400">
                <span>场次：<b className="text-slate-100">{r.show_time}</b></span>
                <span>{r.cinema_name} · {r.room_name}</span>
                <span>{r.seats} 张票</span>
                <span className={`chip ${STATUS_CHIP[r.status]}`}>{r.status}</span>
                {r.party_id && (
                  <button className="chip chip-gold cursor-pointer"
                    onClick={async () => {
                      // 预约里只有 party_id，换回令牌才能进房间页（URL 不暴露自增 id）
                      try {
                        const d = await api<Party>(`/party/${r.party_id}`)
                        navigate(`/party/${d.token}`)
                      } catch { toast('房间已不存在', 'error') }
                    }}>
                    拼片中
                  </button>
                )}
              </div>
            </div>

            <div className="text-right">
              <div className="text-lg font-bold text-amber-500">¥{r.total_price}</div>
              <div className="muted">下单 {r.created_at}</div>
            </div>

            <div className="ml-2 flex flex-col gap-2">
              {r.status === '已预约' && (
                <>
                  <button className="btn btn-sm btn-primary" onClick={() => complete(r.id)}>标记完成</button>
                  <button className="btn btn-sm btn-danger" onClick={() => cancel(r.id)}>取消预约</button>
                </>
              )}
              {r.status === '已完成' && (
                <button className="btn btn-sm btn-primary"
                  onClick={() => navigate(`/movie/${r.movie_id}`)}>去评分</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
