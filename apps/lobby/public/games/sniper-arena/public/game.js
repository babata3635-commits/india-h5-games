/* Shooting Range — JavaScript remake of the old AS3 Flash shooting game.
 * Red targets score points, black decoys punish you, gold targets give
 * bonus points and extra time. Four weapons, combo multiplier, 60 second
 * rounds, procedural sounds (no assets needed).
 */
(function () {
  "use strict";

  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var W = canvas.width;
  var H = canvas.height;

  var ROUND_TIME = 60;
  var HS_KEY = "shootingRangeHighScore";

  // ---------------------------------------------------------------- weapons
  var WEAPONS = [
    {
      name: "Pistol", key: "1",
      auto: false, fireDelay: 240, mag: 12, reloadTime: 900,
      pellets: 1, spread: 0, pierce: false, scoreMult: 1,
      kick: 5, shake: 3, barrel: 30, color: "#9aa3b2",
      sound: { freq: 1800, dur: 0.13, thump: 100 }
    },
    {
      name: "Shotgun", key: "2",
      auto: false, fireDelay: 800, mag: 6, reloadTime: 1700,
      pellets: 7, spread: 55, pierce: false, scoreMult: 1,
      kick: 14, shake: 9, barrel: 44, color: "#8a6f52",
      sound: { freq: 900, dur: 0.35, thump: 60 }
    },
    {
      name: "SMG", key: "3",
      auto: true, fireDelay: 90, mag: 30, reloadTime: 1400,
      pellets: 1, spread: 20, pierce: false, scoreMult: 1,
      kick: 4, shake: 2.5, barrel: 34, color: "#6f7d6a",
      sound: { freq: 2200, dur: 0.08, thump: 120 }
    },
    {
      name: "Sniper", key: "4",
      auto: false, fireDelay: 1100, mag: 5, reloadTime: 1900,
      pellets: 1, spread: 0, pierce: true, scoreMult: 2,
      kick: 20, shake: 12, barrel: 60, color: "#4d5b6e",
      sound: { freq: 1100, dur: 0.5, thump: 50 }
    }
  ];

  // ------------------------------------------------------------------ state
  var state = "menu"; // menu | playing | gameover
  var stateChangedAt = 0;

  var score, timeLeft, combo, bestCombo, shotsFired, shotsHit;
  var targets, particles, floaters;
  var weaponIndex, ammo, reloading, reloadStart, lastShotAt;
  var spawnTimer, elapsed;
  var recoil, shakeMag, redFlash, muzzleT;
  var mouse = { x: W / 2, y: H / 2, down: false };
  var highScore = 0;
  try { highScore = parseInt(localStorage.getItem(HS_KEY), 10) || 0; } catch (e) {}

  function resetGame() {
    score = 0;
    timeLeft = ROUND_TIME;
    combo = 0;
    bestCombo = 0;
    shotsFired = 0;
    shotsHit = 0;
    targets = [];
    particles = [];
    floaters = [];
    weaponIndex = 0;
    ammo = WEAPONS.map(function (w) { return w.mag; });
    reloading = false;
    lastShotAt = -1e9;
    spawnTimer = 0;
    elapsed = 0;
    recoil = 0;
    shakeMag = 0;
    redFlash = 0;
    muzzleT = -1e9;
  }
  resetGame();

  function setState(s) {
    state = s;
    stateChangedAt = performance.now();
    if (s !== "gameover") khHideExtendOffer();
  }

  // --------------------------------------------- KHELO24 Sun Value hooks
  var EXTEND_COST = 5000, EXTEND_SECONDS = 15;
  var extendUsed = 0; // times extended this round
  var extendOffered = false;
  var extendBtn; // set once DOM is ready

  function khExtendBtn() {
    if (!extendBtn) extendBtn = document.getElementById("khExtend");
    return extendBtn;
  }

  function khShowExtendOffer() {
    var btn = khExtendBtn();
    if (!btn || !window.KHBridge) return;
    extendOffered = true;
    btn.textContent = "☀ " + KHBridge.t({
      en: "Extend +15s for 5,000 Sun",
      hi: "5,000 Sun में +15 सेकंड जोड़ें",
      zh: "消耗 5,000 阳光值续时 15 秒",
    });
    btn.disabled = false;
    btn.style.display = "block";
  }

  function khHideExtendOffer() {
    var btn = khExtendBtn();
    extendOffered = false;
    if (btn) btn.style.display = "none";
  }

  // inline onclick target (button lives in index.html)
  window.khExtendTime = function () {
    var btn = khExtendBtn();
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    window.KHBridge.spend("sniper-extend", EXTEND_COST, "Sniper Arena: +15s time", function () {
      // paid: resume the round with extra seconds
      timeLeft = EXTEND_SECONDS;
      extendUsed++;
      elapsed = Math.max(0, elapsed - EXTEND_SECONDS); // keep spawn ramp consistent
      setState("playing");
    });
  };

  if (window.KHBridge) {
    KHBridge.on("lang", function () { if (extendOffered) khShowExtendOffer(); });
  }

  function multiplier() {
    return 1 + Math.min(4, Math.floor(combo / 5));
  }

  // ------------------------------------------------------------------ audio
  var actx = null;
  var noiseBuf = null;

  function audioInit() {
    if (actx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    actx = new AC();
    noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function env(node, t0, peak, dur) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.linearRampToValueAtTime(peak, t0 + 0.005);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  function playShot(w) {
    if (!actx) return;
    var t = actx.currentTime;
    // noise crack
    var src = actx.createBufferSource();
    src.buffer = noiseBuf;
    var lp = actx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = w.sound.freq;
    var g = actx.createGain();
    env(g, t, 0.5, w.sound.dur);
    src.connect(lp).connect(g).connect(actx.destination);
    src.start(t);
    src.stop(t + w.sound.dur + 0.05);
    // low thump
    var osc = actx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(w.sound.thump, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    var g2 = actx.createGain();
    env(g2, t, 0.4, 0.15);
    osc.connect(g2).connect(actx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  function playHit(mult, gold) {
    if (!actx) return;
    var t = actx.currentTime;
    var base = gold ? 880 : 660;
    [base, base * 1.5].forEach(function (f, i) {
      var osc = actx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f * (1 + 0.06 * (mult - 1));
      var g = actx.createGain();
      env(g, t + i * 0.03, 0.25, 0.18);
      osc.connect(g).connect(actx.destination);
      osc.start(t + i * 0.03);
      osc.stop(t + i * 0.03 + 0.25);
    });
  }

  function playBuzz() {
    if (!actx) return;
    var t = actx.currentTime;
    var osc = actx.createOscillator();
    osc.type = "square";
    osc.frequency.value = 110;
    var g = actx.createGain();
    env(g, t, 0.2, 0.28);
    osc.connect(g).connect(actx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  function playClick(when) {
    if (!actx) return;
    var t = actx.currentTime + (when || 0);
    var src = actx.createBufferSource();
    src.buffer = noiseBuf;
    var hp = actx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2500;
    var g = actx.createGain();
    env(g, t, 0.18, 0.04);
    src.connect(hp).connect(g).connect(actx.destination);
    src.start(t);
    src.stop(t + 0.08);
  }

  // ---------------------------------------------------------------- targets
  // type: red (score) | black (decoy, penalty) | gold (bonus + time)
  function spawnTarget() {
    var roll = Math.random();
    var type = roll < 0.68 ? "red" : roll < 0.88 ? "black" : "gold";
    var progress = elapsed / ROUND_TIME;
    var r = type === "gold" ? 22 : 34 + Math.random() * 14 - progress * 8;
    var life = (type === "gold" ? 1.5 : 2.4) - progress * 0.8;
    targets.push({
      type: type,
      x: 60 + r + Math.random() * (W - 120 - 2 * r),
      y: 90 + r + Math.random() * (H - 230 - 2 * r),
      r: r,
      age: 0,
      life: life
    });
  }

  function targetScale(t) {
    var IN = 0.15, OUT = 0.3;
    if (t.age < IN) return t.age / IN;
    if (t.age > t.life - OUT) return Math.max(0, (t.life - t.age) / OUT);
    return 1;
  }

  // ---------------------------------------------------------------- effects
  function burst(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 60 + Math.random() * 240;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.4 + Math.random() * 0.4, age: 0,
        size: 2 + Math.random() * 3, color: color, g: 500
      });
    }
  }

  function addFloater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color, age: 0, life: 0.9 });
  }

  // --------------------------------------------------------------- shooting
  function currentWeapon() { return WEAPONS[weaponIndex]; }

  function startReload() {
    var w = currentWeapon();
    if (reloading || ammo[weaponIndex] === w.mag) return;
    reloading = true;
    reloadStart = performance.now();
    playClick(0);
    playClick(w.reloadTime / 1000 * 0.6);
  }

  function switchWeapon(i) {
    if (i === weaponIndex || i < 0 || i >= WEAPONS.length) return;
    // KHELO24 Sun Value: Shotgun (idx 1) and Sniper (idx 3) are paid swaps
    if (window.KHBridge && (i === 1 || i === 3)) {
      var paidIdx = i;
      window.KHBridge.spend("sniper-weapon-" + WEAPONS[paidIdx].name, 2000,
        "Sniper Arena: " + WEAPONS[paidIdx].name + " unlock",
        function () { commitWeaponSwitch(paidIdx); });
      return;
    }
    commitWeaponSwitch(i);
  }

  function commitWeaponSwitch(i) {
    weaponIndex = i;
    reloading = false;
    playClick(0);
  }

  function tryFire() {
    if (state !== "playing") return;
    var w = currentWeapon();
    var now = performance.now();
    if (reloading || now - lastShotAt < w.fireDelay) return;
    if (ammo[weaponIndex] <= 0) {
      playClick(0);
      lastShotAt = now;
      startReload();
      return;
    }
    ammo[weaponIndex]--;
    lastShotAt = now;
    muzzleT = now;
    shotsFired++;
    recoil = Math.min(30, recoil + w.kick);
    shakeMag = Math.min(14, shakeMag + w.shake);
    playShot(w);

    var hitAny = false;
    for (var p = 0; p < w.pellets; p++) {
      var a = Math.random() * Math.PI * 2;
      var d = Math.random() * w.spread;
      if (hitPoint(mouse.x + Math.cos(a) * d, mouse.y + Math.sin(a) * d, w)) {
        hitAny = true;
      }
    }
    if (hitAny) {
      shotsHit++;
    } else {
      combo = 0;
      burst(mouse.x, mouse.y, "#5a5f6a", 4); // wall dust on miss
    }
    if (ammo[weaponIndex] <= 0) startReload();
  }

  // returns true if the point destroyed at least one scoring target
  function hitPoint(x, y, w) {
    var hit = false;
    // topmost first
    for (var i = targets.length - 1; i >= 0; i--) {
      var t = targets[i];
      var r = t.r * targetScale(t);
      if (r <= 1) continue;
      var dx = x - t.x, dy = y - t.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > r) continue;

      targets.splice(i, 1);
      if (t.type === "black") {
        score = Math.max(0, score - 100);
        combo = 0;
        redFlash = 0.55;
        burst(t.x, t.y, "#20232b", 14);
        addFloater(t.x, t.y, "-100", "#ff5544");
        playBuzz();
      } else {
        var frac = dist / r;
        var base = frac < 0.2 ? 100 : frac < 0.55 ? 50 : 25;
        if (t.type === "gold") {
          base = 150;
          timeLeft = Math.min(99, timeLeft + 2);
          addFloater(t.x, t.y - 18, "+2s", "#ffd75e");
        }
        combo++;
        bestCombo = Math.max(bestCombo, combo);
        var pts = base * multiplier() * w.scoreMult;
        score += pts;
        burst(t.x, t.y, t.type === "gold" ? "#ffd75e" : "#ff4b3a", 12);
        addFloater(t.x, t.y, "+" + pts + (frac < 0.2 && t.type === "red" ? " BULLSEYE" : ""),
          t.type === "gold" ? "#ffd75e" : "#ffffff");
        playHit(multiplier(), t.type === "gold");
        hit = true;
      }
      if (!w.pierce) break; // sniper drills through stacked targets
    }
    return hit;
  }

  // ------------------------------------------------------------------ input
  function canvasPos(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  canvas.addEventListener("mousemove", function (e) {
    var p = canvasPos(e);
    mouse.x = p.x;
    mouse.y = p.y;
  });

  canvas.addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    audioInit();
    if (actx && actx.state === "suspended") actx.resume();
    mouse.down = true;
    var now = performance.now();
    if (state === "menu") {
      resetGame();
      setState("playing");
    } else if (state === "gameover") {
      if (now - stateChangedAt > 600) setState("menu");
    } else {
      tryFire();
    }
  });

  window.addEventListener("mouseup", function () { mouse.down = false; });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  window.addEventListener("keydown", function (e) {
    if (state !== "playing") return;
    if (e.key === "r" || e.key === "R") startReload();
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= WEAPONS.length) switchWeapon(n - 1);
  });

  canvas.addEventListener("wheel", function (e) {
    e.preventDefault();
    if (state !== "playing") return;
    var dir = e.deltaY > 0 ? 1 : -1;
    switchWeapon((weaponIndex + dir + WEAPONS.length) % WEAPONS.length);
  }, { passive: false });

  // ----------------------------------------------------------------- update
  function update(dt) {
    if (state !== "playing") return;

    elapsed += dt;
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      if (score > highScore) {
        highScore = score;
        try { localStorage.setItem(HS_KEY, String(highScore)); } catch (e) {}
      }
      setState("gameover");
      khShowExtendOffer();
      return;
    }

    // full-auto
    if (mouse.down && currentWeapon().auto) tryFire();

    // reload finish
    if (reloading && performance.now() - reloadStart >= currentWeapon().reloadTime) {
      reloading = false;
      ammo[weaponIndex] = currentWeapon().mag;
    }

    // spawning ramps up over the round
    var progress = elapsed / ROUND_TIME;
    var interval = 0.9 - progress * 0.45;
    var maxTargets = 3 + Math.floor(progress * 3);
    spawnTimer -= dt;
    if (spawnTimer <= 0 && targets.length < maxTargets) {
      spawnTarget();
      spawnTimer = interval * (0.7 + Math.random() * 0.6);
    }

    // targets age out
    for (var i = targets.length - 1; i >= 0; i--) {
      targets[i].age += dt;
      if (targets[i].age >= targets[i].life) targets.splice(i, 1);
    }

    // particles
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.age += dt;
      if (p.age >= p.life) { particles.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // floating texts
    for (i = floaters.length - 1; i >= 0; i--) {
      floaters[i].age += dt;
      floaters[i].y -= 40 * dt;
      if (floaters[i].age >= floaters[i].life) floaters.splice(i, 1);
    }

    recoil = Math.max(0, recoil - 90 * dt);
    shakeMag = Math.max(0, shakeMag - 30 * dt);
    redFlash = Math.max(0, redFlash - 1.5 * dt);
  }

  // ------------------------------------------------------------------- draw
  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1b1e28");
    g.addColorStop(0.75, "#14161d");
    g.addColorStop(1, "#0e1015");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // range lane lines
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    for (var x = 80; x < W; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 70);
      ctx.lineTo(x, H - 90);
      ctx.stroke();
    }
    // floor
    ctx.fillStyle = "#171a22";
    ctx.fillRect(0, H - 90, W, 90);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.moveTo(0, H - 90);
    ctx.lineTo(W, H - 90);
    ctx.stroke();
  }

  function drawTarget(t) {
    var s = targetScale(t);
    if (s <= 0) return;
    var r = t.r * s;
    var rings;
    if (t.type === "red") rings = ["#e8e6e0", "#e33224", "#e8e6e0", "#e33224", "#e33224"];
    else if (t.type === "black") rings = ["#2a2d35", "#42454e", "#2a2d35", "#42454e", "#2a2d35"];
    else rings = ["#b58a1f", "#ffd75e", "#b58a1f", "#ffd75e", "#ffd75e"];

    ctx.save();
    ctx.translate(t.x, t.y);
    // stand
    ctx.fillStyle = "#0b0c10";
    ctx.fillRect(-3, r - 2, 6, Math.max(0, H - 90 - t.y - r + 2));
    var radii = [1, 0.72, 0.48, 0.26, 0.1];
    for (var i = 0; i < radii.length; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, r * radii[i], 0, Math.PI * 2);
      ctx.fillStyle = rings[i];
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGun() {
    var w = currentWeapon();
    var baseX = W / 2 + (mouse.x - W / 2) * 0.55;
    var baseY = H + 26;
    var angle = Math.atan2(mouse.y - baseY, mouse.x - baseX);

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(angle);
    ctx.translate(-recoil, 0);

    // arm / grip
    ctx.fillStyle = "#2c2f38";
    ctx.fillRect(-26, -9, 30, 26);
    // body
    ctx.fillStyle = w.color;
    ctx.fillRect(-6, -12, 26, 20);
    // barrel
    ctx.fillStyle = "#3a3f4a";
    ctx.fillRect(20, -8, w.barrel, 11);
    // sight
    ctx.fillStyle = "#20232b";
    ctx.fillRect(8, -16, 6, 6);

    // muzzle flash
    var since = performance.now() - muzzleT;
    if (since < 70) {
      var fx = 20 + w.barrel + 6;
      var fs = (1 - since / 70) * (w.pellets > 1 ? 26 : 18);
      ctx.fillStyle = "rgba(255, 220, 120, 0.9)";
      ctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2;
        var rr = i % 2 === 0 ? fs : fs * 0.45;
        ctx.lineTo(fx + Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCrosshair() {
    var w = currentWeapon();
    var gap = 7 + w.spread * 0.35 + recoil * 0.8;
    ctx.save();
    ctx.translate(mouse.x, mouse.y);
    ctx.strokeStyle = reloading ? "rgba(255,255,255,0.35)" : "#e8e6e0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, gap + 6, 0, Math.PI * 2);
    ctx.stroke();
    [[gap, 0, gap + 9, 0], [-gap, 0, -gap - 9, 0], [0, gap, 0, gap + 9], [0, -gap, 0, -gap - 9]]
      .forEach(function (l) {
        ctx.beginPath();
        ctx.moveTo(l[0], l[1]);
        ctx.lineTo(l[2], l[3]);
        ctx.stroke();
      });
    ctx.fillStyle = "#ff4b3a";
    ctx.fillRect(-1, -1, 2, 2);

    // reload progress ring
    if (reloading) {
      var frac = Math.min(1, (performance.now() - reloadStart) / w.reloadTime);
      ctx.strokeStyle = "#ffd75e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, gap + 12, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHUD() {
    ctx.textBaseline = "top";
    // score
    ctx.fillStyle = "#e8e6e0";
    ctx.font = "bold 26px 'Segoe UI', Arial";
    ctx.textAlign = "left";
    ctx.fillText("SCORE " + score, 18, 14);
    ctx.font = "13px 'Segoe UI', Arial";
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillText("BEST " + highScore, 18, 46);

    // timer
    ctx.textAlign = "right";
    ctx.font = "bold 26px 'Segoe UI', Arial";
    ctx.fillStyle = timeLeft <= 10 ? "#ff5544" : "#e8e6e0";
    ctx.fillText(Math.ceil(timeLeft) + "s", W - 18, 14);

    // combo
    if (combo >= 2) {
      ctx.textAlign = "center";
      ctx.font = "bold 20px 'Segoe UI', Arial";
      ctx.fillStyle = "#ffd75e";
      ctx.fillText(combo + " COMBO  x" + multiplier(), W / 2, 14);
    }

    // weapon panel
    ctx.textAlign = "left";
    var y = H - 78;
    for (var i = 0; i < WEAPONS.length; i++) {
      var w = WEAPONS[i];
      var sel = i === weaponIndex;
      ctx.fillStyle = sel ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)";
      ctx.fillRect(14, y, 150, 16);
      ctx.font = sel ? "bold 12px 'Segoe UI', Arial" : "12px 'Segoe UI', Arial";
      ctx.fillStyle = sel ? "#ffffff" : "rgba(255,255,255,0.5)";
      ctx.fillText("[" + w.key + "] " + w.name, 20, y + 2);
      ctx.textAlign = "right";
      ctx.fillText(ammo[i] + "/" + w.mag, 158, y + 2);
      ctx.textAlign = "left";
      y += 18;
    }
    if (reloading) {
      ctx.fillStyle = "#ffd75e";
      ctx.font = "bold 13px 'Segoe UI', Arial";
      ctx.fillText("RELOADING...", 172, H - 76);
    } else if (ammo[weaponIndex] === 0) {
      ctx.fillStyle = "#ff5544";
      ctx.font = "bold 13px 'Segoe UI', Arial";
      ctx.fillText("PRESS R", 172, H - 76);
    }
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = 1 - p.age / p.life;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < floaters.length; i++) {
      var f = floaters[i];
      ctx.globalAlpha = 1 - f.age / f.life;
      ctx.fillStyle = f.color;
      ctx.font = "bold 16px 'Segoe UI', Arial";
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawMenu() {
    ctx.fillStyle = "rgba(10,11,15,0.82)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#e8e6e0";
    ctx.font = "bold 52px 'Segoe UI', Arial";
    ctx.fillText("SHOOTING RANGE", W / 2, 90);
    ctx.font = "16px 'Segoe UI', Arial";
    ctx.fillStyle = "#ffd75e";
    ctx.fillText("JavaScript remake of the classic Flash game", W / 2, 152);

    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "15px 'Segoe UI', Arial";
    var lines = [
      "Shoot RED targets — bullseye pays 100",
      "GOLD targets: +150 and +2 seconds",
      "Avoid BLACK decoys: -100 and combo lost",
      "",
      "1-4 or mouse wheel: switch weapon    R: reload",
      "Pistol · Shotgun (spread) · SMG (hold to fire) · Sniper (2x points, pierces)"
    ];
    for (var i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], W / 2, 210 + i * 26);
    }
    if (highScore > 0) {
      ctx.fillStyle = "#ffd75e";
      ctx.font = "bold 17px 'Segoe UI', Arial";
      ctx.fillText("HIGH SCORE: " + highScore, W / 2, 390);
    }
    if (Math.floor(performance.now() / 600) % 2 === 0) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px 'Segoe UI', Arial";
      ctx.fillText("CLICK TO START", W / 2, 440);
    }
  }

  function drawGameOver() {
    ctx.fillStyle = "rgba(10,11,15,0.82)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#e8e6e0";
    ctx.font = "bold 44px 'Segoe UI', Arial";
    ctx.fillText("TIME'S UP", W / 2, 100);

    ctx.font = "bold 34px 'Segoe UI', Arial";
    ctx.fillStyle = "#ffd75e";
    ctx.fillText(score + " POINTS", W / 2, 170);
    if (score >= highScore && score > 0) {
      ctx.font = "bold 16px 'Segoe UI', Arial";
      ctx.fillText("NEW HIGH SCORE!", W / 2, 214);
    }

    var acc = shotsFired > 0 ? Math.round(100 * shotsHit / shotsFired) : 0;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "16px 'Segoe UI', Arial";
    ctx.fillText("Accuracy " + acc + "%   ·   Best combo " + bestCombo +
      "   ·   Shots " + shotsFired, W / 2, 260);

    if (Math.floor(performance.now() / 600) % 2 === 0) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px 'Segoe UI', Arial";
      ctx.fillText("CLICK TO CONTINUE", W / 2, 340);
    }
  }

  function draw() {
    ctx.save();
    if (shakeMag > 0.1) {
      ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
    }
    drawBackground();
    for (var i = 0; i < targets.length; i++) drawTarget(targets[i]);
    drawParticles();
    if (state === "playing") drawGun();
    ctx.restore();

    if (redFlash > 0) {
      ctx.fillStyle = "rgba(255,40,20," + (redFlash * 0.35) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    if (state === "playing") drawHUD();
    else if (state === "menu") drawMenu();
    else drawGameOver();

    drawCrosshair();
  }

  // ------------------------------------------------------------------- loop
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
