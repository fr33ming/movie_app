/**
 * CheckoutModal.tsx —— 统一的购票/改座 modal（假支付 + 选座）
 * 页面上只贴单价和按钮；选场次、选座位、付款全部在 modal 里完成。
 * 两种模式（由 res_id 有无判别）：
 *   购票：永远开一张新预约单；同场次自己的其他票按陌生座处理
 *   改座（res_id 存在）：只改这一单的座，加减/退票都在座位图上点
 * party_token 只影响座位图渲染（队友蓝座 + room_max 上限）；
 * create_party / join_party 是购票成功后的拼片副作用，失败不会丢票。
 * 支付成功后一律回调 onPaid(resId)，路由跳转由页面自己决定。
 */
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useToast } from '../toast'
import SeatPicker from './SeatPicker'
import type { Screening, SeatMap } from '../types'

export interface CheckoutOrder {
  title: string
  price: number
  screenings: Screening[]   // 可选场次列表
  res_id?: number           // 存在 = 改座模式，只改这一单
  party_token?: string      // 存在 = 座位图标出同房间队友已选的座（蓝色）
  create_party?: boolean    // 购票成功后开团并自动入团
  join_party?: boolean      // 购票成功后用这张新票入团（需配合 party_token）
}

const PAY_METHODS = ['微信支付', '支付宝']

