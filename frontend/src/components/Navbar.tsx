/**
 * Navbar.tsx —— 顶部导航栏
 * =====================================
 * 展示 logo、页面链接、登录状态。
 * "管理"入口只有 admin 角色才显示（角色权限控制的最直观体现）。
 * 未登录时只显示"电影/热度分析"两个公开页面 + 登录按钮。
 */
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/login') // 退出后回登录页
  }

  // NavLink 会给当前选中的链接自动加 "active" class（配合 CSS 高亮）
  return (
    <header className="sticky top-0 z-50 flex items-center gap-3 p-5 bg-slate-950">
      <div className="text-lg cursor-pointer" onClick={() => navigate('/')}>
        🎬 <b>影约</b>
      </div>

      <nav className="flex flex-1 gap-3">
        <NavLink to="/" className={({ isActive }) => `rounded-lg px-4 py-2 text-sm transition-colors hover:bg-slate-700 ${isActive ? 'bg-slate-700' : 'text-slate-400'}`}>电影广场</NavLink>
        <NavLink to="/stats" className={({ isActive }) => `rounded-lg px-4 py-2 text-sm transition-colors hover:bg-slate-700 ${isActive ? 'bg-slate-700' : 'text-slate-400'}`}>热度分析</NavLink>
        {user && <NavLink to="/recommend" className={({ isActive }) => `rounded-lg px-4 py-2 text-sm transition-colors hover:bg-slate-700 ${isActive ? 'bg-slate-700' : 'text-slate-400'}`}>为你推荐</NavLink>}
        {user && <NavLink to="/my" className={({ isActive }) => `rounded-lg px-4 py-2 text-sm transition-colors hover:bg-slate-700 ${isActive ? 'bg-slate-700' : 'text-slate-400'}`}>我的预约</NavLink>}
        {user?.role === 'admin' && <NavLink to="/admin" className={({ isActive }) => `rounded-lg px-4 py-2 text-sm transition-colors hover:bg-slate-700 ${isActive ? 'bg-slate-700' : 'text-slate-400'}`}>影片管理</NavLink>}
      </nav>

      <div className="flex items-center text-sm gap-3">
        {user ? (
          <>
            <span className="avatar">{user.nickname.slice(0, 1)}</span>
            <span>{user.nickname}</span>
            <button className="btn btn-ghost" onClick={handleLogout}>退出</button>
          </>
        ) : (
          <button className="btn btn-primary" onClick={() => navigate('/login')}>
            登录 / 注册
          </button>
        )}
      </div>
    </header>
  )
}
