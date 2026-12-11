// Trang chủ: hiện cổng game online chỉ khi worker bật SHOW_GAME_HUB.
(function () {
  var door = document.getElementById('lp-game-door');
  var doors = document.querySelector('.lp-doors');
  var lede = document.querySelector('.lp-lede');
  var soloLede = 'Tối nay cả làng chơi gì? Ngồi cùng bàn và bốc vai Ma Sói trên điện thoại — có quản trò và bảng xếp hạng mùa.';

  function solo() {
    door?.remove();
    doors?.classList.add('lp-doors--solo');
    if (lede) lede.textContent = soloLede;
  }

  fetch('/api/site', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (cfg) {
      var url = cfg && cfg.gameHubUrl;
      if (url && door) {
        door.href = url;
        door.hidden = false;
        return;
      }
      solo();
    })
    .catch(solo);
})();