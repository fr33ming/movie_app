/**
 * Recommend.tsx —— 为你推荐页
 * =====================================
 * 展示后端个性化推荐接口的返回结果。
 * 每张卡片带"匹配度百分比"和"推荐理由"，
 * 让推荐结果可解释（这也是课程答辩时讲算法的重点页面）。
 * 顶部有"刷新推荐"按钮：因为推荐基于你的最新行为，预约/评分后再点会变化。
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import type { RecommendItem } from '../types'
import MovieCard from '../components/MovieCard'

export default function Recommend() {
  const [items, setItems] = useState<RecommendItem[]>([])
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  const fetchRec = useCallback(() => {
    setLoading(true)
    api<RecommendItem[]>('/recommend?top=8')
      .then(setItems)
      .finally(() => setLoading(false))
  }, [])
  useEffect(fetchRec, [fetchRec])

  return (
    <div>
      <h1 className="page-title">为你推荐 🎯</h1>
      <p className="page-desc">
        基于你的评分、预约与消费行为构建的偏好画像 · 
        <button className="btn btn-sm btn-ghost" onClick={fetchRec} style={{ marginLeft: 8 }}>
          🔄 刷新推荐
        </button>
      </p>

      {loading ? (
        <div className="loading">正在为你挑选…</div>
      ) : items.length === 0 ? (
        <div className="empty">暂时没有可以推荐的新片了，去看过的经典也不错～</div>
      ) : (
        <div className="movie-grid">
          {items.map(m => (
            <div key={m.id} onClick={() => navigate(`/movie/${m.id}`)}>
              <MovieCard movie={m} match={m.match} reason={m.reason} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
