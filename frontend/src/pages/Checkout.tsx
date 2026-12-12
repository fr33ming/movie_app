/**
 * Checkout.tsx —— 假支付页（购票专用）
 * 数据从 router state 带过来（不占后端状态），点"确认支付"才真正调下单接口。
 * 刷新即丢：没有草稿订单，关了就没了。
 * state.join_token 存在时：支付成功自动把票加入该拼片房间，然后回房间页。
 */
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useToast } from '../toast'

interface CheckoutState {
  screening_id: number
  title: string
  start_time: string
  cinema_name: string
  room_name: string
  price: number
  seats: number
  join_token?: string   // 带上它 = 买完票自动加入拼片房间
  join_party_id?: number // 房间 id，加入成功后跳回房间页
}

const PAY_METHODS = ['微信支付', '支付宝', '余额支付']

export default function Checkout() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const [method, setMethod] = useState(PAY_METHODS[0])
  const [paying, setPaying] = useState(false)

  const order = state as CheckoutState | null
  if (!order) {
    return (
      <div className="mx-auto max-w-xl pt-10 text-center">
        <div className="empty">没有待支付的订单，请先去选场次</div>
        <Link to="/" className="btn btn-ghost">回电影广场</Link>
      </div>
    )
  }

  const total = order.price * order.seats

  async function handlePay() {
    setPaying(true)
    try {
      // 假支付：转 1.5 秒圈，扣款过程全靠演
      await new Promise(r => setTimeout(r, 1500))
      await api('/reservations', 'POST', {
        screening_id: order!.screening_id,
        seats: order!.seats,
      })
      if (order!.join_token) {
        // 先购票再入团：把刚买的票挂进房间（第一个进房间的人走这条路）
        try {
          await api('/party/join', 'POST', { token: order!.join_token })
          toast('支付成功，已加入拼片房间')
          navigate(`/party/${order!.join_party_id}`)
        } catch {
          toast('票已购好，但加入房间失败，可到房间页手动加入', 'error')
          navigate('/my')
        }
        return
      }
      toast('支付成功，预约完成')
      navigate('/my')
    } catch (err: any) {
      toast(err.message, 'error')
      setPaying(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 pt-6">
      <h1 className="page-title">{order.join_token ? '拼片购票' : '确认订单'}</h1>

      <div className="flex flex-col gap-2.5 rounded-lg border border-slate-800 bg-slate-900 p-5 text-sm">
        <div className="text-lg font-bold">《{order.title}》</div>
        <div className="text-slate-400">
          {order.start_time} · {order.cinema_name} {order.room_name}
        </div>
        {order.join_token && (
          <div className="rounded bg-amber-500/10 px-3 py-2 text-[13px] text-amber-400">
            支付成功后，这张票会自动加入你发起的拼片房间
          </div>
        )}
        <div className="mt-2 flex justify-between border-t border-slate-800 pt-3">
          <span className="muted">数量</span><span>{order.seats} 张</span>
        </div>
        <div className="flex justify-between">
          <span className="muted">单价</span><span>¥{order.price}</span>
        </div>
        <div className="flex justify-between text-base">
          <b>应付</b><b className="text-xl text-amber-500">¥{total.toFixed(0)}</b>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
        <div className="mb-3 text-sm font-bold">支付方式（演示用，不会真扣钱）</div>
        <div className="flex flex-col gap-2">
          {PAY_METHODS.map(m => (
            <label key={m}
              className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 text-sm
                ${method === m ? 'border-amber-500 bg-amber-500/10' : 'border-slate-800'}`}>
              <input type="radio" name="pay" className="accent-amber-500"
                checked={method === m} onChange={() => setMethod(m)} />
              {m}
            </label>
          ))}
        </div>
      </div>

      <button className="btn btn-primary w-full py-3 text-base" disabled={paying} onClick={handlePay}>
        {paying ? '支付中…' : `确认支付 ¥${total.toFixed(0)}`}
      </button>
      <Link to="/" className="btn btn-ghost self-center">放弃支付</Link>
    </div>
  )
}