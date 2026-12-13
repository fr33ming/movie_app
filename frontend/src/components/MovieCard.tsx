/**
 * MovieCard.tsx —— 电影海报卡片组件
 */
import type { Movie } from '../types'
import { BASE_URL } from '../api'

interface Props {
  movie: Movie
}

export default function MovieCard({ movie }: Props) {
  return (
    <div className="movie-card">
      <div
        className="relative flex h-60 items-end p-4"
        style={{ background: movie.poster_color }}
      >
        <img
          src={`${BASE_URL}/movies/${movie.id}/poster`}
          alt={movie.title}
          className="absolute inset-0 w-full h-full object-cover"
          onError={e => (e.currentTarget.style.display = 'none')}
        />
        <span className="absolute left-3 top-3 rounded-full bg-black/45 px-2.5 py-0.5 text-xs">{movie.genre}</span>
      </div>

      <div className="p-3.5 pt-3">
        <div className="mb-2 flex flex-wrap items-center gap-2.5">
          <span className="score-badge">★ {movie.avg_score.toFixed(1)}</span>
          <span className="muted">{movie.duration} 分钟</span>
          <span className="muted">{movie.res_count} 人预约</span>
        </div>
        <h3 className="poster-title">{movie.title}</h3>
        <div className="flex items-center justify-between">
          <span className="price">¥{movie.price.toFixed(0)}</span>
          <span className="muted">{movie.rating_count} 人评分</span>
        </div>
      </div>
    </div>
  )
}
