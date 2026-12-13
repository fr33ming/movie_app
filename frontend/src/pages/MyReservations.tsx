/**
 * MyReservations.tsx —— 我的预约页
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, BASE_URL } from '../api'
import { useToast } from '../toast'
import CheckoutModal, { type CheckoutOrder } from '../components/CheckoutModal'
import type { Reservation, Screening } from '../types'

const STATUS_CHIP: Record<string, string> = {
  '已预约': 'chip-blue',
  '已结束': 'chip-green',
  '已取消': 'chip-red',
}

// 已预约但开场时间已过 = 放映已结束，展示时归为“已结束”
function statusOf(r: Reservation) {
  return r.status === '已预约' && new Date(r.show_time) < new Date() ? '已结束' : r.status
}

export default function MyReservations() {
  const [list, setList] = useState<Reservation[]>([])
  const [order, setOrder] = useState<CheckoutOrder | null>(null)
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
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }

  // 未入团的票：可改座；入团的走房间页“修改人数”。
  // 合并是同场次自动的（购票时直接并单），无需单独入口
  const mergeable = (r: Reservation) => !r.party_id && statusOf(r) === '已预约'

  // 改座：复用 CheckoutModal 的改人数模式（支持换座/加减座）
  function openSeatsModal(r: Reservation) {
    api<Screening[]>(`/screenings?movie_id=${r.movie_id}`).then(screes => {
      const scre = screes.find(s => s.id === r.screening_id)
      if (!scre) { toast('场次已不可用', 'error'); return }
      setOrder({
        res_id: r.id,
        old_seats: r.seats,
        min_seats: 0,
        title: r.title,
        price: r.total_price / r.seats,
        screenings: [scre],
      })
    }).catch(() => toast('场次已不可用', 'error'))
  }

  // 统一入口：拼片记录直接进房间页，其余进预约详情页
  function openRes(r: Reservation) {
    if (r.party_id && statusOf(r) === '已预约') {
      api<{ token: string }>(`/party/${r.party_id}`)
        .then(d => navigate(`/party/${d.token}`))
        .catch(() => toast('房间已不存在，请在详情页查看', 'error'))
      return
    }
    navigate(`/my/${r.id}`)
  }

  return (
    <div>
      <h1 className="page-title">我的预约</h1>
      <p className="page-desc">共 {list.length} 条记录（已结束的观影会进入你的推荐画像）</p>

      {list.length === 0 && <div className="empty">还没有预约记录，去电影广场逛逛吧</div>}

      <div className="flex flex-col gap-3.5">
        {list.map(r => (
          <div className="flex cursor-pointer items-center gap-4 rounded-lg border border-slate-800 bg-slate-900 px-4.5 py-3.5 hover:border-slate-600"
            key={r.id} onClick={() => openRes(r)}>
            <div
              className="relative flex h-18 w-13.5 shrink-0 items-end justify-center overflow-hidden rounded-md pb-1 text-[10px] text-white/85"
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
                <span className={`chip ${STATUS_CHIP[statusOf(r)]}`}>{statusOf(r)}</span>
                {r.party_id && <span className="chip chip-gold">拼片</span>}
              </div>
            </div>

            <div className="text-right">
              <div className="text-lg font-bold text-amber-500">¥{r.total_price}</div>
              <div className="muted">下单 {r.created_at}</div>
            </div>

            <div className="ml-2 flex flex-col gap-2" onClick={e => e.stopPropagation()}>
              {mergeable(r) && (
                <button className="btn btn-sm" onClick={() => openSeatsModal(r)}>改座位</button>
              )}
              {statusOf(r) === '已预约' && (
                <button className="btn btn-sm btn-danger" onClick={() => cancel(r.id)}>取消预约</button>
              )}
              {statusOf(r) === '已结束' && (
                <button className="btn btn-sm btn-primary"
                  onClick={() => navigate(`/movie/${r.movie_id}`)}>去评分</button>
              )}
            </div>
          </div>
        ))}
      </div>

      <CheckoutModal order={order} onClose={() => setOrder(null)}
        onPaid={() => { setOrder(null); fetchList() }} />
    </div>
  )
}
