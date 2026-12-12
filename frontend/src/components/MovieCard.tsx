/**
 * MovieCard.tsx —— 电影海报卡片组件
 * =====================================
 * 列表页 / 推荐页共用的"电影封面"。
 * 项目没有真实图片资源，海报用色块画出来：
 *   底色 = 数据库 poster_color 字段，
 *   上面叠片名大字 + 类型角标，观感类似艺术海报。
 */
import type { Movie } from '../types'
import { BASE_URL } from '../api'

interface Props {
  movie: Movie
  match?: number   // 推荐页传入"匹配度百分比"，普通列表不传则不显示
  reason?: string  // 推荐理由文案
}

export default function MovieCard({ movie, match, reason }: Props) {
  return (
    <div className="cursor-pointer overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
      {/* ---- "海报"区域 ---- */}
      <div
        className="relative flex h-60 items-end p-4"
        style={{ background: movie.poster_color }}
      >
        {/* 海报图片：从后端 movie.poster 字段取（GET /movies/:id/poster），
            加载失败时隐藏，露出底层的 poster_color 纯色底 */}
        <img
          src={`${BASE_URL}/movies/${movie.id}/poster`}
          alt={movie.title}
          className="absolute inset-0 w-full h-full object-cover"
          onError={e => (e.currentTarget.style.display = 'none')}
        />
        <span className="absolute left-3 top-3 rounded-full bg-black/45 px-2.5 py-0.5 text-xs">{movie.genre}</span>
        
        {/* 推荐页专属：右上角匹配度徽章 */}
        {match !== undefined && (
          <span className="absolute right-3 top-3 rounded-full bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-500">{match}% 匹配</span>
        )}
      </div>

      {/* ---- 信息区域 ---- */}
      <div className="p-3.5 pt-3">
        <div className="mb-2 flex flex-wrap items-center gap-2.5">
          <span className="score-badge">★ {movie.avg_score.toFixed(1)}</span>
          <span className="muted">{movie.duration} 分钟</span>
          <span className="muted">🔥 {movie.res_count} 人预约</span>
        </div>
        <h3 className="poster-title">{movie.title}</h3>
        {reason && <p className="mb-2 text-[12.5px] text-amber-500">{reason}</p>}
        <div className="flex items-center justify-between">
          <span className="price">¥{movie.price.toFixed(0)}</span>
          <span className="muted">{movie.rating_count} 人评分</span>
        </div>
      </div>
    </div>
  )
}
