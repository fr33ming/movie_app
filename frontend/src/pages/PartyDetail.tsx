/**
 * PartyDetail.tsx —— 拼片房间详情页
 * =====================================
 * 房主开团后跳到这里，也是别人通过分享链接进入的页面：
 *   - 房间信息：影片、影城/影厅/开场时间、房间码、成员列表、余座
 *   - 分享区：房间码 + 完整链接 + 一键复制（二维码 = 链接的编码，扫的即是它）
 *   - 底部操作：登录用户可凭码加入；未登录引导去登录
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, getUser, BASE_URL } from '../api'
import { useToast } from '../toast'
import type { PartyDetail as Party } from '../types'

export default function PartyDetail() {
  const { id } = useParams()
  const toast = useToast()
  const navigate = useNavigate()
  const me = getUser()

  const [party, setParty] = useState<Party | null>(null)
  const [seats, setSeats] = useState(1)
  const [copied, setCopied] = useState(false)

  const fetchParty = useCallback(() => {
    api<Party>(`/party/${id}`)
      .then(setParty)
      .catch((err: any) => toast(err.message, 'error'))
  }, [id, toast])
  useEffect(fetchParty, [fetchParty])

  /** 分享链接：就是"https://域名/join?code=房间码"，二维码扫的也是它 */
  const shareUrl = party ? `${location.origin}/join?code=${party.code}` : ''

  async function copyShare() {
    try {
      await navigator.clipboard.writeText(`${party!.code}（${shareUrl}）`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast('复制失败，请手动选择文本', 'error')
    }
  }

  /** 加入房间 */
  async function handleJoin() {
    if (!me) {
      toast('请先登录再加入拼片', 'error')
      navigate('/login', { state: { from: `/party/${id}` } })
      return
    }
    try {
      await api('/party/join', 'POST', { code: party!.code, seats })
      toast('已加入拼片，欢迎上车 🎉')
      fetchParty()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  if (!party) return <div className="loading">加载中…</div>

  const scre = party.screening
  const left = scre ? scre.seats_total - party.seats_booked : 0
  const joinable = party.status === '招募中' && !party.members.some(m => m.username === me?.username)

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="page-title">拼片房间</h1>

      {/* 场次信息卡 */}
      <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-900 p-5">
        <div className="relative flex h-[92px] w-[68px] shrink-0 items-end justify-center overflow-hidden rounded-md pb-1.5 text-[11px] text-white/85"
          style={{ background: scre?.poster_color || '#333' }}>
          <img src={`${BASE_URL}/movies/${party.screening?.movie_id}/poster`}
            alt={scre?.title}
            className="absolute inset-0 h-full w-full object-cover"
            onError={e => (e.currentTarget.style.display = 'none')} />
          <span className="relative">{scre?.title}</span>
        </div>
        <div className="flex-1">
          <div className="mb-1.5 text-xl font-bold">{scre?.title}</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-400">
            <span>🕐 <b className="text-slate-100">{scre?.start_time}</b></span>
            <span>📍 {scre?.cinema_name} · {scre?.room_name}</span>
            <span>💺 余 <b className="text-emerald-400">{left}</b> / {scre?.seats_total} 座</span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[13px]">
            <span className={`chip ${party.status === '招募中' ? 'chip-green' : 'chip-red'}`}>{party.status}</span>
            <span className="muted">房主：{party.owner_nickname}</span>
          </div>
        </div>
      </div>

      {/* 分享区：房间码 + 链接 + 一键复制 */}
      <div className="rounded-lg border border-amber-900/50 bg-amber-950/30 p-5">
        <div className="mb-2 text-sm font-bold text-amber-400">📣 邀好友拼片（把链接或房间码发给 TA，点开即可加入）</div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-md bg-slate-950 px-4 py-2 font-mono text-2xl tracking-[0.3em] text-amber-300">
            {party.code}
          </span>
          <button className="btn btn-sm" onClick={copyShare}>
            {copied ? '已复制 ✓' : '复制房间码和链接'}
          </button>
        </div>
        <div className="mt-2 break-all text-[12px] text-slate-500">{shareUrl}</div>
      </div>

      {/* 成员列表 */}
      <div>
        <h2 className="section-title">房间成员（{party.members.length} 人 · 共 {party.seats_booked} 张票）</h2>
        <div className="mt-3 flex flex-col gap-2.5">
          {party.members.map(m => (
            <div className="flex items-center gap-3 rounded-md border border-slate-800 bg-slate-900 px-4 py-3" key={m.id}>
              <span className="avatar">{m.nickname.slice(0, 1)}</span>
              <b>{m.nickname}</b>
              {m.username === party.members[0]?.username && <span className="chip chip-gold">房主</span>}
              <span className="muted ml-auto">{m.seats} 张 · ¥{m.total_price}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 加入操作区 */}
      {joinable && (
        <div className="flex flex-wrap items-end gap-3.5 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
          <div className="field">我要买
            <input type="number" min={1} max={5} value={seats}
              onChange={e => setSeats(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} />
            张（约 ¥{((scre?.price || 0) * seats).toFixed(0)}）
          </div>
          <button className="btn btn-primary" onClick={handleJoin}>加入拼片</button>
          {party.members.some(m => m.username === me?.username) && (
            <span className="muted">你已在房间里</span>
          )}
        </div>
      )}
      {!joinable && party.status === '招募中' && (
        <div className="empty">你已加入该房间，可在"我的预约"里查看</div>
      )}
      {party.status !== '招募中' && <div className="empty">该房间已解散</div>}
    </div>
  )
}