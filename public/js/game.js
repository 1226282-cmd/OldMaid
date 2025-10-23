// === game.js（バグ修正・改良版）===
window.addEventListener("DOMContentLoaded", () => {
  window.OldMaid = (function () {
    const socket = io();
    let playerId = null;
    let roomId = null;
    let playerHand = [];
    let discardPile = [];
    let isMyTurn = false;
    let gameOver = false;
    let clickableLocked = false;
    let leftOpponent = null; // ★ 次に引くべき相手 (ID)
    let leftOpponentCount = 0; // ★ 次に引くべき相手のカード枚数
    let roomPlayers = []; // ★ 部屋の「席順」。ゲーム終了まで固定
    let finishedPlayers = []; // ★ 追加：上がったプレイヤーのIDリスト

    // --- 接続 ---
    socket.on("connect", () => {
      playerId = socket.id;
      log(`🔗 接続完了: ${shortId(playerId)}`);
      const params = new URLSearchParams(window.location.search);
      roomId = params.get("room");
      if (roomId) socket.emit("joinGame", roomId);
    });

    // サーバーが送るログイベントを受け取る
    socket.on("log", (msg) => {
      if (msg) log(msg);
    });

    // --- ルーム情報 ---
    socket.on("roomInfo", ({ players }) => {
      roomPlayers = Array.isArray(players) ? players.slice() : [];
      updateLeftOpponent(); // 席順が決まった時点で更新
      renderAll();
    });

    // --- ゲーム開始 ---
    socket.on("startGame", ({ cards, room }) => {
      roomId = room;
      playerHand = Array.isArray(cards) ? cards.slice() : [];
      gameOver = false;
      isMyTurn = false;
      clickableLocked = false;
      finishedPlayers = []; // ★リセット
      socket.emit("requestSync", roomId);
      renderAll();
      log("🎴 ゲーム開始！カードが配られました。");
    });

    // --- 状態同期 (★ 最も重要なハンドラ) ---
    socket.on("syncState", ({ myHand, others, discard, players, turn, finished }) => {
      playerHand = myHand ? myHand.slice() : [];
      discardPile = Array.isArray(discard) ? discard.slice() : [];
      
      // ★ 修正: players (席順) と finished (上がり) を両方受け取る
      if (Array.isArray(players)) {
        roomPlayers = players.slice();
      }
      finishedPlayers = Array.isArray(finished) ? finished.slice() : [];

      updateLeftOpponent(); // ★ 席順と上がり状態が確定した後に「引くべき相手」を計算
      normalizeAndApplyOpponentsState(others); // ★ 相手のカード枚数を更新
      renderAll();
    });

    // ★ 修正: 個別の updateXXX は syncState に一本化されたため削除
    // socket.on("updateHand", ...);
    // socket.on("updateOpponentCount", ...);
    // socket.on("updateDiscard", ...);

    socket.on("turnInfo", (currentPlayerId) => {
      isMyTurn = currentPlayerId === playerId;
      clickableLocked = false;
      
      // ★ 修正: 自分が上がっていたらターンが来ても「あなたのターン」とは表示しない
      if (finishedPlayers.includes(playerId)) {
        isMyTurn = false;
      }

      log(isMyTurn ? "🔹 あなたのターンです。" : "⏳ 相手のターンです。");
      renderAll();
    });

    // ★ 修正: 'cardPicked' イベントは 'syncState' に統合されたため削除
    // socket.on("cardPicked", ...);

    // --- 上がったプレイヤー処理 ---
    socket.on("playerFinished", (pid) => { // ★ 修正: oppCountsOrState は syncState が担う
      log(pid === playerId ? "🏁 あなたは上がりました！" : `🎯 ${shortId(pid)} が上がりました！`);

      // ★ 修正: finishedPlayers リストに追加
      if (!finishedPlayers.includes(pid)) {
        finishedPlayers.push(pid);
      }

      // ★ 修正: roomPlayers.splice(idx, 1) は「しない」(プレイヤー番号がズレるため)

      // leftOpponent 再計算 (★ 修正: サーバーからの syncState を待つのが確実)
      // updateLeftOpponent();
      // ※サーバーは playerFinished の直後に syncState を送るので、
      // 　クライアント側での個別処理は不要。

      renderHands(); // 画面表示の即時反映
    });

    socket.on("gameOver", ({ loser }) => {
      gameOver = true;
      isMyTurn = false;
      if (loser === playerId) log("💀 あなたがババを持っていました。負けです。");
      else log("🎉 勝利！ババを逃れました！");
      renderAll();
      showRestartButton();
    });

    // --- ★ 修正: 引くべき相手を計算する (サーバーのロジックと一致) ---
    function updateLeftOpponent() {
      if (!roomPlayers.includes(playerId) || roomPlayers.length <= 1) {
        leftOpponent = null;
        leftOpponentCount = 0;
        return;
      }
      
      const myIdx = roomPlayers.indexOf(playerId);
      if (myIdx === -1) { // 自分がリストにいない
        leftOpponent = null;
        leftOpponentCount = 0;
        return;
      }

      // 席順で自分の次からスタート
      let nextIdx = (myIdx + 1) % roomPlayers.length;
      let attempts = 0;

      // 「上がっておらず」かつ「自分ではない」プレイヤーが見つかるまで回す
      while (
        (finishedPlayers.includes(roomPlayers[nextIdx]) || roomPlayers[nextIdx] === playerId) &&
        attempts < roomPlayers.length
      ) {
        nextIdx = (nextIdx + 1) % roomPlayers.length;
        attempts++;
      }

      // 一周して自分しか残っていなかった場合
      if (roomPlayers[nextIdx] === playerId || attempts >= roomPlayers.length) {
         leftOpponent = null;
         leftOpponentCount = 0;
         return;
      }
      
      // 引くべき相手が確定
      leftOpponent = roomPlayers[nextIdx];
      // leftOpponentCount は normalizeAndApplyOpponentsState で更新される
    }

    // サーバーから送られてくる { id: { count } } 形式のデータを使って、
    // leftOpponent (引くべき相手) の手札枚数を更新する
    function normalizeAndApplyOpponentsState(oppData) {
      if (!oppData) return;
      if (!leftOpponent) return; // 引く相手がいないなら何もしない

      // オブジェクト { id: { count } } のみ対応 (★ 修正: 配列対応を削除)
      if (typeof oppData === "object" && !Array.isArray(oppData)) {
        if (oppData[leftOpponent]) {
          leftOpponentCount = typeof oppData[leftOpponent].count === "number"
            ? oppData[leftOpponent].count
            : 0; // 不正な値なら 0
        } else {
          // syncState に leftOpponent が含まれない場合 (例: 相手が切断直後)
          leftOpponentCount = 0;
        }
      }
    }

    // --- プレイヤー番号取得 (★ 修正: roomPlayers が不変なので番号も不変) ---
    function getPlayerNumber(pid) {
      const idx = roomPlayers.indexOf(pid); // 席順配列のインデックス
      return idx !== -1 ? idx + 1 : '?';
    }

    // === 描画 ===
    function renderAll() {
      renderHands();
      renderDiscard();
    }

    function renderHands() {
      const yourHandEl = document.getElementById("playerHand");
      const oppHandEl = document.getElementById("opponentHand");

      // --- 自分の手札 ---
      if (yourHandEl) {
        yourHandEl.innerHTML = '';
        const yourLabel = document.createElement("div");
        yourLabel.className = "hand-label";
        // ★ 修正: 自分が上がったら表示を変える
        const myStatus = finishedPlayers.includes(playerId) ? " (上がり)" : "";
        yourLabel.textContent = `あなた (P${getPlayerNumber(playerId)}${myStatus})`;
        yourHandEl.appendChild(yourLabel);

        const yourCardsDiv = document.createElement("div");
        yourCardsDiv.className = "hand-cards";
        
        if (playerHand.length === 0 && !finishedPlayers.includes(playerId) && !gameOver) {
           // 0枚になったがまだ上がり判定がサーバーから来ていない瞬間
           yourCardsDiv.textContent = "カードなし";
        }

        playerHand.forEach(card => {
          const div = document.createElement("div");
          div.className = "card";
          const rankStr = String(card.rank).padStart(2,"0");
          const suit = (card.suit || "joker").toLowerCase();
          const fileName = suit === "joker" ? "card_joker.png" : `card_${suit}_${rankStr}.png`;
          div.innerHTML = `<img src="/images/${fileName}" class="card-img">`;
          yourCardsDiv.appendChild(div);
        });
        yourHandEl.appendChild(yourCardsDiv);
      }

      // --- 左隣 (★ 修正: 「次に引くべき相手」を表示) ---
      if (oppHandEl) {
        oppHandEl.innerHTML = '';
        if (leftOpponent) {
          const oppLabel = document.createElement("div");
          oppLabel.className = "hand-label";
          // ★ 修正: 上がった相手かどうかも表示
          const oppStatus = finishedPlayers.includes(leftOpponent) ? " (上がり)" : "";
          oppLabel.textContent = `引く相手 (P${getPlayerNumber(leftOpponent)}${oppStatus})`;
          oppHandEl.appendChild(oppLabel);

          const oppCardsDiv = document.createElement("div");
          oppCardsDiv.className = "hand-cards";

          // ★ 修正: 0枚の時と1枚以上の時で表示ロジックを明確に分ける
          if (leftOpponentCount === 0) {
            const emptyNote = document.createElement("div");
            emptyNote.className = "hand-empty";
            // 相手が上がっている場合
            if (finishedPlayers.includes(leftOpponent)) {
              emptyNote.textContent = "上がり";
              emptyNote.classList.add("finished");
            } else {
              emptyNote.textContent = "カードなし";
            }
            oppCardsDiv.appendChild(emptyNote);
          } else {
            // 1枚以上ある場合
            for (let i = 0; i < leftOpponentCount; i++) {
              const div = document.createElement("div");
              div.className = "card back"; // ★ 修正: card_none.png は不要
              div.innerHTML = `<img src="/images/card_back.png" class="card-img">`;

              // ★ 修正: 自分のターンで、相手の手札が1枚以上あればクリック可能
              if (isMyTurn && !gameOver && !clickableLocked) {
                div.classList.add("clickable");
                div.addEventListener("click", () => {
                  clickableLocked = true;
                    // ★ 修正: index や targetId は送らず、引く「意思」だけを送る
                  socket.emit("pickCard", { roomId });
                });
              }
              oppCardsDiv.appendChild(div);
            }
          }
          oppHandEl.appendChild(oppCardsDiv);
        } else if (!gameOver) {
          // ゲーム中だが引く相手がいない（＝最後の一人になった）
          oppHandEl.innerHTML = `<div class="hand-label">対戦相手がいません</div>`;
        }
      }
    }

    function renderDiscard() {
      const discardEl = document.getElementById("discardPile");
      if (!discardEl) return;
      discardEl.innerHTML = '';

      const label = document.createElement("div");
      label.className = "hand-label";
      label.textContent = "捨て札";
      discardEl.appendChild(label);

      const cardsDiv = document.createElement("div");
      cardsDiv.className = "hand-cards";
      discardPile.forEach(card => {
        const div = document.createElement("div");
        div.className = "card";
        const rankStr = String(card.rank).padStart(2, "0");
        const suit = (card.suit || "joker").toLowerCase();
        const fileName = suit === "joker"
          ? "card_joker.png"
          : `card_${suit}_${rankStr}.png`;
        div.innerHTML = `<img src="/images/${fileName}" class="card-img">`;
        cardsDiv.appendChild(div);
      });

      discardEl.appendChild(cardsDiv);
    }

    // --- 補助関数 ---
    function shortId(id) {
      return id ? id.slice(0, 5) : '?';
    }

    function formatCard(card) {
      if (!card) return "";
      if (card.rank === "JOKER") return "JOKER";
      return `${(card.suit || "").charAt(0).toUpperCase()}${card.rank}`;
    }

    function log(msg) {
      const status = document.getElementById("status");
      if (!status) return;
      const div = document.createElement("div");
      div.textContent = msg;
      status.appendChild(div);
      status.scrollTop = status.scrollHeight;
    }

    function showRestartButton() {
      const status = document.getElementById("status");
      if (!status) return;
      if (status.querySelector(".restart-btn")) return;
      const btn = document.createElement("button");
      btn.className = "restart-btn";
      btn.textContent = "🔁 もう一度プレイ";
      btn.addEventListener("click", () => {
        window.location.href = "/";
      });
      status.appendChild(btn);
    }

    window.addEventListener("beforeunload", () => {
      socket.disconnect();
    });

    return {};
  })();
});