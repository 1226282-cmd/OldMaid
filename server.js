// server.js
import express from "express";
import http from "http";
import { Server } from "socket.io";
import os from "os";

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));
app.use("/images", express.static("images"));

let rooms = {};

io.on("connection", (socket) => {
  console.log("✅ 接続:", socket.id);

  // --- 対戦人数選択・ルーム参加 ---
  socket.on("selectPlayers", (numPlayers) => {
    let roomId = null;
    for (const id in rooms) {
      if (rooms[id].maxPlayers === numPlayers && rooms[id].sockets.length < numPlayers) {
        roomId = id;
        break;
      }
    }
    if (!roomId) {
      roomId = "room-" + Math.random().toString(36).substring(2, 8);
      rooms[roomId] = { maxPlayers: numPlayers, sockets: [], cards: {}, discard: [], turn: 0, finished: [] };
    }

    socket.join(roomId);
    if (!rooms[roomId].sockets.includes(socket.id)) rooms[roomId].sockets.push(socket.id);

    io.to(roomId).emit("roomInfo", { players: rooms[roomId].sockets });

    if (rooms[roomId].sockets.length === rooms[roomId].maxPlayers) {
      io.to(roomId).emit("roomReady", roomId);
      console.log(`🚀 ルーム ${roomId} 満員 - ゲーム準備完了`);
    }
  });

  // --- ゲーム開始 ---
  socket.on("joinGame", (roomId) => {
    const room = rooms[roomId];
    if (!room) return;

    socket.join(roomId);
    if (!room.sockets.includes(socket.id)) room.sockets.push(socket.id);
    io.to(roomId).emit("roomInfo", { players: room.sockets });

    if (room.sockets.length === room.maxPlayers) {
      console.log(`🃏 ${roomId}: 全員そろったのでババ抜き開始`);

      const deck = createDeck();
      shuffle(deck);
      const hands = dealCards(deck, room.sockets.length);

      room.cards = {};
      room.discard = [];
      room.turn = 0;
      room.finished = [];

      room.sockets.forEach((sid, i) => {
        const reduced = removePairs(hands[i], room.discard);
        room.cards[sid] = reduced;
        io.to(sid).emit("startGame", { cards: reduced, room: roomId });
      });

      io.to(roomId).emit("updateDiscard", room.discard);

      ensureTurnOnActive(room);
      const firstPlayer = room.sockets[room.turn];
      io.to(roomId).emit("turnInfo", firstPlayer);
      io.to(firstPlayer).emit("yourTurn");

      // 初回完全同期
      room.sockets.forEach((sid) => {
        io.to(sid).emit("syncState", buildSyncPayloadFor(sid, room));
      });
    }
  });

  // --- カードを引く ---
  // ★ 修正: クライアントから index を受け取らない
  socket.on("pickCard", ({ roomId }) => {
    const room = rooms[roomId];
    if (!room) return;

    const playerId = socket.id;
    const activePlayers = room.sockets.filter(sid => !room.finished.includes(sid));

    // 最後の1人は負け
    if (activePlayers.length === 1) {
      const loser = activePlayers[0];
      io.to(roomId).emit("gameOver", { loser });
      return;
    }

    // 現在のターン確認
    const currentTurnPlayer = room.sockets[room.turn];
    if (playerId !== currentTurnPlayer) return;

    // 左隣（次の有効プレイヤー）を取得
    let playerIndex = room.sockets.indexOf(playerId);
    let targetIndex = (playerIndex + 1) % room.sockets.length;
    // ★ 修正: このロジックはサーバー側では元から正しかった (クライアントが追従する)
    while (room.finished.includes(room.sockets[targetIndex])) {
      targetIndex = (targetIndex + 1) % room.sockets.length;
    }
    const targetId = room.sockets[targetIndex];

    // カード取得
    if (!room.cards[targetId] || room.cards[targetId].length === 0) return;
    
    // ★ 修正: 常にサーバー側でランダムな index を決定する
    const index = Math.floor(Math.random() * room.cards[targetId].length);
    
    const drawn = room.cards[targetId].splice(index, 1)[0];
    room.cards[playerId].push(drawn);
    room.cards[playerId] = removePairs(room.cards[playerId], room.discard);

    // 上がり判定
    [playerId, targetId].forEach(pid => {
      if (room.cards[pid].length === 0 && !room.finished.includes(pid)) {
        room.finished.push(pid);
        io.to(roomId).emit("playerFinished", pid);
      }
    });

    // 全員に手札同期 (★ 修正: 冗長な updateHand を削除し syncState に統一)
    // room.sockets.forEach(sid => {
    //   io.to(sid).emit("updateHand", room.cards[sid] ? room.cards[sid].slice() : []);
    // });
    // io.to(roomId).emit("updateDiscard", room.discard.slice());
    room.sockets.forEach(sid => {
      io.to(sid).emit("syncState", buildSyncPayloadFor(sid, room));
    });

    // 次のターン
    room.turn = getNextTurn(room);  // ←ここで次の未上がりプレイヤーに進める
    const nextPlayer = room.sockets[room.turn];
    io.to(roomId).emit("turnInfo", nextPlayer);
    io.to(nextPlayer).emit("yourTurn");
  });



  // --- クライアント同期 ---
  socket.on("requestSync", (roomId) => {
    const room = rooms[roomId];
    if (!room) return;
    io.to(socket.id).emit("syncState", buildSyncPayloadFor(socket.id, room));
  });

  // --- 切断処理 ---
  socket.on("disconnect", () => {
    console.log("❌ 切断:", socket.id);
    for (const id in rooms) {
      const room = rooms[id];
      const idx = room.sockets.indexOf(socket.id);
      if (idx !== -1) {
        room.sockets.splice(idx, 1);
        const fIdx = room.finished.indexOf(socket.id);
        if (fIdx !== -1) room.finished.splice(fIdx, 1);
          // ★ 修正: 切断時に cards からも削除
          if (room.cards[socket.id]) {
            delete room.cards[socket.id];
          }

        if (room.sockets.length > 0) {
          if (idx < room.turn) room.turn = Math.max(0, room.turn - 1);
          else if (idx === room.turn) {
            ensureTurnOnActive(room); // ターンインデックスを調整
          }

          // ★ 修正: ターンが範囲外になったら 0 に戻す
          if (room.turn >= room.sockets.length) {
            room.turn = 0;
            ensureTurnOnActive(room);
          }

          const nextPlayer = room.sockets[room.turn];
          if(nextPlayer) {
            io.to(id).emit("turnInfo", nextPlayer); // ★ 修正: to(id)でルーム全体に送る
            io.to(nextPlayer).emit("yourTurn");
          }

          io.to(id).emit("log", "⚠️ 相手が切断しました。");
          room.sockets.forEach((sid) => {
            io.to(sid).emit("syncState", buildSyncPayloadFor(sid, room));
          });
        } else delete rooms[id];
        break;
      }
    }
  });
});

