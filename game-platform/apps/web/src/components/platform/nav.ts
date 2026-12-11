export interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: string;
  /** Only shown when logged in as REGISTERED */
  member?: boolean;
  /** Show in 5-tab mobile bottom dock */
  dock?: boolean;
  /** Show live unread notification badge */
  badgeKey?: 'notifications';
}

export const PLATFORM_NAV: NavItem[] = [
  { href: '/', label: 'Trang chủ', short: 'Nhà', icon: '🏠', dock: true },
  { href: '/games/', label: 'Trò chơi', short: 'Game', icon: '🎮', dock: true },
  { href: '/rooms/', label: 'Phòng chơi', short: 'Phòng', icon: '🪑', dock: true },
  { href: '/friends/', label: 'Bạn bè', short: 'Bạn bè', icon: '👥', member: true, dock: true },
  { href: '/tournaments/', label: 'Giải đấu', short: 'Giải đấu', icon: '🏆' },
  { href: '/leaderboard/', label: 'Xếp hạng', short: 'BXH', icon: '📊' },
  { href: '/missions/', label: 'Nhiệm vụ', short: 'Nhiệm vụ', icon: '🎯', member: true },
  { href: '/notifications/', label: 'Thông báo', short: 'TB', icon: '🔔', member: true, badgeKey: 'notifications' },
  { href: '/wallet/', label: 'Ví xu', short: 'Ví xu', icon: '🪙', member: true },
  { href: '/profile/', label: 'Hồ sơ', short: 'Tôi', icon: '👤', dock: true },
];

/** Admin accounts see only these: the admin sections plus the tournaments page, where they can open a tournament. */
export const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: '/admin/', label: 'Tổng quan', short: 'Tổng', icon: '📊' },
  { href: '/admin/games/', label: 'Trò chơi', short: 'Game', icon: '🎲' },
  { href: '/admin/users/', label: 'Người dùng', short: 'Người', icon: '👥' },
  { href: '/admin/rooms/', label: 'Phòng', short: 'Phòng', icon: '🚪' },
  { href: '/admin/matches/', label: 'Trận đấu', short: 'Trận', icon: '⚔️' },
  { href: '/admin/reports/', label: 'Báo cáo', short: 'Báo cáo', icon: '🚩' },
  { href: '/tournaments/', label: 'Giải đấu', short: 'Giải', icon: '🏆' },
  { href: '/profile/', label: 'Hồ sơ', short: 'Tôi', icon: '👤' },
];
