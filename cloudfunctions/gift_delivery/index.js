// 云函数 gift_delivery —— 微信「小游戏礼包」道具发货回调
//
// 作用：玩家在微信平台（游戏圈 / 福利中心 / 每日登录礼包等）领取礼包后，
//       微信会 POST 发货通知到「消息推送」配置的回调地址，本函数负责给玩家加黄金番薯。
//
// 触发路径（二选一，取决于你如何部署）：
//   1) 云开发「云接入 / HTTP 触发」：把本函数暴露成 HTTPS，URL 填到 mp 后台 → 开发管理 → 消息推送
//   2) 普通消息推送：云函数接收到 event 后解析（字段同名）
//
// 微信发货消息结构（MsgType=event, Event=minigame_deliver_goods）：
//   { CreateTime, MsgType, Event, MiniGame: {
//       OrderId, IsPreview, ToUserOpenid, Zone, GiftTypeId, GiftId, SendTime,
//       GoodsList: [ { Id, Num } ] } }
//
// 关键要求：
//   - 用 OrderId 幂等去重（微信可能重推）
//   - IsPreview=1 为预览调试，只返回成功、不真正发货
//   - 返回 { ErrCode: 0 } 表示成功

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const ORDERS = 'gift_orders';     // 发货订单（幂等去重）
const BALANCES = 'gift_balances'; // 玩家道具余额（云端）

// 平台道具ID → 游戏内道具ID 映射（如与代码一致可留空不用）
const ITEM_MAP = {
  golden_sweet_potato: 'golden_sweet_potato'
};

function resolveItemId(platformId) {
  return ITEM_MAP[platformId] || platformId;
}

// 解析发货消息（兼容云接入原始 body 与普通 event 两种形态）
function parseDelivery(event) {
  if (!event) return null;
  var payload = event;
  if (typeof event.body === 'string') {
    try { payload = JSON.parse(event.body); } catch (e) { return null; }
  } else if (event.body && typeof event.body === 'object') {
    payload = event.body;
  }
  var msg = payload.MiniGame ? payload : (payload.miniGame || null);
  if (!msg) {
    // 兼容直接传入 MiniGame 字段的形态
    if (payload.OrderId && payload.ToUserOpenid) msg = payload;
  }
  if (!msg || !msg.OrderId) return null;
  return {
    orderId: String(msg.OrderId),
    isPreview: Number(msg.IsPreview) === 1,
    openid: String(msg.ToUserOpenid || ''),
    giftId: String(msg.GiftId || ''),
    giftTypeId: Number(msg.GiftTypeId) || 0,
    goodsList: Array.isArray(msg.GoodsList) ? msg.GoodsList : []
  };
}

// 幂等：订单是否已处理
async function orderExists(orderId) {
  var res = await db.collection(ORDERS).where({ orderId: orderId }).limit(1).get();
  return !!(res.data && res.data.length);
}

async function creditItems(openid, goodsList) {
  if (!openid) return 0;
  var total = 0;
  for (var i = 0; i < goodsList.length; i++) {
    var g = goodsList[i] || {};
    var itemId = resolveItemId(String(g.Id || ''));
    var num = Math.max(0, Math.round(Number(g.Num) || 0));
    if (!itemId || !num) continue;
    total += num;
    // 直接存余额 + 明细，客户端进游戏时拉取合并
    await db.collection(BALANCES).add({
      data: { openid: openid, itemId: itemId, num: num, source: 'platform_gift', claimed: false, createdAt: Date.now() }
    });
  }
  return total;
}

exports.main = async (event) => {
  var delivery = parseDelivery(event);
  if (!delivery) return { ErrCode: 0, ErrMsg: '' }; // 非发货消息，按平台要求返回成功避免重推

  // 预览调试：不真正发货
  if (delivery.isPreview) return { ErrCode: 0, ErrMsg: 'preview ok' };

  try {
    if (await orderExists(delivery.orderId)) return { ErrCode: 0, ErrMsg: 'duplicate' };
    await db.collection(ORDERS).add({
      data: {
        orderId: delivery.orderId,
        openid: delivery.openid,
        giftId: delivery.giftId,
        giftTypeId: delivery.giftTypeId,
        goodsList: delivery.goodsList,
        createdAt: Date.now()
      }
    });
    await creditItems(delivery.openid, delivery.goodsList);
    return { ErrCode: 0, ErrMsg: '' };
  } catch (e) {
    return { ErrCode: -1, ErrMsg: (e && e.message) || String(e) };
  }
};
