/**
 * Movies.tsx —— 电影广场（首页）
 * =====================================
 * 电影列表页，演示了完整的"列表查询四件套"：
 *   搜索关键词 / 类型筛选 / 排序 / 分页 —— 全部由后端 SQL 完成。
 * 还演示了 React 自定义 Hook 的抽法：把"取数据"逻辑抽成 fetchMovies 函数，
 * 筛选条件变化时通过 useEffect 自动重新请求。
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

  // ---- 列表状态 ----
  const [data, setData] = useState<MovieListResp | null>(null) // 接口返回（含 items + total）
  const [genres, setGenres] = useState<string[]>(['全部'])     // 类型下拉框选项
  const [loading, setLoading] = useState(true)

  // ---- 筛选条件（任何一个变化都会触发 useEffect 重新请求）----
  const [search, setSearch] = useState('')
  const [genre, setGenre] = useState('全部')
  const [sort, setSort] = useState('hot')
  const [page, setPage] = useState(1)

  // 首次加载：拉取类型下拉框选项
  useEffect(() => {
    api<string[]>('/meta/genres').then(setGenres).catch(() => {})
  }, [])

  // 核心请求逻辑用 useCallback 包一层（供 useEffect 和"搜索按钮"共用）
  const fetchMovies = useCallback(() => {
    setLoading(true)
    // 把四个筛选条件拼成 query string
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

  // 依赖数组里的任何一个条件变了 → 重新请求列表
  useEffect(fetchMovies, [fetchMovies])

  return (
    <div>
      <h1 className="page-title">电影广场</h1>
      <p className="page-desc">共 {data?.total ?? 0} 部影片在映 · 点开卡片查看详情并预约</p>

      {/* ---- 筛选工具栏 ---- */}
      <div className="toolbar">
        <div className="search-box">
          <input
            placeholder="搜索片名或导演…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }} // 换条件回到第 1 页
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

      {/* ---- 电影卡片网格 ---- */}
      {loading ? (
        <div className="loading">加载中…</div>
      ) : data && data.items.length > 0 ? (
        <div className="movie-grid">
          {data.items.map(m => (
            <div key={m.id} onClick={() => navigate(`/movie/${m.id}`)}>
              <MovieCard movie={m} />
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">没有找到符合条件的电影 🎥</div>
      )}

      {/* ---- 分页器 ---- */}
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
