/**
 * App.tsx —— 应用入口：路由表 + 整体布局
 * =====================================
 * 用 react-router-dom 做"单页应用(SPA)"的页面切换：
 *   /login     登录注册页（不套主布局，独立全屏）
 *   /          电影广场（首页）
 *   /movie/:id 电影详情
 *   /stats     热度分析（公开）
 *   /recommend 为你推荐（需登录）
 *   /my        我的预约（需登录）
 *   /admin     影片管理（需管理员）
 * 受保护页面统一用 <RequireAuth> 包一层：没登录就重定向到 /login。
 */
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { ToastProvider } from './toast'
import Navbar from './components/Navbar'
import Login from './pages/Login'
import Movies from './pages/Movies'
import MovieDetail from './pages/MovieDetail'
import MyReservations from './pages/MyReservations'
import Stats from './pages/Stats'
import Recommend from './pages/Recommend'
import Admin from './pages/Admin'
import PartyDetail from './pages/PartyDetail'
import JoinParty from './pages/JoinParty'
import Checkout from './pages/Checkout'

/** 登录保护组件：children 只有登录后才能看到；kind='admin' 时额外校验角色 */
function RequireAuth({ children, kind }: { children: React.ReactNode; kind?: 'admin' }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (kind === 'admin' && user.role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

/** 主布局：顶部导航 + 内容区（登录页之外的页面共用） */
function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col h-full">
      <Navbar />
      <main className="flex-1 p-6 lg:p-10">{children}</main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>   {/* 登录状态：全应用可读 */}
      <ToastProvider> {/* 全局提示条 */}
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            {/* ---- 公开页面 ---- */}
            <Route path="/" element={<Layout><Movies /></Layout>} />
            <Route path="/movie/:id" element={<Layout><MovieDetail /></Layout>} />
            <Route path="/stats" element={<Layout><Stats /></Layout>} />
            {/* SNS 分享落地页：扫码/点链接进入，登录后才能加入 */}
            <Route path="/join" element={<Layout><JoinParty /></Layout>} />
            {/* ---- 登录后才可访问 ---- */}
            <Route path="/recommend" element={<RequireAuth><Layout><Recommend /></Layout></RequireAuth>} />
            <Route path="/my" element={<RequireAuth><Layout><MyReservations /></Layout></RequireAuth>} />
            <Route path="/checkout" element={<RequireAuth><Layout><Checkout /></Layout></RequireAuth>} />
            <Route path="/party/:code" element={<RequireAuth><Layout><PartyDetail /></Layout></RequireAuth>} />
            {/* ---- 仅管理员可访问 ---- */}
            <Route path="/admin" element={<RequireAuth kind="admin"><Layout><Admin /></Layout></RequireAuth>} />
            {/* 404 兜底：其它路径一律回首页 */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  )
}
