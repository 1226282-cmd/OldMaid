// public/js/game_local.js
window.OldMaid = (function () {
  const socket = io();

  let deck = [];
  let playerHand = [];
  let opponentHand = [];
  let discardPile = [];
  let currentPlayer = "waiting";
  let roomId = null;
  let playerId = null;

  // ===============================
  // カード生成
  // ===============================
  function createDeck() {
    const suits = ["♠", "♥", "♦", "♣"];
    const values = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
    let newDeck = [];
    for (let s of suits) for (let v of values) newDeck.push(v+s);
    newDeck.push("Joker");
    return shuffle(newDeck);
  }

  function shuffle(array) {
    let arr = array.slice();
    for (let i=arr.length-1; i>0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ===============================
  // カード画像パス
  // ===============================
  function getCardImage(card) {
    if(card === "Joker") return "images/card_joker.png";
    let suit = "";
    if(card.includes("♠")) suit = "spade";
    else if(card.includes("♥")) suit = "heart";
    else if(card.includes("♦")) suit = "diamond";
    else if(card.includes("♣")) suit = "club";

    let value = card.replace(/♠|♥|♦|♣/, "");
    let num = (value==="A") ? 1 :
              (value==="J") ? 11 :
              (value==="Q") ? 12 :
              (value==="K") ? 13 :
              parseInt(value);

    const valueStr = num.toString().padStart(2,"0");
    return `images/card_${suit}_${valueStr}.png`;
  }

  // ===============================
  // 手札表示
  // ===============================
  function renderHands() {
    const playerDiv = document.getElementById("playerHand");
    const opponentDiv = document.getElementById("opponentHand");
    const discardDiv = document.getElementById("discardPile");

    playerDiv.innerHTML = "";
    opponentDiv.innerHTML = "";
    discardDiv.innerHTML = "";

    // プレイヤーの手札
    playerHand.forEach(card => {
      const el = document.createElement("div");
      el.className = "card";
      el.innerHTML = `
        <div class="card-inner" style="transform: rotateY(180deg);">
          <div class="card-front">
            <img src="${getCardImage(card)}" class="card-img">
          </div>
          <div class="card-back">
            <img src="images/card_back.png" class="card-img">
          </div>
        </div>
      `;
      playerDiv.appendChild(el);
    });

    // 相手の手札（裏）
    opponentHand.forEach((_, idx) => {
      const el = document.createElement("div");
      el.className = "card";
      el.dataset.index = idx;
      el.innerHTML = `
        <div class="card-inner">
          <div class="card-front">
            <img src="images/card_back.png" class="card-img">
          </div>
          <div class="card-back">
            <img src="images/card_back.png" class="card-img">
          </div>
        </div>
      `;
      el.addEventListener("click", () => {
        if (currentPlayer !== "player") return;
        socket.emit("pickCard", { roomId, index: idx });
      });
      opponentDiv.appendChild(el);
    });

    // 捨て札
    discardPile.forEach(card => {
      const el = document.createElement("div");
      el.className = "card";
      el.innerHTML = `
        <div class="card-inner" style="transform: rotateY(180deg);">
          <div class="card-front">
            <img src="${getCardImage(card)}" class="card-img">
          </div>
          <div class="card-back">
            <img src="images/card_back.png" class="card-img">
          </div>
        </div>
      `;
      discardDiv.appendChild(el);
    });
  }

  // ===============================
  // サーバーイベント
  // ===============================
  socket.on("connect", () => {
    playerId = socket.id;
    console.log("接続完了:", playerId);
  });

  // サーバーからゲーム開始
  socket.on("startGame", ({ cards }) => {
    log("ゲーム開始！");
    playerHand = cards;
    renderHands();
    currentPlayer = "player";
  });

  // 手札更新
  socket.on("updateHand", (newHand) => {
    playerHand = newHand;
    renderHands();
  });

  // 待機中メッセージ
  socket.on("waiting", (msg) => {
    log(msg);
  });

  // 勝敗
  socket.on("gameOver", (winner) => {
    const msg = winner === playerId ? "あなたの勝ち！" : "あなたの負け...";
    document.getElementById("winnerMessage").textContent = msg;
  });

  // ===============================
  // ユーティリティ
  // ===============================
  function log(msg) {
    const status=document.getElementById("status");
    status.innerHTML+="<div>"+msg+"</div>";
    status.scrollTop=status.scrollHeight;
  }


  window.OldMaid = (function () {
  let deck = [];
  let playerHand = [];
  let opponentHand = [];
  let discardPile = [];
  let currentPlayer = "player";

  function createDeck() {
    const suits = ["♠", "♥", "♦", "♣"];
    const values = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
    let newDeck = [];
    for (let s of suits) for (let v of values) newDeck.push(v+s);
    newDeck.push("Joker");
    return shuffle(newDeck);
  }

  function shuffle(array) {
    let arr = array.slice();
    for (let i=arr.length-1; i>0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function deal() {
    playerHand = [];
    opponentHand = [];
    for (let i=0;i<deck.length;i++) {
      if (i%2===0) playerHand.push(deck[i]);
      else opponentHand.push(deck[i]);
    }
  }

  // ===============================
  // カード画像パス変換
  // ===============================
  function getCardImage(card) {
    if(card === "Joker") return "images/card_joker.png"; // Joker

    let suit = "";
    if(card.includes("♠")) suit = "spade";
    else if(card.includes("♥")) suit = "heart";
    else if(card.includes("♦")) suit = "diamond";
    else if(card.includes("♣")) suit = "club";

    let value = card.replace(/♠|♥|♦|♣/, "");
    let num = 0;
    if(value === "A") num = 1;
    else if(value === "J") num = 11;
    else if(value === "Q") num = 12;
    else if(value === "K") num = 13;
    else num = parseInt(value);

    const valueStr = num.toString().padStart(2,"0"); 
    return `images/card_${suit}_${valueStr}.png`;
  }

  function checkPairs(hand, owner) {
    let map = {};
    let removed = [];
    for (let card of hand) {
      let value = card.replace(/♠|♥|♦|♣/, "");
      if (value==="Joker") continue;
      if (map[value]) {
        removed.push([card, map[value]]);
        delete map[value];
      } else {
        map[value] = card;
      }
    }
    removed.forEach(([c1,c2])=> animatePairRemoval(hand,c1,c2,owner));
  }

  // ===============================
  // 手札描画（カード構造を front/back で二重ラップ）
  // ===============================
  function renderHands() {
  const playerDiv = document.getElementById("playerHand");
  const opponentDiv = document.getElementById("opponentHand");
  const discardDiv = document.getElementById("discardPile");

  // 各エリアを初期化
  playerDiv.innerHTML = "";
  opponentDiv.innerHTML = "";
  discardDiv.innerHTML = "";

  // ==============================
  // プレイヤー手札（表）
  // ==============================
  playerHand.forEach(card => {
    const el = document.createElement("div");
    el.className = "card";
    el.innerHTML = `
      <div class="card-inner" style="transform: rotateY(180deg);">
        <div class="card-front">
          <img src="${getCardImage(card)}" class="card-img">
        </div>
        <div class="card-back">
          <img src="images/card_back.png" class="card-img">
        </div>
      </div>
    `;
    playerDiv.appendChild(el);
  });

  // ==============================
  // 相手手札（裏）
  // ==============================
  opponentHand.forEach((card, idx) => {
    const el = document.createElement("div");
    el.className = "card";
    el.dataset.index = idx;
    el.innerHTML = `
      <div class="card-inner">
        <div class="card-front">
          <img src="${getCardImage(card)}" class="card-img">
        </div>
        <div class="card-back">
          <img src="images/card_back.png" class="card-img">
        </div>
      </div>
    `;

    // ← 常にクリックリスナーを付与（中で条件チェック）
    el.addEventListener("click", () => {
      // プレイヤーのターン以外 or ゲーム終了後は無効
      if (currentPlayer !== "player") return;
      if (playerHand.length === 0 || opponentHand.length === 0) return;

      el.classList.add("flipped");
      setTimeout(() => {
        humanPickCard(idx, el);
      }, 600);
    });

    opponentDiv.appendChild(el);
  });

  // ==============================
  // 捨て札（表）
  // ==============================
  discardPile.forEach(card => {
    const el = document.createElement("div");
    el.className = "card";
    el.innerHTML = `
      <div class="card-inner" style="transform: rotateY(180deg);">
        <div class="card-front">
          <img src="${getCardImage(card)}" class="card-img">
        </div>
        <div class="card-back">
          <img src="images/card_back.png" class="card-img">
        </div>
      </div>
    `;
    discardDiv.appendChild(el);
  });

  checkGameOver();
}



  function humanPickCard(idx, cardElem) {
    if(currentPlayer!=="player" || opponentHand.length===0) return;
    let picked = opponentHand[idx];
    setTimeout(()=>{
      animateCardMove(cardElem, "opponentHand", "playerHand", idx, picked, "player");
    }, 300);
  }

  function opponentTurn() {
    if(playerHand.length===0) return;
    let idx = Math.floor(Math.random()*playerHand.length);
    let target = document.querySelectorAll("#playerHand .card")[idx];
    target.classList.remove("flipped"); // 相手に取られる → 裏に戻る演出

    setTimeout(()=>{
      animateCardMove(target, "playerHand", "opponentHand", idx, playerHand[idx], "opponent");
    }, 600);
  }

  function animateCardMove(cardElem, fromId, toId, idx, cardValue, owner){
    if(!cardElem) return;
    const fromArea = document.getElementById(fromId);
    const toArea = document.getElementById(toId);
    const fromRect = cardElem.getBoundingClientRect();
    const toRect = toArea.getBoundingClientRect();

    if(fromId === "playerHand") playerHand.splice(idx,1);
    else if(fromId === "opponentHand") opponentHand.splice(idx,1);

    renderHands();

    const fly = cardElem.cloneNode(true);
    fly.style.position = "fixed";
    fly.style.top = fromRect.top + "px";
    fly.style.left = fromRect.left + "px";
    fly.style.zIndex = "1000";
    fly.classList.add("fly-card");
    document.body.appendChild(fly);

    setTimeout(()=>{
      const dx = toRect.left - fromRect.left + Math.random()*40;
      const dy = toRect.top - fromRect.top;
      fly.style.transform = `translate(${dx}px,${dy}px)`;
      fly.style.opacity = "0.9";
    }, 50);

    setTimeout(()=>{
      document.body.removeChild(fly);

      if(owner === "player") {
        playerHand.push(cardValue);
        log("あなたがカードを引いた: " + cardValue);
      } else {
        opponentHand.push(cardValue);
        log("相手がカードを引いた: " + cardValue);
      }

      renderHands();
      checkPairs(owner==="player"?playerHand:opponentHand, owner);

      if(owner==="none"){
        currentPlayer = owner==="none";
      }else{
        currentPlayer = owner==="player"?"opponent":"player";
      }
      if(owner==="player") setTimeout(opponentTurn, 1200);
    }, 800);
  }

  function animatePairRemoval(hand, c1, c2, owner) {
    discardPile.push(c1, c2);
    hand.splice(hand.indexOf(c1),1);
    hand.splice(hand.indexOf(c2),1);
    renderHands();
  }

  function checkGameOver(){
    const winnerDiv = document.getElementById("winnerMessage");

    if(playerHand.length === 0 && opponentHand.length > 0){
      log("あなたの勝ち！");
      winnerDiv.textContent = "あなたの勝ち！";
      winnerDiv.classList.add("show");
      currentPlayer = "none"
    } 
    else if(opponentHand.length === 0 && playerHand.length > 0){
      log("コンピュータの勝ち！");
      winnerDiv.textContent = "コンピュータの勝ち！";
      winnerDiv.classList.add("show");
    } 
  }

  function log(msg){
    const status=document.getElementById("status");
    status.innerHTML+="<div>"+msg+"</div>";
    status.scrollTop=status.scrollHeight;
  }

  function startGame(){
    deck=createDeck();
    discardPile=[];
    deal();
    log("ゲーム開始！");
    renderHands();
    checkPairs(playerHand,"player");
    checkPairs(opponentHand,"opponent");
  }

  document.addEventListener("DOMContentLoaded", startGame);

  return { humanPickCard };
})();



  return {};
})();
