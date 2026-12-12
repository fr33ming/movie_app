/**
 * PartyDetail.tsx —— 拼片房间详情页
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, getUser, BASE_URL } from '../api'
import { useToast } from '../toast'
import CheckoutModal, { type CheckoutOrder } from '../components/CheckoutModal'
import type { PartyDetail as Party } from '../types'

export default function PartyDetail() {
  const { code } = useParams()   // URL 里的邀请令牌（不是自增 id）
  const toast = useToast()
  const navigate = useNavigate()
  const me = getUser()

  const [party, setParty] = useState<Party | null>(null)
  const [order, setOrder] = useState<CheckoutOrder | null>(null)

  const fetchParty = useCallback(() => {
    api<Party>(`/party/preview?token=${code}`)
      .then(setParty)
      .catch((err: any) => {
        // 链接无效/房间已删：提示后回主页，不让页面卡在加载态
        toast(err.message, 'error')
        navigate('/')
      })
  }, [code, toast, navigate])
  useEffect(fetchParty, [fetchParty])

  const shareUrl = party ? `${location.origin}/party/${party.token}` : ''
  const qrSrc = shareUrl ? `${BASE_URL}/qrcode?url=${encodeURIComponent(shareUrl)}` : ''

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast('复制成功！')
    } catch {
      toast('复制失败', 'error')
    }
  }

  async function handleJoin() {
    if (!me) {
      toast('请先登录再加入拼片', 'error')
      navigate('/login', { state: { from: `/party/${code}` } })
      return
    }
    try {
      await api('/party/join', 'POST', { token: party!.token })
      toast('已用你的票加入拼片')
      fetchParty()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  // 改人数：统一进 modal，加人补差价 / 减人退款 / 0 退房都由 modal 处理
  function openSeatsModal(resId: number, curSeats: number) {
    setOrder({
      res_id: resId,
      old_seats: curSeats,
      min_seats: 0,
      party_code: code,
      party_token: code,   // 座位图标出队友已选座 + tooltip 昵称
      title: scre!.title,
      price: scre!.price,
      screenings: [{ ...scre!, seats_left: scre!.seats_total - party!.seats_booked }],
    })
  }

  // 购票前查一下：我在该场次是否已有未入团的票，有就能直接“用票加入”
  const [myTicket, setMyTicket] = useState<{ id: number; seats: number } | null>(null)
  const joinable = !!party && party.active &&
    !party.members.some(m => m.username === me?.username)
  const myScreeningId = party?.screening?.id ?? null
  // 入团后重查“我是否有未入团的票”，否则按钮一直停在旧状态
  function refreshMyTicket() {
    if (!joinable || myScreeningId == null) return
    api<any[]>('/reservations/my').then(list => {
      const t = list.find((r: any) => r.screening_id === myScreeningId &&
        r.status === '已预约' && !r.party_id)
      setMyTicket(t ? { id: t.id, seats: t.seats } : null)
    }).catch(() => {})
  }
  useEffect(refreshMyTicket, [joinable, myScreeningId])

  if (!party) return <div className="loading"><span className="spinner" /><span className="ml-2 align-middle">加载中…</span></div>

  const scre = party.screening
  const left = scre ? scre.seats_total - party.seats_booked : 0
  const myRes = party.members.find(m => m.username === me?.username)

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="page-title">拼片房间</h1>

      <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-900 p-5">
        <div className="relative flex h-23 w-17 shrink-0 items-end justify-center overflow-hidden rounded-md pb-1.5 text-[11px] text-white/85"
          style={{ background: scre?.poster_color || '#333' }}>
          <img src={`${BASE_URL}/movies/${party.screening?.movie_id}/poster`}
            alt={scre?.title}
            className="absolute inset-0 h-full w-full object-cover"
            onError={e => (e.currentTarget.style.display = 'none')} />
          <div className="absolute inset-0 bg-black/30" />
          <span className="relative">{scre?.title}</span>
        </div>
        <div className="flex-1">
          <div className="mb-1.5 text-xl font-bold">{scre?.title}</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-400">
            <span>开场：<b className="text-slate-100">{scre?.start_time}</b></span>
            <span>{scre?.cinema_name} · {scre?.room_name}</span>
            <span>余 <b className="text-emerald-400">{left}</b> / {scre?.seats_total} 座</span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[13px]">
            {!party.active && <span className="chip chip-red">已开演</span>}
          </div>
        </div>
      </div>

      {party.active && (
        <div className="rounded-lg border border-amber-900/50 bg-amber-950/30 p-5">
          <div className="mb-3 text-sm font-bold text-amber-400">邀好友拼片（复制链接或扫码，点开即可加入）</div>
          <div className="flex flex-col flex-wrap items-center gap-5">
            <img src={qrSrc} alt="邀请二维码" width={140} height={140}
              className="rounded-md bg-white p-2" />
            <button className="btn btn-sm self-center" onClick={copyLink}>
              复制邀请链接
            </button>
          </div>
        </div>
      )}

      <div>
        <h2 className="section-title">房间成员（{party.members.length} 人 · 共 {party.seats_booked} 张票）</h2>
        <div className="mt-3 flex flex-col gap-2.5">
          {party.members.map(m => (
            <div className="flex items-center gap-3 rounded-md border border-slate-800 bg-slate-900 px-4 py-3" key={m.id}>
              <span className="avatar">{m.nickname.slice(0, 1)}</span>
              <b>{m.nickname}</b>
              {m.username === me?.username && <span className="chip chip-blue">我</span>}
              <span className="muted ml-auto">
                {m.seats} 人 · ¥{m.total_price}
              </span>
              {m.username === me?.username && party.active && (
                <button className="btn btn-sm" onClick={() => openSeatsModal(m.id, m.seats)}>修改人数</button>
              )}
            </div>
          ))}
        </div>
      </div>

      {joinable && (
        <div className="flex items-center justify-end gap-3.5 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
          {!myTicket && (
            <button className="btn btn-primary"
              onClick={() => setOrder({
                join_token: party!.token,
                party_token: party!.token,
                title: scre!.title,
                price: scre!.price,
                screenings: [{ ...scre!, seats_left: scre!.seats_total - party!.seats_booked }],
              })}>
              购票并加入
            </button>
          )}
        </div>
      )}
      {!joinable && myRes && party.active && (
        <div className="empty">你已在房间里，可在“我的预约”里查看</div>
      )}
      {!party.active && <div className="empty">该场次已开演，房间已结束</div>}

      <CheckoutModal order={order} onClose={() => { setOrder(null); refreshMyTicket() }}
        onPaid={() => { setOrder(null); fetchParty(); refreshMyTicket() }} />
    </div>
  )
}