/**
 * Movies.tsx —— 电影广场（首页）
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import type { MovieListResp } from '../types'
import MovieCard from '../components/MovieCard'

const SORTS = [
  { key: 'hot', label: '综合热度' },
  { key: 'score', label: '评分最高' },
  { key: 'newest', label: '最近上映' },
  { key: 'price', label: '票价最低' },
]

export default function Movies() {
  const navigate = useNavigate()

  const [data, setData] = useState<MovieListResp | null>(null)
  const [genres, setGenres] = useState<string[]>(['全部'])
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [genre, setGenre] = useState('全部')
  const [sort, setSort] = useState('hot')
  const [page, setPage] = useState(1)

  useEffect(() => {
    api<string[]>('/meta/genres').then(setGenres).catch(() => {})
  }, [])

  const fetchMovies = useCallback(() => {
    setLoading(true)
    const qs = new URLSearchParams({
      search,
      genre,
      sort,
      page: String(page),
      page_size: '12',
    })
    api<MovieListResp>(`/movies?${qs}`)
      .then(setData)
      .finally(() => setLoading(false))
  }, [search, genre, sort, page])

  useEffect(fetchMovies, [fetchMovies])

  return (
    <div>
      <h1 className="page-title">电影广场</h1>
      <p className="page-desc">共 {data?.total ?? 0} 部影片在映 · 点开卡片查看详情并预约</p>

      <div className="toolbar">
        <div className="search-box">
          <input
            placeholder="搜索片名或导演…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
          />
          <button className="btn" onClick={fetchMovies}>搜索</button>
        </div>
        <select value={genre} onChange={e => { setGenre(e.target.value); setPage(1) }}>
          {genres.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <select value={sort} onChange={e => { setSort(e.target.value); setPage(1) }}>
          {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="loading">
          <span className="spinner" />
          <span className="ml-2 align-middle">加载中…</span>
        </div>
      ) : data && data.items.length > 0 ? (
        <div className="movie-grid">
          {data.items.map(m => (
            <div key={m.id} onClick={() => navigate(`/movie/${m.id}`)}>
              <MovieCard movie={m} />
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">没有找到符合条件的电影</div>
      )}

      {data && data.total > data.page_size && (
        <div className="mt-7 flex items-center justify-center gap-2">
          <button className="btn btn-sm" disabled={page <= 1}
            onClick={() => setPage(p => p - 1)}>上一页</button>
          <span className="text-sm text-slate-400">
            第 {page} 页 / 共 {Math.ceil(data.total / data.page_size)} 页
          </span>
          <button className="btn btn-sm" disabled={page * data.page_size >= data.total}
            onClick={() => setPage(p => p + 1)}>下一页</button>
        </div>
      )}
    </div>
  )
}
