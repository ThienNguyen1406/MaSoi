// Vendored from GameNest (https://github.com/absswds/GameNest) @ 2088a9d, Apache-2.0.
// Modified for Game Hub: CommonJS .cjs paths, Vietnamese text. See THIRD_PARTY_NOTICES.md.
// games/drawguess-words.js — word library by category
// Game Hub: replaced the Chinese/English lists with a Vietnamese one (things a Vietnamese friend group can draw
// and guess). `wordsEn` dropped: Game Hub plays in Vietnamese only. Keep words unique across categories.
module.exports = {
  animal: {
    label: 'Con vật',
    words: [
      'mèo', 'chó', 'gà', 'vịt', 'lợn', 'trâu', 'bò', 'dê', 'ngựa', 'thỏ',
      'chuột', 'voi', 'hổ', 'sư tử', 'khỉ', 'gấu', 'gấu trúc', 'hươu cao cổ', 'ngựa vằn', 'cá sấu',
      'rắn', 'rùa', 'ếch', 'cá voi', 'cá heo', 'cá mập', 'bạch tuộc', 'cua', 'tôm hùm', 'sứa',
      'sao biển', 'cá ngựa', 'chim cánh cụt', 'cú mèo', 'đại bàng', 'con công', 'vẹt', 'thiên nga', 'hồng hạc', 'ong',
      'bướm', 'kiến', 'nhện', 'muỗi', 'ốc sên', 'chuồn chuồn', 'đom đóm', 'khủng long', 'kỳ lân', 'rồng',
      'nhím', 'chuột túi', 'lạc đà', 'sóc', 'cáo', 'chó sói', 'hà mã', 'tê giác', 'dơi', 'cá vàng',
      'gà trống', 'bọ rùa', 'sâu róm', 'chim gõ kiến', 'hải cẩu',
    ],
  },
  food: {
    label: 'Món ăn',
    words: [
      'phở', 'bánh mì', 'bún chả', 'bún bò Huế', 'cơm tấm', 'bánh xèo', 'gỏi cuốn', 'nem rán', 'bánh chưng', 'bánh tét',
      'bánh trung thu', 'chè', 'trà sữa', 'cà phê sữa đá', 'xôi', 'bánh cuốn', 'bánh bao', 'trứng vịt lộn', 'mì tôm', 'lẩu',
      'ốc luộc', 'bỏng ngô', 'kem', 'bánh sinh nhật', 'nước mía', 'quả dừa', 'xoài', 'sầu riêng', 'chuối', 'dưa hấu',
      'thanh long', 'chôm chôm', 'măng cụt', 'mít', 'bưởi', 'quả cam', 'quả táo', 'chùm nho', 'quả dứa', 'quả ớt',
      'củ tỏi', 'cà rốt', 'bắp ngô', 'khoai lang', 'trứng ốp la', 'xúc xích', 'gà rán', 'khoai tây chiên', 'bánh tráng trộn', 'sữa chua',
      'kẹo bông', 'kẹo mút', 'bánh quy', 'trà đá', 'rau muống', 'bánh da lợn', 'bánh rán', 'cá kho tộ', 'thịt kho trứng', 'chả giò',
      'hủ tiếu', 'bánh căn', 'mì Quảng', 'cơm rang', 'bắp xào',
    ],
  },
  daily: {
    label: 'Đồ vật',
    words: [
      'cái ô', 'quạt điện', 'điện thoại', 'máy tính', 'ti vi', 'tủ lạnh', 'máy giặt', 'nồi cơm điện', 'ấm đun nước', 'đôi đũa',
      'cái bát', 'cái thìa', 'con dao', 'cái kéo', 'bàn chải đánh răng', 'cái gương', 'cái lược', 'mũ bảo hiểm', 'xe máy', 'xe đạp',
      'ô tô', 'xe buýt', 'máy bay', 'tàu hỏa', 'con thuyền', 'đèn ông sao', 'đèn lồng', 'nón lá', 'áo dài', 'dép tổ ong',
      'ghế nhựa', 'cái chổi', 'cái xô', 'chìa khóa', 'ổ khóa', 'đồng hồ', 'kính mắt', 'cặp sách', 'bút chì', 'cục tẩy',
      'thước kẻ', 'quyển sách', 'cái giường', 'cái gối', 'cái màn', 'bình hoa', 'cây nến', 'cục pin', 'sạc dự phòng', 'tai nghe',
      'cái loa', 'micrô', 'máy ảnh', 'điều khiển ti vi', 'bóng đèn', 'ổ cắm điện', 'cái búa', 'cái thang', 'cần câu', 'con diều',
      'bóng bay', 'quả bóng', 'con quay', 'xích đu', 'va li', 'ví tiền', 'bao lì xì', 'cây thông', 'cái bàn', 'ấm trà',
    ],
  },
  action: {
    label: 'Hoạt động',
    words: [
      'ngủ', 'ăn cơm', 'đánh răng', 'tắm', 'bơi', 'chạy bộ', 'nhảy dây', 'đá bóng', 'đánh cầu lông', 'chơi bóng rổ',
      'câu cá', 'nấu ăn', 'rửa bát', 'quét nhà', 'phơi quần áo', 'hát karaoke', 'nhảy múa', 'chụp ảnh', 'tự sướng', 'đi chợ',
      'mặc cả', 'lái xe máy', 'đạp xe', 'leo núi', 'cắm trại', 'thả diều', 'đánh cờ', 'đọc sách', 'viết thư', 'gọi điện',
      'khóc', 'cười', 'ngáp', 'hắt hơi', 'ngáy', 'đánh nhau', 'ôm nhau', 'vẫy tay', 'trồng cây', 'tưới cây',
      'gói bánh chưng', 'múa lân', 'xem phim', 'chơi game', 'cụng ly', 'đi học', 'tập thể dục', 'đấm bốc', 'lướt sóng', 'nhảy dù',
      'ngồi thiền', 'kéo co', 'trốn tìm', 'bịt mắt bắt dê', 'đánh đàn', 'hái hoa', 'bắt muỗi', 'cạo râu', 'gội đầu', 'trượt cầu trượt',
    ],
  },
  place: {
    label: 'Địa điểm',
    words: [
      'bãi biển', 'núi lửa', 'dòng sông', 'thác nước', 'hang động', 'khu rừng', 'sa mạc', 'hòn đảo', 'ruộng lúa', 'ruộng bậc thang',
      'chợ nổi', 'siêu thị', 'trường học', 'bệnh viện', 'nhà thờ', 'ngôi chùa', 'công viên', 'sở thú', 'rạp chiếu phim', 'sân bay',
      'bến xe', 'ga tàu', 'cây cầu', 'ngã tư', 'cây xăng', 'quán cà phê', 'quán nhậu', 'tiệm cắt tóc', 'thư viện', 'sân vận động',
      'bể bơi', 'khách sạn', 'nhà ma', 'lâu đài', 'kim tự tháp', 'Hồ Gươm', 'Vịnh Hạ Long', 'Chùa Một Cột', 'Cầu Rồng', 'Chợ Bến Thành',
      'Cầu Vàng', 'nhà sàn', 'nhà bếp', 'phòng tắm', 'sân thượng', 'con hẻm', 'vỉa hè', 'mặt trăng', 'vũ trụ', 'nhà tù',
    ],
  },
  idiom: {
    label: 'Thành ngữ',
    words: [
      'đàn gảy tai trâu', 'ếch ngồi đáy giếng', 'nước đổ đầu vịt', 'mèo mù vớ cá rán', 'vẽ rắn thêm chân', 'cưỡi ngựa xem hoa', 'ăn cháo đá bát', 'gậy ông đập lưng ông', 'múa rìu qua mắt thợ', 'nước đến chân mới nhảy',
      'ném đá giấu tay', 'đầu voi đuôi chuột', 'mất bò mới lo làm chuồng', 'cá lớn nuốt cá bé', 'nồi nào úp vung nấy', 'gà trống nuôi con', 'mỡ treo miệng mèo', 'chuột sa chĩnh gạo', 'cháy nhà ra mặt chuột', 'treo đầu dê bán thịt chó',
      'há miệng chờ sung', 'ôm rơm rặm bụng', 'ăn ốc nói mò', 'rung cây dọa khỉ', 'cõng rắn cắn gà nhà', 'kiến tha lâu đầy tổ', 'nuôi ong tay áo', 'chậm như rùa', 'nhanh như chớp', 'khỏe như voi',
      'lên voi xuống chó', 'tham bát bỏ mâm', 'đứng núi này trông núi nọ', 'nghèo rớt mồng tơi', 'trâu chậm uống nước đục', 'thả con săn sắt bắt con cá rô', 'ăn quả nhớ kẻ trồng cây', 'chó cắn áo rách', 'mèo khen mèo dài đuôi', 'vắng chủ nhà gà vọc niêu tôm',
    ],
  },
  movie: {
    label: 'Phim, truyện, trò chơi',
    words: [
      'Doraemon', 'Nobita', 'Xuka', 'Chaien', 'Conan', 'Pikachu', 'Tôn Ngộ Không', 'Trư Bát Giới', 'Đường Tăng', 'Sa Tăng',
      'Thánh Gióng', 'Sơn Tinh Thủy Tinh', 'Thạch Sanh', 'Tấm Cám', 'Ăn khế trả vàng', 'Sọ Dừa', 'Cóc kiện trời', 'Chú Cuội', 'Chị Hằng', 'Thỏ và Rùa',
      'Bạch Tuyết', 'Lọ Lem', 'Nàng tiên cá', 'Người nhện', 'Người dơi', 'Siêu nhân', 'Thủy thủ Mặt Trăng', 'Bảy chú lùn', 'Cô bé quàng khăn đỏ', 'Ba chú heo con',
      'chuột Mickey', 'ông Bụt', 'cô Tiên', 'rắn săn mồi', 'xếp hình', 'cờ cá ngựa', 'ô ăn quan', 'bầu cua', 'Trạng Quỳnh', 'Thằng Bờm',
      'Lạc Long Quân', 'Mị Châu Trọng Thủy', 'Na Tra', 'Táo Quân', 'ma sói', 'Mai An Tiêm', 'Aladdin và cây đèn thần', 'Cây tre trăm đốt', 'Ông già Noel', 'Tí Quậy',
    ],
  },
  internet: {
    label: 'Đời sống hôm nay',
    words: [
      'phát trực tiếp', 'thả tim', 'bấm thích', 'nhắn tin', 'gọi video', 'đặt đồ ăn', 'người giao hàng', 'xe ôm công nghệ', 'quét mã QR', 'chuyển khoản',
      'sống ảo', 'cày phim', 'hóng chuyện', 'thất tình', 'ế', 'trà chanh chém gió', 'cà phê bệt', 'bóc phốt', 'chốt đơn', 'hết pin',
      'rớt mạng', 'đắp mặt nạ', 'tăng ca', 'đi phượt', 'ngủ nướng', 'thức khuya', 'kẹt xe', 'ngập nước', 'nắng nóng', 'mưa bão',
      'mất điện', 'xếp hàng', 'say xe', 'đau bụng', 'ăn vặt', 'giảm cân', 'tập tạ', 'cà khịa', 'gõ phím', 'thần tượng',
      'bàn phím', 'chuột máy tính', 'người máy', 'xe điện', 'ống hút', 'túi ni lông', 'đi làm muộn', 'nghỉ Tết', 'về quê', 'lì xì',
    ],
  },
};
