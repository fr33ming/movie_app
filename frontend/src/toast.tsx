/**
 * toast.tsx —— 全局提示条
 */
import { createContext, useCallback, useContext, useRef, useState } from 'react'

interface ToastItem {
  id: number
  text: string
  type: 'success' | 'error'
}

const ToastContext = createContext<(text: string, type?: 'success' | 'error') => void>(() => {})

export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    const id = ++seq.current
    setItems(list => [...list, { id, text, type }])
    setTimeout(() => setItems(list => list.filter(t => t.id !== id)), 2500)
  }, [])

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div className="fixed left-1/2 top-[70px] z-[99] flex -translate-x-1/2 flex-col gap-2">
        {items.map(t => (
          <div key={t.id}
            className={`toast ${t.type === 'success'
              ? 'border border-emerald-500/40 bg-[#10281e] text-emerald-400'
              : 'border border-rose-500/40 bg-[#2c1218] text-rose-500'}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
