/**
 * Board and card data ported from g-rtejaskumar/Monopoly-Board-Game (src/game/boardData.ts, cards.ts),
 * used with the author's permission (see THIRD_PARTY_NOTICES.md). Names and texts translated to Vietnamese.
 */
export type TileType = 'start' | 'property' | 'railroad' | 'utility' | 'chance' | 'community' | 'tax' | 'jail' | 'free-parking' | 'go-to-jail';
export type GroupId = 'brown' | 'skyblue' | 'pink' | 'orange' | 'red' | 'yellow' | 'green' | 'blue';

export interface Tile {
  name: string;
  type: TileType;
  group?: GroupId;
  price?: number;
  /** property: [base, 1..4 houses, hotel]; railroad: [1..4 owned]; utility: [dice × (1 owned), dice × (2 owned)] */
  rent?: number[];
  mortgage?: number;
  houseCost?: number;
  tax?: number;
}

const P = (name: string, group: GroupId, price: number, houseCost: number, rent: number[]): Tile =>
  ({ name, type: 'property', group, price, rent, mortgage: Math.round(price / 2), houseCost });
const R = (name: string): Tile => ({ name, type: 'railroad', price: 200, rent: [25, 50, 100, 200], mortgage: 100 });
const U = (name: string): Tile => ({ name, type: 'utility', price: 150, rent: [4, 10], mortgage: 75 });
const community: Tile = { name: 'Quỹ cộng đồng', type: 'community' };
const chance: Tile = { name: 'Cơ hội', type: 'chance' };

export const TILES: readonly Tile[] = [
  { name: 'Xuất phát', type: 'start' },
  P('Cà Mau', 'brown', 60, 50, [2, 10, 30, 90, 160, 250]),
  community,
  P('Bạc Liêu', 'brown', 80, 50, [4, 20, 60, 180, 320, 450]),
  { name: 'Thuế đô thị', type: 'tax', tax: 200 },
  R('Ga Sài Gòn'),
  P('Vĩnh Long', 'skyblue', 100, 50, [6, 30, 90, 270, 400, 550]),
  chance,
  P('Châu Đốc', 'skyblue', 100, 50, [6, 30, 90, 270, 400, 550]),
  P('Cần Thơ', 'skyblue', 120, 50, [8, 40, 100, 300, 450, 600]),
  { name: 'Nhà tù', type: 'jail' },
  P('Buôn Ma Thuột', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  U('Thủy điện Hòa Bình'),
  P('Pleiku', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  P('Đà Lạt', 'pink', 160, 100, [12, 60, 180, 500, 700, 900]),
  R('Ga Đà Nẵng'),
  P('Quy Nhơn', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  community,
  P('Mũi Né', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  P('Nha Trang', 'orange', 200, 100, [16, 80, 220, 600, 800, 1000]),
  { name: 'Bãi đỗ xe', type: 'free-parking' },
  P('Huế', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  chance,
  P('Phong Nha', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  P('Hội An', 'red', 240, 150, [20, 100, 300, 750, 925, 1100]),
  R('Ga Hà Nội'),
  P('Sa Pa', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  P('Hà Giang', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  U('Nước sạch Sông Đà'),
  P('Vịnh Hạ Long', 'yellow', 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { name: 'Vào tù', type: 'go-to-jail' },
  P('Vũng Tàu', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  P('Phú Quốc', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  community,
  P('Đà Nẵng', 'green', 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  R('Sân bay Nội Bài'),
  chance,
  P('Hà Nội', 'blue', 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { name: 'Thuế xa xỉ', type: 'tax', tax: 100 },
  P('TP. Hồ Chí Minh', 'blue', 400, 200, [50, 200, 600, 1400, 1700, 2000]),
];

export const JAIL_TILE = 10;
export const START_CASH = 1500;
export const START_BONUS = 200;
export const JAIL_FINE = 50;

export const groupTiles = (group: GroupId): number[] => TILES.flatMap((t, i) => (t.group === group ? [i] : []));
export const isOwnable = (t: Tile): boolean => t.price !== undefined;

export interface Card {
  title: string;
  body: string;
  /** Positive = receive from the bank, negative = pay the bank. */
  amount?: number;
  /** Positive: every other player pays you this. Negative: you pay the bank this × number of other players. */
  each?: number;
  moveTo?: number;
  jail?: true;
  jailCard?: true;
}

const JAIL_CARD: Card = { title: 'Thẻ ra tù miễn phí', body: 'Giữ lại đến khi cần dùng.', jailCard: true };
const GO_JAIL: Card = { title: 'Vào tù ngay', body: 'Đi thẳng vào tù, không qua Xuất phát, không nhận 200đ.', jail: true };

export const DECKS: Record<'chance' | 'community', readonly Card[]> = {
  chance: [
    { title: 'Về ô Xuất phát', body: 'Dạo một vòng về chốn cũ.', moveTo: 0 },
    { title: 'Phạt quá tốc độ', body: 'Bạn bị bắt đua xe trên Cầu Kênh Đào. Nộp 50đ.', amount: -50 },
    { title: 'Ngân hàng chia lãi', body: 'Khoản đầu tư sinh lời. Nhận 120đ.', amount: 120 },
    GO_JAIL,
    JAIL_CARD,
    { title: 'Sửa chữa nhà cửa', body: 'Mái nhà đẹp nhất phố cũng tốn kém: nộp 40đ cho mỗi đối thủ còn chơi.', each: -40 },
    { title: 'Vé mời nhà hát', body: 'Ghế hạng nhất miễn phí. Nhận 80đ.', amount: 80 },
    { title: 'Đến TP. Hồ Chí Minh', body: 'Thành phố sôi động nhất cả nước.', moveTo: 39 },
    { title: 'Trúng số', body: 'Con số may mắn đã về. Nhận 200đ.', amount: 200 },
    { title: 'Du thuyền đêm', body: 'Một tối đáng nhớ, kèm hóa đơn 90đ.', amount: -90 },
  ],
  community: [
    { title: 'Ngân hàng tính nhầm', body: 'Bạn được giữ phần chênh lệch 150đ.', amount: 150 },
    { title: 'Quay số khu phố', body: 'Vé của bạn trúng. Nhận 100đ.', amount: 100 },
    { title: 'Đi khám bệnh', body: 'Khám định kỳ mà đắt bất ngờ. Nộp 80đ.', amount: -80 },
    JAIL_CARD,
    GO_JAIL,
    { title: 'Hoàn thuế', body: 'Thành phố trả lại bạn 130đ.', amount: 130 },
    { title: 'Quỹ tiệc đường phố', body: 'Mỗi người góp cho bạn 40đ.', each: 40 },
    { title: 'Viện phí', body: 'Ngã thang ở sảnh. Nộp 110đ.', amount: -110 },
  ],
};
