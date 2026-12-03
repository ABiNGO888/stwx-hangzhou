  function drawScoreTallyTitle(timer) {
    var flipP = easeOutBack(clamp(timer / 0.58, 0, 1));
    var settle = clamp((timer - 0.46) / 0.28, 0, 1);
    var scaleY = Math.max(0.06, flipP);
    var skew = (1 - clamp(timer / 0.58, 0, 1)) * -0.22;
    var laurelP = clamp((timer - 0.12) / 0.48, 0, 1);

    drawScoreTallyLaurel(VIEW_W / 2 - 108, 89, -1, laurelP);
    drawScoreTallyLaurel(VIEW_W / 2 + 108, 89, 1, laurelP);

    ctx.save();
    ctx.translate(VIEW_W / 2, 94);
    ctx.transform(1, 0, skew, scaleY, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 31px ' + UI_FONT;
    for (var d = 7; d >= 2; d--) {
      ctx.fillStyle = d > 4 ? '#67300a' : '#a95408';
      ctx.fillText('过关计分板', d * 0.22, d * 0.55);
    }
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#44210a';
    ctx.strokeText('过关计分板', 0, 0);
    var titleGrad = ctx.createLinearGradient(0, -18, 0, 18);
    titleGrad.addColorStop(0, '#fff8c9');
    titleGrad.addColorStop(0.30, '#ffe36e');
    titleGrad.addColorStop(0.66, '#ffb321');
    titleGrad.addColorStop(1, '#d56a08');
    ctx.fillStyle = titleGrad;
    ctx.shadowColor = 'rgba(255,184,33,.70)';
    ctx.shadowBlur = 10 * settle;
    ctx.fillText('过关计分板', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,225,118,' + (0.34 + 0.46 * settle) + ')';
    ctx.font = 'bold 10px ' + UI_FONT;
    ctx.fillText('SCORE TALLY', VIEW_W / 2, 123);
    var pulse = (Math.sin(nowSec() * 5.5) + 1) * 0.5;
    drawScoreTallySparkle(VIEW_W / 2 + 72, 68, 5 + pulse * 2, settle * (0.45 + pulse * 0.55));
    drawScoreTallySparkle(VIEW_W / 2 - 67, 115, 3.5 + (1 - pulse) * 1.5, settle * 0.72);
    ctx.restore();
  }

  function drawScoreTally() {
    if (cfg.isTutorialStage && cfg.isTutorialStage()) { drawTutorialStageSummary(); return; }
    maybeSpawnScoreConfetti();

    var PANEL_X = 38;
    var PANEL_Y = 54;
    var PANEL_H = 864;
    var PANEL_W = VIEW_W - PANEL_X * 2;
    var tallyTimer = Math.max(0, Number(cfg.finishState.tallyTimer) || 0);

    ctx.fillStyle = 'rgba(0,0,0,.60)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // [v18 2026-10-11] 面板高度按内容自适应
    var tallyRows0 = Math.max(1, (cfg.finishState.scoreItems || []).length);
    var contentBottom0 = 164 + tallyRows0 * 50 - 25;
    if (cfg.runStats && cfg.runStats.collectedFoodKinds && cfg.runStats.collectedFoodKinds.length) contentBottom0 = Math.max(contentBottom0, 652);
    var nextView0 = cfg.nextUnlock || {};
    if (nextView0.wrap || cfg.kioskActive) contentBottom0 = Math.max(contentBottom0, 756);
    else contentBottom0 = Math.max(contentBottom0, 892);
    PANEL_H = contentBottom0 - PANEL_Y + 26;
    // [D3-V18B 2026-11-29 用户] 「记分板跟之前一样的竖版尺寸规格就好，不用改，也不要置中居中」
    //   → 版面/字号/行高全部恢复原样（见 _new_tally 的 v18 横屏版已回滚），
    //     只去掉原来那句「整格上下居中」的 tallyDy 平移：面板从 PANEL_Y 开始自然往下排，不再居中。
    var tallyDy = 0;
    ctx.save();
    ctx.translate(0, tallyDy);
    roundRect(ctx, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 28);
    var panelGrad = ctx.createLinearGradient(PANEL_X, PANEL_Y, PANEL_X, PANEL_Y + PANEL_H);
    panelGrad.addColorStop(0, 'rgba(8,18,35,.98)');
    panelGrad.addColorStop(0.58, 'rgba(7,14,27,.97)');
    panelGrad.addColorStop(1, 'rgba(5,11,21,.98)');
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,64,.30)';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawScoreTallyTitle(tallyTimer);

    var items = cfg.finishState.scoreItems || [];
    var values = cfg.finishState.tallyValues || [];
    var startY = 164;
    var rowH = 50;
    var iconX = 74;
    var labelX = 103;
    var valueX = VIEW_W - 64;
    var introDelay = 0.64;
    var itemDelay = 0.58;
    var iconDuration = 0.22;
    var textDelay = 0.08;
    var textDuration = 0.24;
    var scoreDelay = 0.28;
    var scoreDuration = 0.46;

    for (var i = 0; i < items.length; i++) {
      var item = items[i] || {};
      var y = startY + i * rowH;
      var isPenalty = !!item.penalty;
      var rawValue = Math.round(values[i] || 0);
      var shown = isPenalty ? Math.min(0, rawValue) : Math.max(0, rawValue);
      var rowStart = introDelay + i * itemDelay;
      var iconP = clamp((tallyTimer - rowStart) / iconDuration, 0, 1);
      var textP = easeOutCubic(clamp((tallyTimer - rowStart - textDelay) / textDuration, 0, 1));
      var scoreP = easeOutCubic(clamp((tallyTimer - rowStart - scoreDelay) / scoreDuration, 0, 1));
      if (cfg.finishState.tallyComplete) iconP = textP = scoreP = 1;
      if (iconP <= 0 && !cfg.finishState.tallyComplete) continue;

      if (item.total) {
        roundRect(ctx, 58, y - 26, VIEW_W - 116, 54, 14);
        var totalGrad = ctx.createLinearGradient(58, y - 26, VIEW_W - 58, y + 28);
        totalGrad.addColorStop(0, 'rgba(26,133,76,.22)');
        totalGrad.addColorStop(0.5, 'rgba(37,174,93,.16)');
        totalGrad.addColorStop(1, 'rgba(19,91,57,.22)');
        ctx.fillStyle = totalGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(110,240,167,.58)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (i > 0) {
        ctx.save();
        ctx.globalAlpha = textP * 0.90;
        ctx.strokeStyle = 'rgba(255,255,255,.075)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(58, y - 28);
        ctx.lineTo(VIEW_W - 58, y - 28);
        ctx.stroke();
        ctx.restore();
      }

      // 每行采用明确的三条水平基线：图标/中文标题共用一条中线，英文说明独立一条，分数使用整行中线。
      var rowTop = y - rowH * 0.5;
      var titleCenterY = rowTop + (item.total ? 18 : 17);
      var subtitleCenterY = rowTop + (item.total ? 39 : 37);
      var valueCenterY = rowTop + rowH * 0.5;
      drawScoreTallyIcon(item, i, iconX, titleCenterY, iconP);

      ctx.save();
      ctx.globalAlpha = textP;
      ctx.translate((1 - textP) * -9, 0);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.total ? '#80ffab' : (isPenalty ? '#ff8585' : '#ffffff');
      ctx.font = item.total ? 'bold 24px ' + UI_FONT : 'bold 21px ' + UI_FONT;
      ctx.shadowColor = item.total ? 'rgba(110,240,167,.42)' : 'rgba(0,0,0,.55)';
      ctx.shadowBlur = item.total ? 7 : 2;
      ctx.fillText(String(item.cn || ''), labelX, titleCenterY);

      ctx.shadowBlur = 0;
      ctx.fillStyle = item.total ? 'rgba(136,255,177,.72)' : (isPenalty ? 'rgba(255,150,150,.66)' : 'rgba(255,255,255,.53)');
      ctx.font = '11px ' + UI_FONT;
      ctx.fillText(String(item.en || ''), labelX, subtitleCenterY);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = scoreP;
      var scoreBounce = 0.94 + 0.06 * easeOutBack(scoreP);
      ctx.translate(valueX, valueCenterY);
      ctx.scale(scoreBounce, scoreBounce);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.total ? '#83ffae' : (isPenalty ? '#ff6666' : '#ffd85f');
      ctx.font = item.total ? 'bold 33px ' + UI_NUM : 'bold 25px ' + UI_NUM;
      ctx.lineWidth = item.total ? 3 : 2;
      ctx.strokeStyle = item.total ? '#0c4b2a' : (isPenalty ? '#5e1720' : '#6a3c00');
      var prefix = item.total ? '' : (isPenalty ? '' : '+');
      ctx.strokeText(prefix + shown, 0, 0);
      ctx.shadowColor = item.total ? 'rgba(91,255,149,.62)' : (isPenalty ? 'rgba(255,80,80,.45)' : 'rgba(255,201,57,.45)');
      ctx.shadowBlur = 8;
      ctx.fillText(prefix + shown, 0, 0);
      ctx.restore();

      if (scoreP > 0 && scoreP < 1) {
        var sparkleP = Math.sin(scoreP * Math.PI);
        drawScoreTallySparkle(valueX + 4, valueCenterY - 20, 4 + sparkleP * 3, sparkleP);
      }
    }

    var usedKinds = (cfg.runStats && cfg.runStats.collectedFoodKinds) || [];
    if (usedKinds.length) {
      var showKinds = usedKinds.slice(0, 6);
      var iconSize = 39;
      var step = Math.min(52, (VIEW_W - 116) / Math.max(1, showKinds.length));
      var totalW = (showKinds.length - 1) * step;
      var startX = VIEW_W / 2 - totalW / 2;
      var iconY = 626 + Math.sin(nowSec() * 2.2) * 3;
      ctx.save();
      ctx.globalAlpha = 0.97;
      for (var ik = 0; ik < showKinds.length; ik++) {
        var fkx = startX + ik * step;
        ctx.fillStyle = 'rgba(255,255,255,.10)';
        ctx.beginPath();
        ctx.arc(fkx, iconY, iconSize * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(getFoodIcon(showKinds[ik], cfg.foodArtAssets), Math.round(fkx - iconSize / 2), Math.round(iconY - iconSize / 2), iconSize, iconSize);
      }
      ctx.restore();
    }

    var nextView = cfg.nextUnlock || {};
    if (cfg.finishState.tallyComplete && nextView.wrap) {
      ctx.fillStyle = '#ffd95c';
      ctx.font = 'bold 20px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('第10关完成，穿越门即将开启', VIEW_W / 2, 688);
      ctx.fillStyle = 'rgba(255,255,255,.68)';
      ctx.font = '14px ' + UI_FONT;
      ctx.fillText('过场结束后从第1关开始，并进入下一轮', VIEW_W / 2, 718);
      ctx.fillStyle = '#6ef0a7';
      ctx.font = 'bold 15px ' + UI_FONT;
      var upcomingRound = Math.max(1, Math.round(Number(cfg.progress && cfg.progress.round) || 1)) + 1;
      var upcomingPhysicsRate = 1 + Math.max(0, upcomingRound - 1) * 0.05;
      var upcomingCrowRate = upcomingRound <= 2 ? 1 : 1 + Math.max(0, upcomingRound - 2) * 0.10;
      var upcomingCrowText = upcomingRound === 2 ? '乌鸦全关' : ('乌鸦速度×' + upcomingCrowRate.toFixed(2));
      ctx.fillText('长度×' + (1 + Math.max(0, upcomingRound - 1) * 0.5).toFixed(1) + ' · 物理×' + upcomingPhysicsRate.toFixed(2) + ' · ' + upcomingCrowText, VIEW_W / 2, 746);
    } else if (cfg.finishState.tallyComplete && cfg.kioskActive) {
      // [kiosk 2026-10-11 下午] 现场记分板：不显示「下一关/再玩一次」，只提示按空白键推进
      ctx.fillStyle = '#6ef0a7';
      ctx.font = 'bold 24px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('按 空白键 继续', VIEW_W / 2, 716);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '13px ' + UI_FONT;
      ctx.fillText('PRESS SPACE TO CONTINUE', VIEW_W / 2, 748);
    } else if (cfg.finishState.tallyComplete) {
      var replay = { x: VIEW_W / 2 - 92, y: 690 + tallyDy, w: 154, h: 88, r: 77 };
      var next = { x: VIEW_W / 2 + 92, y: 690 + tallyDy, w: 154, h: 88, r: 77 };
      hotspots.replay = replay;
      hotspots.nextLevel = next;
      drawReplayIcon(replay.x, replay.y, replay.r);
      drawNextIcon(next.x, next.y, next.r);

      ctx.fillStyle = 'rgba(255,255,255,.90)';
      ctx.font = 'bold 15px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('再玩一次', replay.x, replay.y + 61);
      ctx.fillText(nextView.locked ? '尚未解锁' : '下一关', next.x, next.y + 61);
      ctx.fillStyle = 'rgba(255,255,255,.42)';
      ctx.font = '10px ' + UI_FONT;
      ctx.fillText('REPLAY', replay.x, replay.y + 78);
      ctx.fillText(nextView.locked ? 'LOCKED' : 'NEXT LEVEL', next.x, next.y + 78);

      roundRect(ctx, 62, 786, VIEW_W - 124, 76, 16);
      ctx.fillStyle = nextView.locked ? 'rgba(255,216,95,.10)' : 'rgba(110,240,167,.10)';
      ctx.fill();
      ctx.strokeStyle = nextView.locked ? 'rgba(255,216,95,.36)' : 'rgba(110,240,167,.32)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (nextView.locked) {
        ctx.fillStyle = 'rgba(255,255,255,.88)';
        ctx.font = 'bold 16px ' + UI_FONT;
        ctx.fillText('第' + nextView.formalNumber + '关 ' + nextView.title, VIEW_W / 2, 812);
        ctx.fillStyle = '#ffd85f';
        ctx.font = 'bold 23px ' + UI_FONT;
        ctx.fillText('尚需 ' + nextView.remaining + ' 分解锁', VIEW_W / 2, 843);
      } else {
        ctx.fillStyle = '#6ef0a7';
        ctx.font = 'bold 19px ' + UI_FONT;
        ctx.fillText('第' + nextView.formalNumber + '关 ' + nextView.title + ' 已解锁', VIEW_W / 2, 817);
        ctx.fillStyle = 'rgba(255,255,255,.68)';
        ctx.font = '13px ' + UI_FONT;
        ctx.fillText('点击屏幕任意位置进入下一关', VIEW_W / 2, 843);
      }

      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ctx.font = '11px ' + UI_FONT;
      ctx.fillText(nextView.locked ? '点击后选择已解锁关卡继续' : '左侧“再玩一次”按钮除外', VIEW_W / 2, 884);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.64)';
      ctx.font = '13px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText(cfg.kioskActive ? '按 空白键 直接出计分结果' : '图标出现后依序显示分数 · 点击可跳过', VIEW_W / 2, 704);
      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ctx.font = '10px ' + UI_FONT;
      ctx.fillText('ICON FIRST · SCORE NEXT', VIEW_W / 2, 724);
    }
    ctx.restore();
    drawPlayRewardBanner();
    updateAndDrawScoreConfetti(Date.now());
  }
