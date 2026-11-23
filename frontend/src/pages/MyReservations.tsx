/**
 * MyReservations.tsx —— 我的预约页
 * =====================================
 * 展示当前登录用户的所有预约记录，按场次时间倒序。
 * 每条记录根据状态渲染不同操作：
 *   已预约 → [标记完成] [取消预约]
 *   已完成 → [去评分]（跳到详情页评分区）
 *   已取消 → 无操作
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useToast } from '../toast'
import type { Reservation } from '../types'

/** 状态 → 徽章样式映射 */
const STATUS_CHIP: Record<string, string> = {
  '已预约': 'chip-blue',
  '已完成': 'chip-green',
  '已取消': 'chip-red',
}

export default function MyReservations() {
  const [list, setList] = useState<Reservation[]>([])
  const toast = useToast()
  const navigate = useNavigate()

  const fetchList = useCallback(() => {
    api<Reservation[]>('/reservations/my').then(setList)
  }, [])
  useEffect(fetchList, [fetchList])

  /** 取消预约：只允许"已预约"状态；成功后刷新列表 */
  async function cancel(id: number) {
    if (!confirm('确定取消这场预约吗？')) return
    try {
      await api(`/reservations/${id}/cancel`, 'PUT')
      toast('已取消预约')
      fetchList()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  /** 标记完成：模拟"看完电影"，完成后可去评分 */
  async function complete(id: number) {
    try {
      await api(`/reservations/${id}/complete`, 'PUT')
      toast('已标记完成，记得评分哦 ⭐')
      fetchList()
    } catch (err: any) {
      toast(err.message, 'error')
    }
  }

  return (
    <div>
      <h1 className="page-title">我的预约</h1>
      <p className="page-desc">共 {list.length} 条记录（已完成的观影会进入你的推荐画像）</p>

      {list.length === 0 && <div className="empty">还没有预约记录，去电影广场逛逛吧 🍿</div>}

      <div className="res-list">
        {list.map(r => (
          <div className="res-item" key={r.id}>
            {/* 迷你渐变海报 */}
            <div className="res-poster" style={{
              background: `linear-gradient(150deg, ${r.poster_color}, #0b0d12)`,
            }}>{r.genre}</div>

            <div className="res-main">
              <div className="title">{r.title}</div>
              <div className="res-meta">
                <span>场次：<b style={{ color: 'var(--text)' }}>{r.show_time}</b></span>
                <span>{r.seats} 张票</span>
                <span className={`chip ${STATUS_CHIP[r.status]}`}>{r.status}</span>
              </div>
            </div>

            <div className="res-money">
              <div className="price">¥{r.total_price}</div>
              <div className="muted">下单 {r.created_at}</div>
            </div>

            <div className="res-actions">
              {r.status === '已预约' && (
                <>
                  <button className="btn btn-sm btn-primary" onClick={() => complete(r.id)}>标记完成</button>
                  <button className="btn btn-sm btn-danger" onClick={() => cancel(r.id)}>取消预约</button>
                </>
              )}
              {r.status === '已完成' && (
                <button className="btn btn-sm btn-primary"
                  onClick={() => navigate(`/movie/${r.movie_id}`)}>去评分</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