// ========================
// ヘルパー関数
// ========================
function ensureTurnOnActive(room) {
  if (!room || !room.sockets || room.sockets.length === 0) { room.turn = 0; return; }
  room.turn = (typeof room.turn === "number") ? room.turn % room.sockets.length : 0;
  let tries = 0;
  while (room.finished.includes(room.sockets[room.turn]) && tries < room.sockets.length) {
    room.turn = (room.turn + 1) % room.sockets.length;
    tries++;
  }
}

function buildSyncPayloadFor(playerId, room) {
  const others = {};
  for (const sid of room.sockets) {
    if (sid === playerId) continue;
    others[sid] = { count: (room.cards[sid] || []).length };
  }
  return {
    myHand: room.cards[playerId] ? room.cards[playerId].slice() : [],
    others,
    discard: (room.discard || []).slice(),
    players: room.sockets.slice(),
    turn: room.sockets[room.turn] || null,
    finished: (room.finished || []).slice(), // ★ 修正: 上がり情報をクライアントに送る
  };
}

// (buildOppCounts は使われていないので削除)

function createDeck() {
  const suits = ["spade", "heart", "diamond", "club"];
  const deck = [];
  for (let s of suits) for (let n = 1; n <= 13; n++) deck.push({ suit: s, rank: n });
  deck.push({ suit: "joker", rank: "JOKER" });
  return deck;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

function dealCards(deck, players) {
  const hands = Array.from({ length: players }, () => []);
  let i = 0;
  for (const card of deck) { hands[i % players].push(card); i++; }
  return hands;
}

function removePairs(hand, discardPile = []) {
  const rankGroups = {};
  for (const card of hand) {
    const key = String(card.rank);
    if (!rankGroups[key]) rankGroups[key] = [];
    rankGroups[key].push(card);
  }

  const newHand = [];
  for (const rank in rankGroups) {
    const cards = rankGroups[rank];
    if (rank === "JOKER") { newHand.push(...cards); continue; }
    if (cards.length % 2 === 0) discardPile.push(...cards);
    else { const keepOne = cards.pop(); discardPile.push(...cards); newHand.push(keepOne); }
  }
  return newHand;
}

function getNextTurn(room) {
  if (!room || !room.sockets || room.sockets.length === 0) return 0;
  let next = (room.turn + 1) % room.sockets.length;
  let checked = 0;
  while (room.finished.includes(room.sockets[next]) && checked < room.sockets.length) {
    next = (next + 1) % room.sockets.length;
    checked++;
  }
  return next;
}

function shortId(id) { return id ? id.substring(0, 6) : id; }

function createLocalIP() {
  return Object.values(os.networkInterfaces())
    .flat()
    .find((iface) => iface.family === "IPv4" && !iface.internal)?.address;
}

const PORT = 3000;
const localIP = createLocalIP();
server.listen(PORT, () => {
  console.log("======================================");
  console.log(`✅ サーバー起動中: http://localhost:${PORT}`);
  if (localIP) console.log(`📱 スマホからアクセス: http://${localIP}:${PORT}`);
  console.log("======================================");
});