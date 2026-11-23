/**
 * MovieCard.tsx —— 电影海报卡片组件
 * =====================================
 * 列表页 / 推荐页共用的"电影封面"。
 * 项目没有真实图片资源，海报用【纯 CSS 渐变】画出来：
 *   底色 = 数据库 poster_color 字段 → 和一个变亮的副本色组成对角渐变，
 *   上面叠片名大字 + 类型角标，观感类似艺术海报。
 */
import type { Movie } from '../types'

/** 工具函数：把 '#336699' 这样的十六进制颜色整体调亮 amount（0~255） */
function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)                       // '#336699' -> 3364249
  const r = Math.min(255, (n >> 16) + amount)                // 取红色分量并加亮
  const g = Math.min(255, ((n >> 8) & 0xff) + amount)
  const b = Math.min(255, (n & 0xff) + amount)
  return `rgb(${r},${g},${b})`
}

interface Props {
  movie: Movie
  match?: number   // 推荐页传入"匹配度百分比"，普通列表不传则不显示
  reason?: string  // 推荐理由文案
}

export default function MovieCard({ movie, match, reason }: Props) {
  return (
    <div className="movie-card">
      {/* ---- 渐变"海报"区域 ---- */}
      <div
        className="movie-poster"
        style={{
          background: `linear-gradient(135deg, ${movie.poster_color} 20%, ${lighten(movie.poster_color, 60)} 100%)`,
        }}
      >
        <span className="poster-genre">{movie.genre}</span>
        <h3 className="poster-title">{movie.title}</h3>
        {/* 推荐页专属：右上角匹配度徽章 */}
        {match !== undefined && <span className="match-badge">{match}% 匹配</span>}
      </div>

      {/* ---- 信息区域 ---- */}
      <div className="movie-info">
        <div className="movie-meta">
          <span className="score-badge">★ {movie.avg_score.toFixed(1)}</span>
          <span className="muted">{movie.duration} 分钟</span>
          <span className="muted">🔥 {movie.res_count} 人预约</span>
        </div>
        {reason && <p className="movie-reason">{reason}</p>}
        <div className="movie-bottom">
          <span className="price">¥{movie.price.toFixed(0)}</span>
          <span className="muted">{movie.rating_count} 人评分</span>
        </div>
      </div>
    </div>
  )
}
