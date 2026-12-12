/**
 * CheckoutModal.tsx —— 统一的购票 modal（假支付）
 * 页面上只贴单价和按钮；选场次、选人数、付款全部在 modal 里完成。
 * 两种模式：
 *   默认：购票（场次可选；可带 join_token 支付成功自动入团）
 *   res_id 存在：补差价（场次锁定，只能加人，支付成功才改人数）
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useToast } from '../toast'
import type { Screening } from '../types'

export interface CheckoutOrder {
  title: string
  price: number
  screenings: Screening[]   // 可选场次列表
  // 购票模式
  create_party?: boolean    // 带上它 = 支付确认时才开团（发起拼片）
  join_token?: string      // 带上它 = 支付成功自动加入拼片房间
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

  // 打开时初始化：场次默认第一个，人数 1；补差价默认加 1 人
  useEffect(() => {
    if (!order) return
    setScreeningId(order.screenings[0]?.id ?? null)
    setSeats(order.res_id ? (order.old_seats || 0) + 1 : 1)
    setMethod(PAY_METHODS[0])
    setPaying(false)
    setErr('')
  }, [order])

  if (!order) return null

  const isUpgrade = !!order.res_id
  // 改人数模式：人数可加可减，减到 0 = 退房；只有加人才需要支付
  const isEditSeats = isUpgrade && order.min_seats === 0
  const editMin = isEditSeats ? 0 : isUpgrade ? Math.max(1, (order.old_seats || 0) + 1) : 1
  const seatMin = isUpgrade ? editMin : 1
  const scre = order.screenings.find(s => s.id === screeningId) || null
  const left = scre ? scre.seats_left : 0
  const roomMax = scre ? (scre.room_max || scre.seats_total) : 0
  // 补差价模式可在 modal 里加人，上限 = 余座 + 自己的旧座位（后端先放再占）
  const limit = isUpgrade
    ? Math.max(order.old_seats || 0, left + (order.old_seats || 0))
    : Math.max(1, Math.min(left, roomMax || left))
  const price = order.price ?? 0
  const total = price * (isUpgrade ? seats - (order.old_seats || 0) : seats)

  function close() {
    if (paying) return
    onClose()
  }

  async function handlePay() {
    setErr('')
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
        // 补差价模式：支付成功才改人数
        try {
          await api(`/reservations/${order!.res_id}/seats`, 'PUT', { seats })
          finish('支付成功，人数已更新', `/party/${order!.party_code}`)
        } catch (e: any) {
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
        await api('/reservations', 'POST', { screening_id: screeningId, seats })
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

      await api('/reservations', 'POST', { screening_id: screeningId, seats })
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
    } catch (e: any) {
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
            {isUpgrade ? '改人数' : order.create_party ? '发起拼片' : order.join_token ? '拼片购票' : '购票'}
          </h2>
          <button className="btn btn-sm btn-ghost" onClick={close} disabled={paying}>✕</button>
        </div>

        <div className="text-base font-bold">《{order.title}》</div>

        {err && <div className="rounded bg-rose-500/10 px-3 py-2 text-[13px] text-rose-400">{err}</div>}

        {!isUpgrade && order.screenings.length > 1 && (
          <div className="field">场次
            <select value={screeningId ?? ''}
              onChange={e => { setScreeningId(Number(e.target.value)); setSeats(1) }}>
              {order.screenings.map(s => (
                <option key={s.id} value={s.id}>
                  {s.cinema_name} {s.start_time.slice(5, 16)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="field">人数
            <input type="number" min={seatMin}
              max={limit} value={seats}
              onChange={e => setSeats(Math.max(seatMin,
                Math.min(limit, Number(e.target.value) || editMin)))} />
          </div>
          <div className="text-right">
            {scre && <div className="muted text-xs">剩 {left} 座{roomMax ? ` · 房间最多 ${roomMax} 人` : ''}</div>}
            <b className="text-xl text-amber-500">¥{total.toFixed(0)}</b>
            {isUpgrade && <span className="muted text-xs">（差价）</span>}
          </div>
        </div>

        <div>
          <div className="mb-2 text-sm font-bold">支付方式</div>
          {total > 0 ? (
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
          ) : (
            <div className="muted text-[13px]">本次不需要支付，确认后直接生效</div>
          )}
        </div>

        <button className="btn btn-primary w-full py-2.5" disabled={paying}
          onClick={handlePay}>
          {paying ? '处理中…' : total > 0 ? `确认支付 ¥${total.toFixed(0)}` : seats === 0 ? '确认退房' : '确认修改'}
        </button>
      </div>
    </div>
  )
}