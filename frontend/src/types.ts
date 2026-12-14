/**
 * types.ts —— 全局 TypeScript 类型定义
 * =====================================
 * 前后端通过 JSON 通信，这里把后端返回的数据结构"翻译"成 TS 接口，
 * 写代码时有自动补全和类型检查，能提前发现字段名写错等问题。
 */

/** 登录用户信息（对应后端 user 表） */
export interface User {
  id: number
  username: string
  nickname: string
  role: 'user' | 'admin' // 普通用户 / 管理员
}

/** 电影卡片/列表项（对应后端统计视图 v_movie_stats 的返回） */
export interface Movie {
  id: number
  title: string
  genre: string          // 类型：科幻/动作/喜剧……
  duration: number       // 片长（分钟）
  price: number          // 票价（元）
  director: string
  description: string
  poster_color: string   // 海报主题色（十六进制）
  res_count: number      // 有效预约量（来自视图）
  avg_score: number      // 平均评分 0~10（来自视图）
  rating_count: number   // 评分人数
  revenue: number        // 票房（消费总额）
  hot_score?: number     // 综合热度分 0~100（预约60% + 口碑40%）
  ratings?: Rating[]     // 仅详情接口返回：该电影的评分列表
}

/** 一条评分记录 */
export interface Rating {
  id: number
  score: number          // 1~10
  comment: string
  created_at: string
  nickname: string       // 评分用户的昵称
  username: string
}

/** 一条预约记录（"我的预约"页用） */
export interface Reservation {
  id: number
  screening_id: number     // 购买的场次
  party_id: number | null  // 所属拼片房间，null=单独购票
  show_time: string      // 场次时间
  seats: number          // 票数
  total_price: number    // 消费总额
  status: '已预约' | '已结束' | '已取消'
  created_at: string
  movie_id: number
  title: string
  genre: string
  poster_color: string
  duration: number
  cinema_name: string    // 影城名
  room_name: string      // 影厅名
}

/** 一个未开演的场次 */
export interface Screening {
  id: number
  movie_id: number
  start_time: string
  seats_total: number
  seats_booked: number
  room_max: number       // 房间最多人数（0=不限，按座位数兑底）
  seats_left: number
  cinema_id: number
  cinema_name: string
  room_name: string
}

/** 场次座位图（选座购票用） */
export interface Seat {
  row: number          // 排号（1 起）
  col: number          // 座位号（1 起，跳号处即过道）
  status: '空' | '售'
  mine: boolean        // 是否当前用户自己买的座
  party_by: string | null  // 拼片房间队友昵称（拼片上下文才返回，tooltip 用）
}

export interface SeatMap {
  screening_id: number
  rows: number         // 总排数
  cols: number         // 每排最大座位号（渲染宽度，跳号处留过道）
  seats: Seat[]
}

/** 拼片房间的成员（= 挂在房间里的预约） */
export interface PartyMember {
  id: number
  seats: number
  total_price: number
  nickname: string
  username: string
}

/** 拼片房间详情（房间页/加入落地页用） */
export interface PartyDetail {
  id: number
  token: string          // 分享令牌（邀请链接唯一标识）
  created_at: string
  screening_id: number
  active: boolean        // 房间是否有效：场次未开演 = true（后端实时推导，无落库状态）
  screening: Screening & { title: string; price: number; poster_color: string }
  members: PartyMember[]
  seats_booked: number
}

/** 我参与的拼片（“我的预约”页用） */
export interface MyParty {
  id: number
  token: string
  start_time: string
  title: string
  cinema_name: string
  room_name: string
}

/** 电影列表接口的返回结构（含分页信息） */
export interface MovieListResp {
  total: number
  page: number
  page_size: number
  items: Movie[]
}

/** 影城（排片弹窗的影城下拉框用） */
export interface Cinema {
  id: number
  name: string
  address: string
  district: string
  room_count: number
}

/** 影厅（管理员排片弹窗用） */
export interface Room {
  id: number
  name: string
  seats_total: number
}

/** 管理员视角的一条排片（影片管理弹窗里的场次列表项） */
export interface AdminScreening {
  id?: number            // 已入库的场次才有 id；新排的为空
  room_id: number
  cinema_id: number
  cinema_name: string
  room_name: string
  date: string           // "YYYY-MM-DD"
  start: string          // "HH:MM"
  end: string            // "HH:MM"
}

/** 某影厅某天的已排场次（排片时间轴的灰色长条） */
export interface OccupiedSlot {
  id: number
  movie_id: number
  title: string
  start: number          // 相对当日 08:00 的分钟数（跨零点 > 960）
  end: number
}
