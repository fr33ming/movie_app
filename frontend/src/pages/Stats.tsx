/**
 * Stats.tsx —— 热度分析页（数据可视化大屏）
 * =====================================
 * 用 recharts 图表库展示四类统计（全部来自后端统计接口）：
 *   1. 总览 KPI 卡片：电影数 / 有效预约 / 总票房 / 平均评分
 *   2. 热度榜柱状图：Top10 电影的综合热度分（预约量60% + 口碑40% 加权）
 *   3. 类型分布饼图：各类型的有效预约量占比
 *   4. 近 30 天趋势折线图：每日预约量与消费金额（双轴）
 *   5. 明细表格：热度榜完整数据
 */
import { useEffect, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api } from '../api'
import type { GenreStat, Movie, Overview, TrendPoint } from '../types'

/** 各类型的饼图配色（与电影海报色呼应） */
const GENRE_COLORS = ['#f59e0b', '#f43f5e', '#3b82f6', '#34d399', '#a78bfa', '#fb923c', '#22d3ee', '#f472b6']

export default function Stats() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [hot, setHot] = useState<Movie[]>([])          // 热度榜（取前 12）
  const [genre, setGenre] = useState<GenreStat[]>([])  // 类型分布
  const [trend, setTrend] = useState<TrendPoint[]>([]) // 30 天趋势

  // 四个统计接口并行请求，互不阻塞
  useEffect(() => {
    api<Overview>('/stats/overview').then(setOverview)
    api<Movie[]>('/stats/hot?limit=12').then(setHot)
    api<GenreStat[]>('/stats/genre').then(setGenre)
    api<TrendPoint[]>('/stats/trend?days=30').then(setTrend)
  }, [])

  if (!overview) return <div className="loading">加载中…</div>

  return (
    <div>
      <h1 className="page-title">热度分析</h1>
      <p className="page-desc">基于预约量、评分、消费金额的全站数据看板 · 实时统计</p>

      {/* ============ 1. 总览 KPI 卡片 ============ */}
      <div className="kpi-grid">
        <div className="kpi-card"><div className="label">在映电影</div>
          <div className="value">{overview.movie_count}</div><div className="sub">部</div></div>
        <div className="kpi-card"><div className="label">有效预约</div>
          <div className="value">{overview.res_count}</div><div className="sub">单（不含已取消）</div></div>
        <div className="kpi-card"><div className="label">平台票房</div>
          <div className="value">¥{overview.total_revenue.toFixed(0)}</div><div className="sub">累计消费金额</div></div>
        <div className="kpi-card"><div className="label">全站平均评分</div>
          <div className="value">{overview.avg_score.toFixed(1)}</div>
          <div className="sub">{overview.rating_count} 条评分</div></div>
      </div>

      {/* ============ 2 & 3. 热度榜柱状图 + 类型分布饼图 ============ */}
      <div className="chart-grid">
        <div className="chart-card">
          <h3>电影热度 Top10<small>预约量 60% + 口碑 40% 加权</small></h3>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={hot} margin={{ top: 4, right: 8, left: -18, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#252c3d" />
              {/* X 轴：片名（文字太长时倾斜 30° 防止重叠） */}
              <XAxis dataKey="title" tick={{ fill: '#8b93a7', fontSize: 11 }}
                angle={-30} textAnchor="end" interval={0} />
              <YAxis tick={{ fill: '#8b93a7', fontSize: 12 }} />
              <Tooltip contentStyle={{ background: '#1a2030', border: '1px solid #252c3d', borderRadius: 8 }}
                formatter={(v: any) => [`热度 ${v}`, '']} />
              {/* 每根柱子按类型配色（Cell 数组） */}
              <Bar dataKey="hot_score" radius={[6, 6, 0, 0]} maxBarSize={42}>
                {hot.map((m, i) => (
                  <Cell key={m.id} fill={GENRE_COLORS[i % GENRE_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <h3>类型分布<small>按有效预约量占比</small></h3>
          <ResponsiveContainer width="100%" height={320}>
            <PieChart>
              <Pie
                data={genre}
                dataKey="res_count"    // 扇形大小 = 该类型预约量
                nameKey="genre"        // 扇形标签 = 类型名
                innerRadius={62}       // 内半径：做成环形图更好看
                outerRadius={110}
                paddingAngle={3}
                label={(e: any) => `${e.genre} ${(e.percent * 100).toFixed(0)}%`}
              >
                {/* 同样按索引循环配色 */}
                {genre.map((g, i) => <Cell key={g.genre} fill={GENRE_COLORS[i % GENRE_COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: '#1a2030', border: '1px solid #252c3d', borderRadius: 8 }}
                formatter={(v: any, n: any) => [`${v} 单预约`, n]} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ============ 4. 近 30 天趋势折线图（双轴：量 + 金额） ============ */}
      {/* 注意：这里不用 recharts 自带的 <Legend/> —— v3.11 中它与全宽容器组合
          会导致图表塌陷成 14×14（已实测复现的缺陷），改用两行手写 HTML 图例 */}
      <div className="chart-card wide" style={{ marginBottom: 22 }}>
        <h3>近 30 天预约趋势<small>折线=每日预约单数，虚线=每日消费金额（¥）</small></h3>
        {/* 手写图例（替代 recharts Legend） */}
        <div style={{ display: 'flex', gap: 18, marginBottom: 6, fontSize: 13 }}>
          <span><span style={{ color: '#f59e0b' }}>━</span> 预约单数（左轴）</span>
          <span><span style={{ color: '#3b82f6' }}>╌</span> 消费金额 ¥（右轴）</span>
        </div>
        {/* key={trend.length}：数据到达后强制重建图表，确保按真实容器尺寸渲染 */}
        <ResponsiveContainer key={trend.length} width="100%" height={280}>
          <LineChart data={trend} margin={{ top: 4, right: 16, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#252c3d" />
            <XAxis dataKey="day" tick={{ fill: '#8b93a7', fontSize: 11 }} interval={4} />
            {/* 左轴：预约单数 */}
            <YAxis yAxisId="cnt" tick={{ fill: '#8b93a7', fontSize: 12 }} allowDecimals={false} />
            {/* 右轴：消费金额 */}
            <YAxis yAxisId="rev" orientation="right" tick={{ fill: '#8b93a7', fontSize: 12 }} />
            <Tooltip contentStyle={{ background: '#1a2030', border: '1px solid #252c3d', borderRadius: 8 }} />
            <Line yAxisId="cnt" type="monotone" dataKey="count" name="预约单数"
              stroke="#f59e0b" strokeWidth={2.5} dot={false} />
            <Line yAxisId="rev" type="monotone" dataKey="revenue" name="消费金额 ¥"
              stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="5 4" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* ============ 5. 热度明细表格 ============ */}
      <div className="chart-card wide">
        <h3>热度榜明细</h3>
        <table className="table">
          <thead>
            <tr><th>#</th><th>片名</th><th>类型</th><th>预约量</th>
              <th>平均分</th><th>评分人数</th><th>票房 ¥</th><th>热度分</th></tr>
          </thead>
          <tbody>
            {hot.map((m, i) => (
              <tr key={m.id}>
                <td style={{ color: i < 3 ? 'var(--accent)' : 'var(--muted)', fontWeight: i < 3 ? 'bold' : 'normal' }}>
                  {i + 1}
                </td>
                <td>{m.title}</td>
                <td><span className="chip chip-gold">{m.genre}</span></td>
                <td>{m.res_count}</td>
                <td>{m.avg_score.toFixed(1)}</td>
                <td>{m.rating_count}</td>
                <td>{m.revenue?.toFixed(0)}</td>
                <td style={{ color: 'var(--accent)', fontWeight: 'bold' }}>{m.hot_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
