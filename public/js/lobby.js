const socket = io();
const statusDiv = document.getElementById("status");

// --- 対戦人数ボタンのクリック処理 ---
document.querySelectorAll(".select-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const num = parseInt(btn.dataset.num);
    console.log(`🎮 ${num}人プレイルームを要求中...`);
    
    socket.emit("selectPlayers", num);

    statusDiv.textContent = `${num}人対戦ルームを作成中... 他のプレイヤーを待っています`;
  });
});

// --- ルーム準備完了時 ---
socket.on("roomReady", roomId => {
  console.log(`🚀 ルーム準備完了: ${roomId}`);
  statusDiv.textContent = "全員そろいました！ゲーム開始！";

  // 少し待ってから game.html に遷移（安定のため）
  setTimeout(() => {
    const url = `/game.html?room=${encodeURIComponent(roomId)}`;
    console.log(`➡️ ゲーム画面へ遷移: ${url}`);
    window.location.href = url;
  }, 1200);
});

// --- 接続確認用 ---
socket.on("connect", () => {
  console.log(`✅ サーバーに接続しました: ${socket.id}`);
});

socket.on("disconnect", () => {
  console.warn("⚠️ サーバーとの接続が切断されました。");
  statusDiv.textContent = "接続が切れました。ページを再読み込みしてください。";
});
