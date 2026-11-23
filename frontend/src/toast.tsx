/**
 * toast.tsx —— 极简全局提示条（Toast）
 * =====================================
 * 任何页面调用 showToast('预约成功') 都会在屏幕顶部弹出提示，2 秒后自动消失。
 * 实现：React Context 把 showToast 函数共享给所有组件（用法见 App.tsx 中的 <ToastProvider>）。
 */
import { createContext, useCallback, useContext, useRef, useState } from 'react'

interface ToastItem {
  id: number
  text: string
  type: 'success' | 'error'
}

// Context 里只放一个函数：showToast(text, type)
const ToastContext = createContext<(text: string, type?: 'success' | 'error') => void>(() => {})

/** 任意组件里 const toast = useToast(); toast('已保存') 即可弹出提示 */
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0) // 自增 ID：用来在列表中定位并移除某条提示

  // useCallback 缓存函数引用，避免 Provider 重渲染导致子组件跟着重渲染
  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    const id = ++seq.current
    setItems(list => [...list, { id, text, type }])
    // 2.5 秒后自动移除这条提示
    setTimeout(() => setItems(list => list.filter(t => t.id !== id)), 2500)
  }, [])

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {/* 提示条渲染在页面顶层，固定定位在顶部中间 */}
      <div className="toast-wrap">
        {items.map(t => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            {t.type === 'success' ? '✅ ' : '⚠️ '}
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
