/**
 * CheckoutModal.tsx —— 统一的购票 modal（假支付 + 选座）
 * 页面上只贴单价和按钮；选场次、选座位、付款全部在 modal 里完成。
 * 两种模式：
 *   默认：购票（场次可选；可带 join_token 支付成功自动入团）
 *   res_id 存在：改人数（场次锁定；减人自动释放后排座位，加人需补选新座）
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useToast } from '../toast'
import SeatPicker from './SeatPicker'
import type { Screening, SeatMap } from '../types'

export interface CheckoutOrder {
  title: string
  price: number
  screenings: Screening[]   // 可选场次列表
  // 购票模式
  create_party?: boolean    // 带上它 = 支付确认时才开团（发起拼片）
  join_token?: string      // 带上它 = 支付成功自动加入拼片房间
  party_token?: string     // 带上它 = 座位图标出房间队友已选的座（蓝色）
  // 补差价模式
  res_id?: number
  old_seats?: number
  min_seats?: number       // 0 = 允许减到 0（退房），不传默认最少比现在多 1 人
  party_code?: string      // 支付成功后跳回的房间 token
}

const PAY_METHODS = ['微信支付', '支付宝']

export default function CheckoutModal({ order, onClose, onPaid }: {
  order: CheckoutOrder | null
  onClose: () => void
  /** 支付成功后回调（父页面自己刷新）；不传则退回默认跳转行为 */
  onPaid?: () => void
}) {
  const navigate = useNavigate()
  const toast = useToast()
  const [screeningId, setScreeningId] = useState<number | null>(null)
  const [seats, setSeats] = useState(1)
  const [method, setMethod] = useState(PAY_METHODS[0])
  const [paying, setPaying] = useState(false)
  const [err, setErr] = useState('')
  // 选座状态：座位图 + 已选座位下标 + 自己的旧座（改人数模式用）
  const [map, setMap] = useState<SeatMap | null>(null)
  const [picked, setPicked] = useState<number[]>([])
  const [mySeatIdx, setMySeatIdx] = useState<number[]>([])
  // 改人数模式：打开时把旧座 (排,座) 换成数据库 id，取消旧座时提交 drop_seat_ids
  const [mySeatIds, setMySeatIds] = useState<Record<number, number>>({})

  // 打开时初始化：场次默认第一个；购票从 0 座开始（选座驱动人数），改人数默认保持原人数
  useEffect(() => {
    if (!order) return
    setScreeningId(order.screenings[0]?.id ?? null)
    setSeats(order.res_id ? (order.old_seats || 0) : 0)
    setMethod(PAY_METHODS[0])
    setPaying(false)
    setErr('')
    setPicked([])
    setMySeatIdx([])
    setMap(null)   // 清掉上一单的座位图，防止新单先用旧图/空图闪一下错误金额
  }, [order])

  // 换场次/打开时拉座位图（拼片上下文带 token，标出队友已选座）；
  // 改人数模式：额外把旧座 (排,座) 换成数据库 id（取消时要用）
  useEffect(() => {
    if (!order || screeningId == null) return
    const qs = order.party_token ? `?token=${order.party_token}` : ''
    api<SeatMap>(`/screenings/${screeningId}/seats${qs}`)
      .then(async m => {
        setMap(m)
        const mineIdx = m.seats.flatMap((s, i) => s.mine ? [i] : [])
        setMySeatIdx(mineIdx)
        if (order.res_id) {
          // 改人数模式：旧座预勾选 + (排,座)换数据库 id（取消时要用）
          setPicked(mineIdx)
          if (mineIdx.length) {
            const ids = await api<number[]>(`/screenings/${screeningId}/seat-ids`, 'POST', {
              seats: mineIdx.map(i => ({ row: m.seats[i].row, col: m.seats[i].col })),
            })
            setMySeatIds(Object.fromEntries(mineIdx.map((idx, k) => [idx, ids[k]])))
          } else {
            setMySeatIds({})
          }
        } else {
          setMySeatIds({})
        }
      })
      .catch(() => setMap(null))
  }, [order, screeningId])

  // 改人数模式：seats 始终等于最终座位数（保留的旧座 + 新选）；
  // hooks 必须在早退之前，否则 hook 数量随 order 变化
  const isUpgradeEarly = !!order?.res_id
  useEffect(() => {
    if (!isUpgradeEarly || !map) return
    const kept = mySeatIdx.filter(i => picked.includes(i)).length
    setSeats(kept + picked.filter(i => !mySeatIdx.includes(i)).length)
  }, [picked, map])

  if (!order) return null
  const isUpgrade = !!order.res_id
  const oldSeats = order.old_seats || 0
  const scre = order.screenings.find(s => s.id === screeningId) || null
  const left = scre ? scre.seats_left : 0
  const roomMax = scre ? (scre.room_max || scre.seats_total) : 0
  const limit = isUpgrade
    ? Math.max(oldSeats, left + oldSeats)
    : Math.max(1, Math.min(left, roomMax || left))
  const price = order.price ?? 0

  // 选座规则（两种模式统一）：点旧座取消/恢复，点空座新增；
  // 购票模式人数 = 选座数；改人数模式最终人数 = 保留旧座 + 新选
  const newPicks = picked.filter(i => !mySeatIdx.includes(i))
  const dropPicks = mySeatIdx.filter(i => !picked.includes(i))   // 被取消的旧座
  const keptSeats = mySeatIdx.length - dropPicks.length
  const finalSeats = keptSeats + newPicks.length
  // 差价：改人数 = (最终座位 - 原座位) × 票价，加座为正、减座为负（退款）；
  // 购票 = 选座数 × 票价。只有当前座位图确实属于本场次时才显示金额，
  // 否则加载期间会先按旧图/空选座闪一下错误金额
  const total = price * (isUpgrade ? finalSeats - oldSeats : seats)
  const amountReady = map != null && screeningId != null &&
    map.screening_id === screeningId
  // 可提交：座位图已加载；购票至少选 1 座；改人数任意状态可提交（全取消 = 退房）
  const seatReady = map != null &&
    (!isUpgrade ? picked.length > 0 : true) &&
    [...picked].every(i => map.seats[i].status === '空' ||
      (isUpgrade && mySeatIdx.includes(i)))

  // 提交给后端：新选座 id + 取消的旧座 id（改人数模式）
  async function seatPayload(): Promise<{ seat_ids: number[]; drop_seat_ids?: number[] }> {
    const seat_ids = newPicks.map(i =>
      ({ row: map!.seats[i].row, col: map!.seats[i].col }))
    const ids = seat_ids.length
      ? await api<number[]>(`/screenings/${screeningId}/seat-ids`, 'POST', { seats: seat_ids })
      : []
    const payload: { seat_ids: number[]; drop_seat_ids?: number[] } = { seat_ids: ids }
    if (isUpgrade && dropPicks.length) {
      payload.drop_seat_ids = dropPicks.map(i => mySeatIds[i]).filter(Boolean)
    }
    return payload
  }

  function toggleSeat(i: number) {
    setErr('')
    if (picked.includes(i)) {
      // 取消已选（旧座或新座）
      setPicked(prev => prev.filter(x => x !== i))
      if (!isUpgrade) setSeats(seats - 1)
      return
    }
    if (!isUpgrade && seats >= limit) return
    setPicked(prev => [...prev, i])
    if (!isUpgrade) setSeats(seats + 1)
  }

  function close() {
    if (paying) return
    onClose()
  }

  async function handlePay() {
    setErr('')
    // 改人数模式：座位没有任何变化 = 直接关掉，不发请求不回调
    if (isUpgrade && newPicks.length === 0 && dropPicks.length === 0) {
      onClose()
      return
    }
    setPaying(true)
    try {
      // 假支付：转 1.5 秒圈，扣款过程全靠演
      await new Promise(r => setTimeout(r, 1500))
      // 支付成功后：先关 modal 再让父页面刷新；没传 onPaid 才走默认跳转
      const finish = (msg: string, go?: string) => {
        toast(msg)
        if (onPaid) onPaid()
        else if (go) navigate(go)
      }

      if (order!.res_id) {
        // 改人数模式：支付成功才改人数
        try {
          await api(`/reservations/${order!.res_id}/seats`, 'PUT',
            { seats: finalSeats, ...(await seatPayload()) })
          finish('支付成功，人数已更新', `/party/${order!.party_code}`)
        } catch (e) {
          toast(e.message, 'error')
          if (onPaid) onPaid()
          else navigate('/my')
        }
        return
      }

      if (order!.create_party) {
        // 发起拼片：支付确认时才开团，场次用 modal 里选的这场
        const p = await api<{ party_id: number; token: string }>(
          '/party', 'POST', { screening_id: screeningId })
        await api('/reservations', 'POST',
          { screening_id: screeningId, seats, seat_ids: (await seatPayload()).seat_ids })
        try {
          await api('/party/join', 'POST', { token: p.token })
          finish('支付成功，拼片房间已创建，把邀请链接发给好友吧', `/party/${p.token}`)
        } catch {
          toast('票已购好，但入团失败，可到房间页手动加入', 'error')
          if (onPaid) onPaid()
          else navigate('/my')
        }
        return
      }

      await api('/reservations', 'POST',
        { screening_id: screeningId, seats, seat_ids: (await seatPayload()).seat_ids })
      if (order!.join_token) {
        // 先购票再入团：把刚买的票挂进房间
        try {
          await api('/party/join', 'POST', { token: order!.join_token })
          finish('支付成功，已成功加入')
        } catch {
          toast('票已购好，但加入房间失败，可到房间页手动加入', 'error')
          if (onPaid) onPaid()
          else navigate('/my')
        }
        return
      }
      finish('支付成功，预约完成', '/my')
    } catch (e) {
      setErr(e.message)
      setPaying(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={close}>
      <div className="flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900 p-6"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isUpgrade ? '修改人数' : order.create_party ? '发起拼片' : order.join_token ? '拼片购票' : '购票'}
          </h2>
          <button className="btn btn-sm btn-ghost" onClick={close} disabled={paying}>✕</button>
        </div>

        <div className="text-base font-bold">《{order.title}》</div>

        {err && <div className="rounded bg-rose-500/10 px-3 py-2 text-[13px] text-rose-400">{err}</div>}

        {!isUpgrade && order.screenings.length > 1 && (
          <div className="field">场次
            <select value={screeningId ?? ''}
              onChange={e => { setScreeningId(Number(e.target.value)); setPicked([]) }}>
              {order.screenings.map(s => (
                <option key={s.id} value={s.id}>
                  {s.cinema_name} {s.start_time.slice(5, 16)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <div className="mb-2 text-sm font-bold">选择座位</div>
          {!amountReady && <div className="empty">座位图加载中...</div>}
          {amountReady && <SeatPicker map={map!} selected={picked}
            disabled={!isUpgrade && seats >= limit} onToggle={toggleSeat} />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">已选 <b className="text-amber-500">{finalSeats}</b> 座</div>
          <div className="text-right">
            {scre && <div className="muted text-xs">剩 {left} 座{roomMax ? ` · 房间最多 ${roomMax} 人` : ''}</div>}
            {isUpgrade ? (
              <span className="text-xl font-bold">
                {!amountReady && <span className="text-slate-300">¥0</span>}
                {amountReady && total > 0 && <span className="text-amber-500">¥{total.toFixed(0)}</span>}
                {amountReady && total < 0 && <span className="text-emerald-400">-¥{(-total).toFixed(0)}</span>}
                {amountReady && total === 0 && <span className="text-slate-300">¥0</span>}
              </span>
            ) : (
              <b className="text-xl text-amber-500">
                ¥{amountReady ? `${total.toFixed(0)}` : '0'}
              </b>
            )}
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
          {paying ? '处理中...' : !seatReady ? '加载中...' :
            total > 0 ? `确认支付 ¥${total.toFixed(0)}` :
            total < 0 ? `确认修改，退回 ¥${(-total).toFixed(0)}` :
            isUpgrade && finalSeats === 0 ? '确认退票' : '确认修改'}
        </button>
      </div>
    </div>
  )
}