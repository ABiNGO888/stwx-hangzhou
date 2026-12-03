  function drawScoreTally() {
    if (cfg.isTutorialStage && cfg.isTutorialStage()) { drawTutorialStageSummary(); return; }
    maybeSpawnScoreConfetti();

    // [HZ-LANDSCAPE v18 2026-11-29] 记分板横屏重排。
    //   旧版是 540 竖屏布局直接铺到 1707 宽：字号相对缩成 1/3（21px 只相当于竖屏的 6.6px 观感）、
    //   条目文字挤在左端、分数甩到右端、中间一大片空白 —— 看起来就是「原来大小的一块板子
    //   吊在屏幕中间」。现在按宽度重新排版：面板铺满 1707×960、条目分两列、总分单独一条
    //   横贯底部、字号整体放大约 1.35 倍。
    var PAD = 40;
    var PANEL_X = PAD, PANEL_Y = 24;
    var PANEL_W = VIEW_W - PAD * 2, PANEL_H = VIEW_H - PANEL_Y * 2;
    var tallyTimer = Math.max(0, Number(cfg.finishState.tallyTimer) || 0);

    ctx.fillStyle = 'rgba(2,7,14,.90)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.save();
    roundRect(ctx, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 30);
    var panelGrad = ctx.createLinearGradient(PANEL_X, PANEL_Y, PANEL_X, PANEL_Y + PANEL_H);
    panelGrad.addColorStop(0, 'rgba(9,20,38,.99)');
    panelGrad.addColorStop(0.58, 'rgba(7,14,27,.99)');
    panelGrad.addColorStop(1, 'rgba(5,11,21,.99)');
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,64,.32)';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawScoreTallyTitle(tallyTimer);

    var items = cfg.finishState.scoreItems || [];
    var values = cfg.finishState.tallyValues || [];
    var introDelay = 0.64;
    var itemDelay = 0.58;
    var iconDuration = 0.22;
    var textDelay = 0.08;
    var textDuration = 0.24;
    var scoreDelay = 0.28;
    var scoreDuration = 0.46;

    // 总分单独一条横贯底部；其余条目按原始顺序分两列填（先左列、再右列）。
    var totalIdx = -1;
    for (var ti0 = 0; ti0 < items.length; ti0++) {
      if (items[ti0] && items[ti0].total) { totalIdx = ti0; break; }
    }
    var rows = [];
    for (var ri0 = 0; ri0 < items.length; ri0++) if (ri0 !== totalIdx) rows.push(ri0);
    var cols = rows.length > 4 ? 2 : 1;
    var perCol = Math.ceil(rows.length / cols);
    var COL_GAP = 30;
    var colW = Math.floor((PANEL_W - 52 - COL_GAP) / 2);
    var rowTop0 = 196;
    var rowH = Math.min(90, Math.floor(350 / Math.max(1, perCol)));
    var rowsBottom = rowTop0 + perCol * rowH;

    for (var k = 0; k < rows.length; k++) {
      var i = rows[k];
      var item = items[i] || {};
      var col = Math.floor(k / perCol);
      var rowIdx = k % perCol;
      var x0 = (cols === 1) ? (PANEL_X + 26) : (PANEL_X + 26 + col * (colW + COL_GAP));
      var cw = (cols === 1) ? (PANEL_W - 52) : colW;
      var rowTop = rowTop0 + rowIdx * rowH;
      var isPenalty = !!item.penalty;
      var rawValue = Math.round(values[i] || 0);
      var shown = isPenalty ? Math.min(0, rawValue) : Math.max(0, rawValue);
      var rowStart = introDelay + i * itemDelay;
      var iconP = clamp((tallyTimer - rowStart) / iconDuration, 0, 1);
      var textP = easeOutCubic(clamp((tallyTimer - rowStart - textDelay) / textDuration, 0, 1));
      var scoreP = easeOutCubic(clamp((tallyTimer - rowStart - scoreDelay) / scoreDuration, 0, 1));
      if (cfg.finishState.tallyComplete) iconP = textP = scoreP = 1;
      if (iconP <= 0 && !cfg.finishState.tallyComplete) continue;

      if (rowIdx > 0) {
        ctx.save();
        ctx.globalAlpha = textP * 0.85;
        ctx.strokeStyle = 'rgba(255,255,255,.075)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, rowTop);
        ctx.lineTo(x0 + cw, rowTop);
        ctx.stroke();
        ctx.restore();
      }

      // 三/四条基线：图标与中文共用一条中线，英文独立一行，分数走整行中线。
      var titleCenterY = rowTop + 30;
      var subtitleCenterY = rowTop + 57;
      var valueCenterY = rowTop + 42;
      drawScoreTallyIcon(item, i, x0 + 30, titleCenterY - 2, iconP);

      ctx.save();
      ctx.globalAlpha = textP;
      ctx.translate((1 - textP) * -12, 0);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isPenalty ? '#ff8585' : '#ffffff';
      ctx.font = 'bold 27px ' + UI_FONT;
      ctx.shadowColor = 'rgba(0,0,0,.55)';
      ctx.shadowBlur = 3;
      ctx.fillText(String(item.cn || ''), x0 + 64, titleCenterY);
      ctx.shadowBlur = 0;
      ctx.fillStyle = isPenalty ? 'rgba(255,150,150,.66)' : 'rgba(255,255,255,.53)';
      ctx.font = '13px ' + UI_FONT;
      ctx.fillText(String(item.en || ''), x0 + 64, subtitleCenterY);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = scoreP;
      var scoreBounce = 0.94 + 0.06 * easeOutBack(scoreP);
      ctx.translate(x0 + cw - 12, valueCenterY);
      ctx.scale(scoreBounce, scoreBounce);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isPenalty ? '#ff6666' : '#ffd85f';
      ctx.font = 'bold 36px ' + UI_NUM;
      ctx.lineWidth = 3;
      ctx.strokeStyle = isPenalty ? '#5e1720' : '#6a3c00';
      var prefix = isPenalty ? '' : '+';
      ctx.strokeText(prefix + shown, 0, 0);
      ctx.shadowColor = isPenalty ? 'rgba(255,80,80,.45)' : 'rgba(255,201,57,.45)';
      ctx.shadowBlur = 8;
      ctx.fillText(prefix + shown, 0, 0);
      ctx.restore();

      if (scoreP > 0 && scoreP < 1) {
        var sparkleP = Math.sin(scoreP * Math.PI);
        drawScoreTallySparkle(x0 + cw - 6, valueCenterY - 26, 5 + sparkleP * 3, sparkleP);
      }
    }

    var totalBandY = Math.min(rowsBottom + 46, 600);
    if (totalIdx >= 0) {
      var ti3 = items[totalIdx] || {};
      var totalRowStart = introDelay + totalIdx * itemDelay;
      var tIconP = clamp((tallyTimer - totalRowStart) / iconDuration, 0, 1);
      var tTextP = easeOutCubic(clamp((tallyTimer - totalRowStart - textDelay) / textDuration, 0, 1));
      var tScoreP = easeOutCubic(clamp((tallyTimer - totalRowStart - scoreDelay) / scoreDuration, 0, 1));
      if (cfg.finishState.tallyComplete) tIconP = tTextP = tScoreP = 1;
      var tValue = Math.round(values[totalIdx] || 0);

      roundRect(ctx, PANEL_X + 26, totalBandY - 44, PANEL_W - 52, 88, 18);
      var totalGrad = ctx.createLinearGradient(PANEL_X + 26, totalBandY - 44, PANEL_X + PANEL_W - 26, totalBandY + 44);
      totalGrad.addColorStop(0, 'rgba(26,133,76,.26)');
      totalGrad.addColorStop(0.5, 'rgba(37,174,93,.18)');
      totalGrad.addColorStop(1, 'rgba(19,91,57,.26)');
      ctx.fillStyle = totalGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,240,167,.58)';
      ctx.lineWidth = 2;
      ctx.stroke();

      drawScoreTallyIcon(ti3, totalIdx, PANEL_X + 64, totalBandY - 2, tIconP);

      ctx.save();
      ctx.globalAlpha = tTextP;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#80ffab';
      ctx.font = 'bold 30px ' + UI_FONT;
      ctx.shadowColor = 'rgba(110,240,167,.42)';
      ctx.shadowBlur = 8;
      ctx.fillText(String(ti3.cn || '总分'), PANEL_X + 98, totalBandY - 10);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(136,255,177,.72)';
      ctx.font = '13px ' + UI_FONT;
      ctx.fillText(String(ti3.en || 'TOTAL SCORE'), PANEL_X + 98, totalBandY + 20);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = tScoreP;
      var totalBounce = 0.94 + 0.06 * easeOutBack(tScoreP);
      ctx.translate(PANEL_X + PANEL_W - 46, totalBandY - 2);
      ctx.scale(totalBounce, totalBounce);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#83ffae';
      ctx.font = 'bold 48px ' + UI_NUM;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0c4b2a';
      ctx.strokeText(String(tValue), 0, 0);
      ctx.shadowColor = 'rgba(91,255,149,.62)';
      ctx.shadowBlur = 12;
      ctx.fillText(String(tValue), 0, 0);
      ctx.restore();
    }

    var usedKinds = (cfg.runStats && cfg.runStats.collectedFoodKinds) || [];
    var nextView = cfg.nextUnlock || {};
    var showFood = !!(usedKinds.length && (cfg.kioskActive || nextView.wrap));
    if (showFood) {
      var showKinds = usedKinds.slice(0, 8);
      var iconSize = 46;
      var step = Math.min(76, (PANEL_W - 200) / Math.max(1, showKinds.length));
      var totalW = (showKinds.length - 1) * step;
      var startX = VIEW_W / 2 - totalW / 2;
      var iconY = totalBandY + 96 + Math.sin(nowSec() * 2.2) * 3;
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

    var footY = Math.min(totalBandY + 176, VIEW_H - 96);
    if (cfg.finishState.tallyComplete && nextView.wrap) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd95c';
      ctx.font = 'bold 26px ' + UI_FONT;
      ctx.fillText('第10关完成，穿越门即将开启', VIEW_W / 2, footY - 30);
      ctx.fillStyle = 'rgba(255,255,255,.68)';
      ctx.font = '16px ' + UI_FONT;
      ctx.fillText('过场结束后从第1关开始，并进入下一轮', VIEW_W / 2, footY + 2);
      var upcomingRound = Math.max(1, Math.round(Number(cfg.progress && cfg.progress.round) || 1)) + 1;
      var upcomingPhysicsRate = 1 + Math.max(0, upcomingRound - 1) * 0.05;
      var upcomingCrowRate = upcomingRound <= 2 ? 1 : 1 + Math.max(0, upcomingRound - 2) * 0.10;
      var upcomingCrowText = upcomingRound === 2 ? '乌鸦全关' : ('乌鸦速度×' + upcomingCrowRate.toFixed(2));
      ctx.fillStyle = '#6ef0a7';
      ctx.font = 'bold 17px ' + UI_FONT;
      ctx.fillText('长度×' + (1 + Math.max(0, upcomingRound - 1) * 0.5).toFixed(1) + ' · 物理×' + upcomingPhysicsRate.toFixed(2) + ' · ' + upcomingCrowText, VIEW_W / 2, footY + 36);
    } else if (cfg.finishState.tallyComplete && cfg.kioskActive) {
      // 现场记分板：只提示按空白键推进，不出「下一关 / 再玩一次」
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6ef0a7';
      ctx.font = 'bold 32px ' + UI_FONT;
      ctx.shadowColor = 'rgba(110,240,167,.40)';
      ctx.shadowBlur = 10;
      ctx.fillText('按 空白键 继续', VIEW_W / 2, footY - 6);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '14px ' + UI_FONT;
      ctx.fillText('PRESS SPACE TO CONTINUE', VIEW_W / 2, footY + 30);
    } else if (cfg.finishState.tallyComplete) {
      var buttonY = totalBandY + 96;
      var replay = { x: VIEW_W / 2 - 170, y: buttonY, w: 130, h: 76, r: 58 };
      var next = { x: VIEW_W / 2 + 170, y: buttonY, w: 130, h: 76, r: 58 };
      hotspots.replay = replay;
      hotspots.nextLevel = next;
      drawReplayIcon(replay.x, replay.y, replay.r);
      drawNextIcon(next.x, next.y, next.r);

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.90)';
      ctx.font = 'bold 18px ' + UI_FONT;
      ctx.fillText('再玩一次', replay.x, replay.y + 76);
      ctx.fillText(nextView.locked ? '尚未解锁' : '下一关', next.x, next.y + 76);
      ctx.fillStyle = 'rgba(255,255,255,.42)';
      ctx.font = '12px ' + UI_FONT;
      ctx.fillText('REPLAY', replay.x, replay.y + 96);
      ctx.fillText(nextView.locked ? 'LOCKED' : 'NEXT LEVEL', next.x, next.y + 96);

      roundRect(ctx, PANEL_X + 26, buttonY + 128, PANEL_W - 52, 74, 16);
      ctx.fillStyle = nextView.locked ? 'rgba(255,216,95,.10)' : 'rgba(110,240,167,.10)';
      ctx.fill();
      ctx.strokeStyle = nextView.locked ? 'rgba(255,216,95,.36)' : 'rgba(110,240,167,.32)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (nextView.locked) {
        ctx.fillStyle = 'rgba(255,255,255,.88)';
        ctx.font = 'bold 17px ' + UI_FONT;
        ctx.fillText('第' + nextView.formalNumber + '关 ' + nextView.title, VIEW_W / 2, buttonY + 152);
        ctx.fillStyle = '#ffd85f';
        ctx.font = 'bold 24px ' + UI_FONT;
        ctx.fillText('尚需 ' + nextView.remaining + ' 分解锁', VIEW_W / 2, buttonY + 184);
      } else {
        ctx.fillStyle = '#6ef0a7';
        ctx.font = 'bold 20px ' + UI_FONT;
        ctx.fillText('第' + nextView.formalNumber + '关 ' + nextView.title + ' 已解锁', VIEW_W / 2, buttonY + 158);
        ctx.fillStyle = 'rgba(255,255,255,.68)';
        ctx.font = '14px ' + UI_FONT;
        ctx.fillText('点击屏幕任意位置进入下一关', VIEW_W / 2, buttonY + 186);
      }

      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ctx.font = '12px ' + UI_FONT;
      ctx.fillText(nextView.locked ? '点击后选择已解锁关卡继续' : '左侧“再玩一次”按钮除外', VIEW_W / 2, buttonY + 214);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.64)';
      ctx.font = '15px ' + UI_FONT;
      ctx.fillText(cfg.kioskActive ? '按 空白键 直接出计分结果' : '图标出现后依序显示分数 · 点击可跳过', VIEW_W / 2, footY - 6);
      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ctx.font = '11px ' + UI_FONT;
      ctx.fillText('ICON FIRST · SCORE NEXT', VIEW_W / 2, footY + 22);
    }
    ctx.restore();
    drawPlayRewardBanner();
    updateAndDrawScoreConfetti(Date.now());
  }
