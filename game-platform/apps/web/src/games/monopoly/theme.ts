import type { GroupId, Tile } from '@gp/shared/games/monopoly/index';

export const TOKENS = ['🐷', '🐶', '🐱', '🦊', '🐸', '🐼'];
export const SEAT_COLORS = ['#e74c3c', '#2f7de1', '#1f9d55', '#e08a00', '#8e44ad', '#0f8f80'];
export const GROUPS: Record<GroupId, [string, string]> = {
  brown: ['#a0522d', 'Nâu'], skyblue: ['#35b8e8', 'Xanh trời'], pink: ['#e25595', 'Hồng'], orange: ['#f08a1d', 'Cam'],
  red: ['#e0453a', 'Đỏ'], yellow: ['#f2c230', 'Vàng'], green: ['#2e9e5b', 'Xanh lá'], blue: ['#3f62d9', 'Xanh dương'],
};
export const ICONS: Record<Tile['type'], string> = {
  start: '⬅️', jail: '🔒', 'free-parking': '🅿️', 'go-to-jail': '🚓', chance: '❓', community: '🎁', tax: '💰', railroad: '🚆', utility: '⚡', property: '🏠',
};

/** Board label (short enough for a 28px square on a phone) and picture, by full tile name. */
export const PLACES: Record<string, [string, string]> = {
  'Cà Mau': ['Cà Mau', '🦀'], 'Bạc Liêu': ['Bạc Liêu', '🌾'], 'Thuế đô thị': ['Thuế', '💰'], 'Ga Sài Gòn': ['Ga SG', '🚆'],
  'Vĩnh Long': ['Vĩnh Long', '🍊'], 'Châu Đốc': ['Châu Đốc', '🐟'], 'Cần Thơ': ['Cần Thơ', '🛶'],
  'Buôn Ma Thuột': ['Ban Mê', '☕'], 'Thủy điện Hòa Bình': ['Hòa Bình', '⚡'], Pleiku: ['Pleiku', '🌄'], 'Đà Lạt': ['Đà Lạt', '🌸'],
  'Ga Đà Nẵng': ['Ga ĐN', '🚆'], 'Quy Nhơn': ['Quy Nhơn', '🏖️'], 'Mũi Né': ['Mũi Né', '🏜️'], 'Nha Trang': ['Nha Trang', '🐠'],
  'Huế': ['Huế', '👑'], 'Phong Nha': ['Phong Nha', '⛰️'], 'Hội An': ['Hội An', '🏮'], 'Ga Hà Nội': ['Ga HN', '🚆'],
  'Sa Pa': ['Sa Pa', '🏔️'], 'Hà Giang': ['Hà Giang', '🛵'], 'Nước sạch Sông Đà': ['Sông Đà', '💧'], 'Vịnh Hạ Long': ['Hạ Long', '⛵'],
  'Vũng Tàu': ['Vũng Tàu', '⚓'], 'Phú Quốc': ['Phú Quốc', '🏝️'], 'Đà Nẵng': ['Đà Nẵng', '🐉'], 'Sân bay Nội Bài': ['Nội Bài', '✈️'],
  'Hà Nội': ['Hà Nội', '🏯'], 'Thuế xa xỉ': ['Thuế', '💎'], 'TP. Hồ Chí Minh': ['TP.HCM', '🏙️'],
  'Quỹ cộng đồng': ['Cộng đồng', '🎁'], 'Cơ hội': ['Cơ hội', '❓'],
};
