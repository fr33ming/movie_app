/**
 * JoinParty.tsx —— 拼片加入落地页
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
  const [seats, setSeats] = useState(1)

  useEffect(() => {
    if (!code) { setError('链接缺少邀请标识'); return }
    // 预览接口不需要登录
    api<Party>(`/party/preview?token=${code}`)
      .then(setParty)
      .catch((err: any) => setError(err.message))
  }, [code])

  async function handleJoin() {
    if (!getUser()) {
      navigate('/login', { state: { from: `/join?token=${code}` } })
      return
    }
    try {
      await api('/party/join', 'POST', { token: code, seats })
      toast('已加入拼片')
      navigate(`/party/${party!.id}`)
    } catch (err: any) {
      toast(err.message, 'error')
    }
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
  const roomMax = scre.room_max || scre.seats_total
  // 房间可再约人数 = 取 余座 与 房间人数上限剩余 中较小者
  const canJoin = Math.max(0, Math.min(left, roomMax ? roomMax - party.seats_booked : left))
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
          发起人：{party.owner_nickname} 成员 {party.members.length} 人 · 余 {left} 座
        </div>
        <div className="mt-3">
          <span className={`chip ${party.status === '招募中' ? 'chip-green' : 'chip-red'}`}>{party.status}</span>
        </div>
      </div>

      {party.status === '招募中' && !inRoom ? (
        <div className="flex flex-wrap items-end justify-center gap-3.5 rounded-lg border border-slate-800 bg-slate-900 p-4.5">
          <div className="field">人数
            <input type="number" min={1} max={canJoin || 1} value={seats}
              onChange={e => setSeats(Math.max(1, Math.min(canJoin || 1, Number(e.target.value) || 1)))} />
          </div>
          <button className="btn btn-primary" onClick={handleJoin}>确认加入</button>
        </div>
      ) : (
        <div className="empty">
          {party.status !== '招募中' ? '该房间已解散' : '你已加入该房间'}
          <Link to={`/party/${party.id}`} className="btn btn-sm ml-2">查看房间详情</Link>
        </div>
      )}
    </div>
  )
}