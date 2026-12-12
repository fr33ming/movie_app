/**
 * Navbar.tsx —— 顶部导航栏
 */
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <header className="sticky top-0 z-50 flex items-center gap-3 border-b border-slate-800 bg-slate-950/95 px-6 py-4 backdrop-blur-sm">
      <div className="text-lg cursor-pointer" onClick={() => navigate('/')}>
        <b>影约</b>
      </div>

      <nav className="flex flex-1 gap-2">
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
