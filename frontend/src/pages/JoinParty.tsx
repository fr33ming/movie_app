/**
 * JoinParty.tsx —— 拼片加入落地页
 * 加入 = 把已购的票转移进房间：没票先去 checkout 购票（带 join_token），
 * 支付成功自动入团；已有票直接"用票加入"。
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, getUser } from '../api'
import { useToast } from '../toast'
import type { PartyDetail as Party } from '../types'

export default function JoinParty() {
  const [params] = useSearchParams()
  const code = (params.get('token') || '').toLowerCase()
  const toast = useToast()
  const navigate = useNavigate()

  const [party, setParty] = useState<Party | null>(null)
  const [error, setError] = useState('')
  const [myTicket, setMyTicket] = useState<{ id: number; seats: number } | null>(null)
  const loggedIn = !!getUser()

  useEffect(() => {
    if (!code) { setError('链接缺少邀请标识'); return }
    // 预览接口不需要登录
    api<Party>(`/party/preview?token=${code}`)
      .then(setParty)
      .catch((err: any) => setError(err.message))
  }, [code])

  // 登录后查：我在该场次是否已有未入团的票
  const screId = party?.screening?.id ?? null
  useEffect(() => {
    if (!loggedIn || screId == null) return
    api<any[]>('/reservations/my').then(list => {
      const t = list.find((r: any) => r.screening_id === screId &&
        r.status === '已预约' && !r.party_id)
      if (t) setMyTicket({ id: t.id, seats: t.seats })
    }).catch(() => {})
  }, [loggedIn, screId])

  async function handleJoin() {
    try {
      await api('/party/join', 'POST', { token: code })
      toast('已用你的票加入拼片')
      navigate(`/party/${party!.id}`)
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  function goCheckout() {
    if (!loggedIn) {
      navigate('/login', { state: { from: `/join?token=${code}` } })
      return
    }
    navigate('/checkout', { state: {
      join_token: code,
      join_party_id: party!.id,
      screening_id: screId,
      title: scre!.title,
      start_time: scre!.start_time,
      cinema_name: scre!.cinema_name,
      room_name: scre!.room_name,
      price: scre!.price,
      seats: 1,
    } })
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl pt-10 text-center">
        <div className="empty">{error}</div>
        <Link to="/" className="btn btn-ghost">回电影广场</Link>
      </div>
    )
  }
  if (!party) return <div className="loading"><span className="spinner" /><span className="ml-2 align-middle">加载中…</span></div>

  const scre = party.screening
  const left = scre.seats_total - party.seats_booked
  const inRoom = party.members.some(m => m.username === getUser()?.username)

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 pt-6">
      <div className="rounded-lg border border-slate-800 bg-slate-900 p-6 text-center">
        <div className="mb-1 text-sm text-slate-400">邀请你加入拼片</div>
        <div className="mb-3 text-2xl font-bold">《{scre?.title}》</div>
        <div className="mb-1 text-[14px] text-slate-300">
          {scre?.start_time} {scre?.cinema_name} · {scre?.room_name}
        </div>
        <div className="text-[13px] text-slate-500">
          成员 {party.members.length} 人 · 余 {left} 座
        </div>
        {!party.active && (
          <div className="mt-3">
            <span className="chip chip-red">已开演</span>
          </div>
        )}
      </div>

      {party.active && !inRoom ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
          {loggedIn && myTicket ? (
            <>
              <span className="text-sm text-slate-400">
                你已有一张该场次的票（{myTicket.seats} 张），加入后这张票算进房间
              </span>
              <button className="btn btn-primary" onClick={handleJoin}>用我的票加入</button>
            </>
          ) : (
            <>
              <span className="text-sm text-slate-400">加入拼片需要先购买该场次的电影票</span>
              <button className="btn btn-primary" onClick={goCheckout}>
                购票并加入（¥{(scre?.price || 0).toFixed(0)} / 人）
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="empty">
          {party.active ? '你已加入该房间' : '该场次已开演，房间已结束'}
          <Link to={`/party/${party.id}`} className="btn btn-sm ml-2">查看房间详情</Link>
        </div>
      )}
    </div>
  )
}