export default function CheckoutModal({ order, onClose, onPaid }: {
  order: CheckoutOrder | null
  onClose: () => void
  /** 支付成功后回调：resId = 购票新开的单/改座的原单，partyToken = 本次新建的房间 */
  onPaid?: (resId: number | undefined, partyToken?: string) => void
}) {
  const toast = useToast()
  // 场次两连选：影城 →（影厅+时间），两个都选完才有确定的 screeningId（座位图才显示）
  const [selCinema, setSelCinema] = useState<number | null>(null)
  const [selTime, setSelTime] = useState<number | null>(null)   // 选中场次的 id
  const screeningId = selTime
  const [method, setMethod] = useState(PAY_METHODS[0])
  const [paying, setPaying] = useState(false)
  const [err, setErr] = useState('')
  // 选座状态：座位图 + 已选座位下标 + 本单的旧座
  const [map, setMap] = useState<SeatMap | null>(null)
  const [picked, setPicked] = useState<number[]>([])
  const [mySeatIdx, setMySeatIdx] = useState<number[]>([])
  // 打开时把旧座 (排,座) 换成数据库 id，退选旧座时提交 drop_seat_ids
  const [mySeatIds, setMySeatIds] = useState<Record<number, number>>({})

  // 打开时初始化：只有唯一一个场次时自动选中；否则两个下拉框都从空开始
  useEffect(() => {
    if (!order) return
    const only = order.screenings.length === 1 ? order.screenings[0] : null
    setSelCinema(only?.cinema_id ?? null)
    setSelTime(only?.id ?? null)
    setMethod(PAY_METHODS[0])
    setPaying(false)
    setErr('')
    setPicked([])
    setMySeatIdx([])
    setMap(null)   // 清掉上一单的座位图，防止新单先用旧图/空图闪一下错误金额
  }, [order])

  // 换场次/打开时拉座位图：
  // res_id → mine 只标这一单的座（可点退选）；token → 标出队友已选座
  useEffect(() => {
    if (!order || screeningId == null) return
    const qs = new URLSearchParams()
    if (order.res_id) qs.set('res_id', String(order.res_id))
    if (order.party_token) qs.set('token', order.party_token)
    const q = qs.toString() ? `?${qs}` : ''
    api<SeatMap>(`/screenings/${screeningId}/seats${q}`)
      .then(async m => {
        setMap(m)
        const mineIdx = m.seats.flatMap((s, i) => s.mine ? [i] : [])
        setMySeatIdx(mineIdx)
        setPicked(mineIdx)   // 旧座预勾选，点一下即退选
        if (mineIdx.length) {
          const ids = await api<number[]>(`/screenings/${screeningId}/seat-ids`, 'POST', {
            seats: mineIdx.map(i => ({ row: m.seats[i].row, col: m.seats[i].col })),
          })
          setMySeatIds(Object.fromEntries(mineIdx.map((idx, k) => [idx, ids[k]])))
        } else {
          setMySeatIds({})
        }
      })
      .catch(() => setMap(null))
  }, [order, screeningId])

  if (!order) return null
  const isChange = !!order.res_id
  // 两连选候选：影城按拼音顺序；第二个下拉框 = 该影城的各场次（影厅+时间），按厅名、开场时间排
  const cinemas = [...new Map(order.screenings.map(s => [s.cinema_id, s])).values()]
    .sort((a, b) => a.cinema_name.localeCompare(b.cinema_name, 'zh'))
  const times = order.screenings
    .filter(s => s.cinema_id === selCinema)
    .sort((a, b) => a.room_name.localeCompare(b.room_name, 'zh') ||
      a.start_time.localeCompare(b.start_time))
  const oldSeats = mySeatIdx.length   // 改座模式：这一单当前座位数（座位图里标 mine 的座）
  const scre = order.screenings.find(s => s.id === screeningId) || null
  const left = scre ? scre.seats_left : 0
  const roomMax = scre ? (scre.room_max || scre.seats_total) : 0
  const limit = isChange
    ? Math.max(oldSeats, left + oldSeats)
    : Math.max(1, Math.min(left, roomMax || left))
  const price = order.price ?? 0

  // 选座规则（两种模式统一）：点旧座取消/恢复，点空座新增；
  // 最终座位 = 保留旧座 + 新选
  const newPicks = picked.filter(i => !mySeatIdx.includes(i))
  const dropPicks = mySeatIdx.filter(i => !picked.includes(i))   // 被退选的旧座
  const finalSeats = mySeatIdx.length - dropPicks.length + newPicks.length
  // 金额：改座 = (最终 - 原座位) × 票价（负数 = 退票退款）；购票 = 座位数 × 票价
  const total = isChange
    ? price * (finalSeats - oldSeats)
    : price * finalSeats
  // 只有当前座位图确实属于本场次时才显示金额，
  // 否则加载期间会先按旧图/空选座闪一下错误金额
  const amountReady = map != null && screeningId != null &&
    map.screening_id === screeningId
  // 可提交：座位图已加载；购票至少选 1 座；改座任意状态（全退选 = 整单取消）
  const seatReady = map != null &&
    (!isChange ? newPicks.length > 0 : true) &&
    [...picked].every(i => map.seats[i].status === '空' ||
      mySeatIdx.includes(i))

  // 提交给后端：新选座 id + 退选的旧座 id（仅改座模式传 drop）
  async function seatPayload(): Promise<{ seat_ids: number[]; drop_seat_ids?: number[] }> {
    const seats = newPicks.map(i => ({ row: map!.seats[i].row, col: map!.seats[i].col }))
    const ids = seats.length
      ? await api<number[]>(`/screenings/${screeningId}/seat-ids`, 'POST', { seats })
      : []
    const payload: { seat_ids: number[]; drop_seat_ids?: number[] } = { seat_ids: ids }
    if (dropPicks.length) {
      payload.drop_seat_ids = dropPicks.map(i => mySeatIds[i]).filter(Boolean)
    }
    return payload
  }

  function toggleSeat(i: number) {
    setErr('')
    if (picked.includes(i)) {
      setPicked(prev => prev.filter(x => x !== i))
      return
    }
    if (!isChange && newPicks.length >= limit) return
    setPicked(prev => [...prev, i])
  }

  function close() {
    if (paying) return
    onClose()
  }

  async function handlePay() {
    setErr('')
    // 改座模式：座位没有任何变化 = 直接关掉，不发请求不回调
    if (isChange && newPicks.length === 0 && dropPicks.length === 0) {
      onClose()
      return
    }
    setPaying(true)
    try {
      // 假支付：转 1.5 秒圈，扣款过程全靠演
      await new Promise(r => setTimeout(r, 1500))
      let resId: number | undefined = order!.res_id
      if (isChange) {
        await api(`/reservations/${order!.res_id}/seats`, 'PUT',
          { seats: finalSeats, ...(await seatPayload()) })
        toast(finalSeats === 0 ? '已退票，订单已取消' : '支付成功，座位已更新')
        onPaid?.(resId)
        return
      }
      let newPartyToken: string | undefined
      if (order!.create_party) {
        // 发起拼片：支付确认时才开团，场次用 modal 里选的这场
        const p = await api<{ party_id: number; token: string }>(
          '/party', 'POST', { screening_id: screeningId })
        const r = await api<{ id: number }>('/reservations', 'POST',
          { screening_id: screeningId, ...(await seatPayload()) })
        resId = r.id
        try {
          await api('/party/join', 'POST', { token: p.token, res_id: r.id })
          toast('支付成功，拼片房间已创建，把邀请链接发给好友吧')
        } catch {
          toast('票已购好，但入团失败，可到房间页手动加入', 'error')
        }
        newPartyToken = p.token
        onPaid?.(resId, newPartyToken)
        return
      }
      const r = await api<{ id: number }>('/reservations', 'POST',
        { screening_id: screeningId, ...(await seatPayload()) })
      resId = r.id
      if (order!.join_party) {
        // 先购票再入团：把刚买的这张票（且只这张）挂进房间
        try {
          await api('/party/join', 'POST', { token: order!.party_token, res_id: r.id })
          toast('支付成功，已成功加入')
        } catch {
          toast('票已购好，但加入房间失败，可到房间页手动加入', 'error')
        }
        onPaid?.(resId)
        return
      }
      toast('预约成功')
      onPaid?.(resId)
    } catch (e: any) {
      setErr(e.message)
      setPaying(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={close}>
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900 p-6"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{isChange ? '修改座位' :
            order.create_party ? '发起拼片' : order.join_party ? '拼片购票' : '购票'}</h2>
          <button className="btn btn-sm btn-ghost" onClick={close} disabled={paying}>✕</button>
        </div>

        <div className="text-base font-bold">《{order.title}》</div>

        {err && <div className="rounded bg-rose-500/10 px-3 py-2 text-[13px] text-rose-400">{err}</div>}

        {!isChange && order.screenings.length > 1 && (
          <div className="flex gap-2.5">
            <select className="min-w-0 flex-1" value={selCinema ?? ''}
              onChange={e => {
                setSelCinema(e.target.value === '' ? null : Number(e.target.value))
                setSelTime(null)   // 换影城后，场次作废重选
                setPicked([])
              }}>
              <option value="">请选择影城</option>
              {cinemas.map(c => (
                <option key={c.cinema_id} value={c.cinema_id}>{c.cinema_name}</option>))}
            </select>
            <select className="min-w-0 flex-1" value={selTime ?? ''} disabled={selCinema == null}
              onChange={e => {
                setSelTime(e.target.value === '' ? null : Number(e.target.value))
                setPicked([])
              }}>
              <option value="">请选择影厅与时间</option>
              {times.map(s => (
                <option key={s.id} value={s.id}>
                  {s.room_name} {s.start_time.slice(5, 16)}
                </option>))}
            </select>
          </div>
        )}

        <div>
          <div className="mb-2 text-sm font-bold">选择座位</div>
          {screeningId != null && (!amountReady &&
            <div className="empty">座位图加载中...</div>)}
          {screeningId != null && amountReady &&
            <SeatPicker map={map!} selected={picked}
              disabled={newPicks.length >= limit} onToggle={toggleSeat} />}
        </div>

        <div className="flex flex-wrap flex-col gap-3">
          <div className="text-sm">已选 <b className="text-amber-500">{finalSeats}</b> 座</div>
          <div className="text-right">
            {scre && <div className="muted text-xs">剩 {left} 座{roomMax ? ` · 房间最多 ${roomMax} 人` : ''}</div>}
            <span className="text-xl font-bold">
              {!amountReady && <span className="text-slate-300">¥0</span>}
              {amountReady && total > 0 && <span className="text-amber-500">¥{total.toFixed(0)}</span>}
              {amountReady && total < 0 && <span className="text-emerald-400">-¥{(-total).toFixed(0)}</span>}
              {amountReady && total === 0 && <span className="text-slate-300">¥0</span>}
            </span>
          </div>
        </div>

        <div>
          <div className="mb-2 text-sm font-bold">支付方式</div>
          {total > 0 && (
            <div className="flex flex-col gap-2">
              {PAY_METHODS.map(m => (
                <label key={m}
                  className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-2.5 text-sm
                    ${method === m ? 'border-amber-500 bg-amber-500/10' : 'border-slate-800'}`}>
                  <input type="radio" name="pay" className="accent-amber-500"
                    checked={method === m} onChange={() => setMethod(m)} />
                  {m}
                </label>
              ))}
            </div>
          )}
        </div>

        <button className="btn btn-primary w-full py-2.5" disabled={paying || !seatReady}
          onClick={handlePay}>
          {paying ? '处理中...' : screeningId == null ? '请先选择场次' :
            !seatReady ? '请选择座位' :
            total > 0 ? `确认支付 ¥${total.toFixed(0)}` :
            total < 0 ? `确认修改，退回 ¥${(-total).toFixed(0)}` :
            finalSeats === 0 ? '确认退票' : '确认修改'}
        </button>
      </div>
    </div>
  )
}
