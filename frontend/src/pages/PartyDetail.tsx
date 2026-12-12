/**
 * PartyDetail.tsx —— 拼片房间详情页
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, getUser, BASE_URL } from '../api'
import { useToast } from '../toast'
import type { PartyDetail as Party } from '../types'

export default function PartyDetail() {
  const { code } = useParams()   // URL 里的邀请令牌（不是自增 id）
  const toast = useToast()
  const navigate = useNavigate()
  const me = getUser()

  const [party, setParty] = useState<Party | null>(null)
  const [editing, setEditing] = useState<number | null>(null)  // 正在改人数的预约 id
  const [editSeats, setEditSeats] = useState(1)

  const fetchParty = useCallback(() => {
    api<Party>(`/party/preview?token=${code}`)
      .then(setParty)
      .catch((err: any) => toast(err.message, 'error'))
  }, [code, toast])
  useEffect(fetchParty, [fetchParty])

  const shareUrl = party ? `${location.origin}/join?token=${party.token}` : ''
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

  async function handleUpdateSeats(resId: number) {
    try {
      await api(`/reservations/${resId}/seats`, 'PUT', { seats: editSeats })
      toast('人数已修改')
      setEditing(null)
      fetchParty()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  // 购票前查一下：我在该场次是否已有未入团的票，有就能直接“用票加入”
  const [myTicket, setMyTicket] = useState<{ id: number; seats: number } | null>(null)
  const joinable = !!party && party.active &&
    !party.members.some(m => m.username === me?.username)
  const myScreeningId = party?.screening?.id ?? null
  useEffect(() => {
    if (!joinable || myScreeningId == null) return
    api<any[]>('/reservations/my').then(list => {
      const t = list.find((r: any) => r.screening_id === myScreeningId &&
        r.status === '已预约' && !r.party_id)
      if (t) setMyTicket({ id: t.id, seats: t.seats })
    }).catch(() => {})
  }, [joinable, myScreeningId])

  if (!party) return <div className="loading"><span className="spinner" /><span className="ml-2 align-middle">加载中…</span></div>

  const scre = party.screening
  const left = scre ? scre.seats_total - party.seats_booked : 0
  const myRes = party.members.find(m => m.username === me?.username)
  // 改人数时可到的上限：余座 + 自己现有座位，再受 room_max 约束
  const roomMax = scre ? (scre.room_max || scre.seats_total) : 0
  const editLimit = Math.max(1, Math.min(left + (myRes?.seats || 0),
    roomMax ? roomMax - (party.seats_booked - (myRes?.seats || 0)) : Infinity))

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

      <div>
        <h2 className="section-title">房间成员（{party.members.length} 人 · 共 {party.seats_booked} 张票）</h2>
        <div className="mt-3 flex flex-col gap-2.5">
          {party.members.map(m => (
            <div className="flex items-center gap-3 rounded-md border border-slate-800 bg-slate-900 px-4 py-3" key={m.id}>
              <span className="avatar">{m.nickname.slice(0, 1)}</span>
              <b>{m.nickname}</b>
              {m.username === me?.username && <span className="chip chip-blue">我</span>}
              <span className="muted ml-auto">
                {editing === m.id ? (
                  <span className="flex items-center gap-2">
                    <input type="number" className="w-16" min={1} max={editLimit} value={editSeats}
                      onChange={e => setEditSeats(Math.max(1, Math.min(editLimit, Number(e.target.value) || 1)))} />
                    人（约 ¥{((scre?.price || 0) * editSeats).toFixed(0)}）
                    <button className="btn btn-sm btn-primary" onClick={() => handleUpdateSeats(m.id)}>保存</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>取消</button>
                  </span>
                ) : (
                  <>{m.seats} 人 · ¥{m.total_price}</>
                )}
              </span>
              {editing !== m.id && m.username === me?.username && party.active && (
                <button className="btn btn-sm" onClick={() => { setEditing(m.id); setEditSeats(m.seats) }}>改人数</button>
              )}
            </div>
          ))}
        </div>
      </div>

      {joinable && (
        <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
          {myTicket ? (
            <>
              <span className="text-sm text-slate-400">
                你已有一张该场次的票（{myTicket.seats} 张），加入后这张票算进房间
              </span>
              <button className="btn btn-primary" onClick={handleJoin}>用我的票加入</button>
            </>
          ) : (
            <>
              <span className="text-sm text-slate-400">加入拼片需要先购买该场次的电影票</span>
              <Link className="btn btn-primary"
                to={`/movie/${scre?.movie_id}?screening=${scre?.id}`}>
                先去购票
              </Link>
            </>
          )}
        </div>
      )}
      {!joinable && myRes && party.active && (
        <div className="empty">你已在房间里，可在“我的预约”里查看</div>
      )}
      {!party.active && <div className="empty">该场次已开演，房间已结束</div>}
    </div>
  )
}