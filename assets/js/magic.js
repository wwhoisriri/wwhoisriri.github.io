const room = document.querySelector('#room');
const canvas = room.querySelector('canvas');
const ctx = canvas.getContext('2d');
const actions = room.querySelector('.actions');
const sleepButton = actions.querySelector('[data-action="sleep"]');
const statusLine = room.querySelector('#status');
const outline = '#483742';
const walkRules = JSON.parse(room.dataset.walkRules);
const floor = 159, width = 480, height = 210;

// Keep game coordinates fixed while rendering at the screen's physical resolution.
new ResizeObserver(([entry]) => {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(entry.contentRect.width * ratio));
  canvas.height = Math.max(1, Math.round(entry.contentRect.height * ratio));
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
}).observe(canvas);

let mood = 'idle', changed = 0, petUntil = 0, busy = false, revision = 0;
let nextSleepFrame = 0;
let game = null, lastFrame = 0, hitbox = null;

function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function backdrop() {
  rect(0, 0, width, floor, '#eadfd8');
  rect(13, 9, 164, 119, '#c6bcb9');
  rect(16, 7, 158, 116, '#70898b');
  rect(21, 12, 148, 106, '#a7ddee');
  ctx.fillStyle = '#fff1aa';
  ctx.beginPath();
  ctx.arc(59, 39, 13, 0, Math.PI * 2);
  ctx.fill();
  for (const [x,y] of [[85,48],[128,29]]) {
    rect(x,y,24,4,'#eff9f7'); rect(x+6,y-3,11,4,'#eff9f7');
  }
  for (let i=0; i<10; i++) {
    const top = 77 + (i*17 % 28), x = 21+i*15;
    rect(x, top, 14, 118-top, i%2 ? '#93aeb3' : '#819ea7');
    for (let y=top+4; y<114; y+=9) rect(x+4,y,3,3,'#daebeb');
  }
  rect(96, 11, 4, 109, '#68667e');
  rect(11, 119, 170, 6, '#ded8e5');
  rect(14, 125, 163, 3, '#9392a8');
  // Floating shelf with paperbacks and a trailing plant.
  rect(323, 79, 111, 4, '#88869e');
  rect(320, 75, 115, 5, '#656278');
  for (let i=0; i<5; i++) {
    const x=330+i*7, h=16+i*7%12;
    rect(x,75-h,6,h,['#626b81','#c89ba5','#7c8b7b','#8c6678','#b6a48b'][i]);
    rect(x+1,79-h,4,2,'#f7ece4');
  }
  rect(393,61,23,14,'#b67762');
  rect(394,63,3,10,'#c98e75');
  rect(390,58,29,5,'#d39b83');
  for (const [x,y] of [[383,46],[392,40],[401,35],[411,43],[419,51],[422,61],[421,71]]) {
    rect(x,y,7,8,'#50766f'); rect(x+2,y,6,4,'#75958a');
  }
  rect(400,45,3,14,'#577970');
  rect(0, floor-6, width, 5, '#c8bcb4');
  const woods = ['#b98868','#c79874','#b48163','#c09170'];
  const seams = [floor-1, floor+11, floor+28, height];
  for (let row=0; row<3; row++) {
    const y = seams[row], h = seams[row+1] - y, length = 108 + row*18;
    for (let col=0, x=-row*47; x<width; col++, x+=length) {
      rect(x,y,length,h,woods[(col+2*row)%woods.length]);
      rect(x,y,length,1,'#98735c');
      rect(x,y+1,1,h-1,'#a37a60');
      rect(x+7,y+3,length-21,1,'#d4aa87');
      rect(x+18+col%3*8,y+h-4,24,1,'#b0876b');
    }
  }
  // Sunlight on the boards, split by the window mullion.
  ctx.fillStyle = 'rgba(255,244,189,.33)';
  for (const x of [26,101]) {
    ctx.beginPath();
    ctx.moveTo(x, floor); ctx.lineTo(x+66, floor);
    ctx.lineTo(x+132, height); ctx.lineTo(x+52, height);
    ctx.closePath(); ctx.fill();
  }
}

function street(distance) {
  rect(0,0,width,floor,'#bbd7da');
  rect(44,20,23,23,'#ffe7ae');
  for (let i = 0; i < 10; i++) {
    const x = i * 58 - Math.floor(distance * .13) % 58;
    const top = 60 + ((i + Math.floor(distance * .13 / 58)) % 3) * 10;
    rect(x,top,52,floor-top,'#a2acba');
    for (let y=top+8; y<135; y+=15) {
      for (let col=0; col<4; col++) rect(x+6+col*11,y,5,7,'#ebd6bc');
    }
  }
  for (let x = -(distance * .48 % 124); x < width; x += 124) {
    rect(x+16,96,5,55,'#735e58');
    rect(x+3,88,31,26,'#678e80');
    rect(x+8,78,22,32,'#81a68c');
    rect(x+11,75,12,8,'#94b299');
  }
  rect(0,149,width,10,'#b3c09c');
  rect(0,floor,width,21,'#d7c6ae');
  for (let x=-(distance%50); x<width; x+=50) rect(x,floor+5,2,15,'#baa994');
  rect(0,180,width,5,'#8e8585');
  rect(0,185,width,25,'#676474');
  for (let x=-(distance%96); x<width; x+=96) rect(x,202,36,3,'#e1cfad');
}

// Each strip gives its left edge, height above the pavement, width, thickness and colour.
const coneStrips = [
  [10,22,5,5,'#b6654a'], [8,17,9,5,'#e19a68'], [6,12,13,5,'#ffecce'],
  [4,7,17,5,'#d78057'], [0,3,25,3,outline]
];
const barrierStrips = [
  [6,12,5,12,outline], [41,12,5,12,outline],
  [0,17,52,10,outline], [2,15,48,6,'#ffe9ae']
];
for (let x = 4; x < 46; x += 12) {
  barrierStrips.push([x,15,5,3,'#a95944'], [x+3,12,5,3,'#a95944']);
}

function roadObstacle(strips, minSpeed, offsets = [0]) {
  const parts = offsets.flatMap(offset => strips.map(([x, ...rest]) => [offset+x, ...rest]));
  return {parts, minSpeed, width: Math.max(...parts.map(([x,,w]) => x+w))};
}

const roadObstacles = [
  roadObstacle(coneStrips, 0), roadObstacle(barrierStrips, 0),
  roadObstacle(coneStrips, 365, [0,29]), roadObstacle(coneStrips, 445, [0,29,58])
];

function hitsPatrick({x, shape}) {
  return shape.parts.some(([left, top, w]) =>
    x+left < 97 && x+left+w > 60 && game.height < top
  );
}

// Build the cushion on the same pixel grid as sleeping Patrick.
function makeBedLayer(front) {
  const sprite = document.createElement('canvas');
  sprite.width = 46;
  sprite.height = 19;
  const brush = sprite.getContext('2d');
  for (let y = 0; y < sprite.height; y++) {
    for (let x = 0; x < sprite.width; x++) {
      const dx = x - 22.5;
      const outside = (dx / 22) ** 2 + ((y - 9) / 8.5) ** 2;
      if (outside > 1) continue;
      const hollow = (dx / 17) ** 2 + ((y - 7) / 4.8) ** 2;
      if (front && (y < 7 || hollow <= 1)) continue;
      let color = '#faf4ea';
      if (hollow <= 1) color = y < 7 ? '#d6c6bf' : '#e8dcd4';
      else if (y >= 15) color = '#c9b9b3';
      else if (y >= 13) color = '#e2d4cc';
      else if (y >= 9 || outside > .9) color = '#f1e6dd';
      brush.fillStyle = color;
      brush.fillRect(x, y, 1, 1);
    }
  }
  return sprite;
}

const bedBack = makeBedLayer(false);
const bedFront = makeBedLayer(true);

function dogBed(front) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(front ? bedFront : bedBack, 314, floor-28, 138, 57);
  ctx.restore();
}

// One silhouette from ears to paws; poses move its rows on the pixel grid.
const coat = {
  k: '#0e0d0e', b: '#201e20', d: '#29272a', g: '#363438',
  h: '#464449', e: '#91585f', p: '#b97078', t: '#f48f99',
  i: '#21191a', a: '#805e49', w: '#fff5e9'
};
const patrickSprite = new Image();
patrickSprite.src = '/assets/img/patrick.png';

// Opaque silhouette in the original PNG, mapped to the animation's 84 × 78 grid.
function drawSpritePart(sx, sy, sw, sh, dx, dy, dw, dh, target = ctx) {
  const scaleX = 1187 / 84, scaleY = 1100 / 78;
  target.drawImage(patrickSprite, 56 + sx * scaleX, 69 + sy * scaleY,
    sw * scaleX, sh * scaleY, dx, dy, dw, dh);
}

const curledPatrick = [
  '................kk.....kk',
  '................kbk...kpk',
  '......kkkkkkk...kpekkkeek',
  '....kkddgggddkkkbbeebbbbk',
  '..kkdgghgggbbbbbbbbdggbbk',
  '.kdggbbbbbbbbbbbbbbbbbdbbk',
  '.kddbbbbbbbbbbbdbbiibbbiik',
  'kddbbbbbbbbbbbbdddbbbbgggkk',
  'kdbbbbbbbbbbbbbbddgggggggkk',
  'kbbddggddbbbbbbbbdddddkkkk',
  '.kbggggggggdddddddggggdk',
  '..kkdddgggggggggdddddkk',
  '....kkkkkkkkkkkkkkkkk'
];

// Composite at native sprite resolution so fractional screen scaling cannot
// expose the background between adjacent pixels of the coat.
const sleepSprite = document.createElement('canvas');
sleepSprite.width = Math.max(...curledPatrick.map(row => row.length));
sleepSprite.height = curledPatrick.length;
const sleepCtx = sleepSprite.getContext('2d');
curledPatrick.forEach((row, y) => {
  for (let x=0; x<row.length; x++) {
    if (row[x] === '.') continue;
    sleepCtx.fillStyle = coat[row[x]];
    sleepCtx.fillRect(x,y,1,1);
  }
});

function sleepingPatrick(x,y,t) {
  const spriteHeight = 3 * sleepSprite.height + Math.sin(t * 2) * .75;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sleepSprite, x-39, y-spriteHeight, sleepSprite.width*3, spriteHeight);
  ctx.restore();
}

// Assemble the moving legs on an integer grid before scaling the whole frame.
const strideFrames = new Map();
function strideFrame(step) {
  if (strideFrames.has(step)) return strideFrames.get(step);
  // From row 63 the clear gap between the paws runs through column 34.
  const w = 84, h = 78, hip = 63, split = 34, density = 4;
  const frame = document.createElement('canvas');
  frame.width = w * density;
  frame.height = h * density;
  const brush = frame.getContext('2d');
  brush.scale(density, density);
  brush.imageSmoothingEnabled = false;
  function part(x, y, sw, sh, dx) {
    drawSpritePart(x, y, sw, sh, x+dx, y, sw, sh, brush);
  }
  part(0, 0, w, hip, 0);
  for (let y = hip; y < h; y++) {
    const dx = Math.round(step * (y - hip) / (h - hip));
    part(0, y, split, 1, dx);
    part(split, y, w-split, 1, -dx);
  }
  strideFrames.set(step, frame);
  return frame;
}

// Split at the neckline; rotate the head as one piece around its joint.
const headMask = new Path2D();
headMask.moveTo(29, 0);
headMask.lineTo(29, 35);
headMask.lineTo(43, 39);
headMask.lineTo(49, 45);
headMask.lineTo(60, 50);
headMask.lineTo(84, 53);
headMask.lineTo(84, 0);
headMask.closePath();
const bodyMask = new Path2D(headMask);
bodyMask.rect(0, 0, 84, 78);

function drawPatrick(x, y, pose, t, direction = 1, scale = 2, eatingTime = 0) {
  if (!patrickSprite.naturalWidth) return;
  const w = 84, h = 78;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(direction * scale / 3, scale / 3);
  ctx.imageSmoothingEnabled = false;
  ctx.translate(-w / 2, -h);
  if (pose === 'pet') {
    // Lean towards the hand around the planted paws.
    ctx.transform(1, 0, -.035, 1, .035 * h, 0);
  }
  if (pose === 'eat') {
    const phase = eatingTime / biteDuration;
    const angle = .57 * Math.sin(Math.PI * phase) ** 2;
    // Fur underneath both layers keeps the shoulder joined throughout the nod.
    rect(37, 37, 15, 8, '#201e20');
    rect(42, 40, 16, 8, '#252327');
    rect(48, 44, 13, 7, '#302d32');
    ctx.save();
    ctx.clip(bodyMask, 'evenodd');
    drawSpritePart(0, 0, w, h, 0, 0, w, h);
    ctx.restore();
    ctx.translate(39, 38);
    ctx.rotate(angle);
    ctx.translate(-39, -38);
    ctx.clip(headMask);
    drawSpritePart(0, 0, w, h, 0, 0, w, h);
  } else if (pose === 'run' || pose === 'walk' || pose === 'jump') {
    const stride = pose === 'jump' ? 4 : pose === 'walk' ? Math.sin(t * 10) * 3 : Math.sin(t * 22) * 5;
    ctx.drawImage(strideFrame(Math.round(stride)), 0, 0, w, h);
  } else if (pose === 'idle' || pose === 'pet') {
    // The upper-left patch contains only the tail. Anchor it at the rump.
    const edge = 18, root = 37;
    // A single outline keeps the body continuous at fractional display scales.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(edge, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.lineTo(0, root);
    ctx.lineTo(edge, root);
    ctx.closePath();
    ctx.clip();
    drawSpritePart(0, 0, w, h, 0, 0, w, h);
    ctx.restore();
    ctx.save();
    const wag = .36 * Math.sin(t * (pose === 'pet' ? 13 : 7));
    ctx.transform(1, 0, wag, 1, -wag * root, 0);
    drawSpritePart(0, 0, edge, root+1, 0, 0, edge, root+1);
    ctx.restore();
  } else {
    drawSpritePart(0, 0, w, h, 0, 0, w, h);
  }
  if (pose === 'wide') {
    for (const [ex, ey] of [[49, 23], [65, 20]]) {
      // Stepped corners and an off-centre pupil keep the expression pixel-shaped.
      rect(ex+2, ey, 10, 13, coat.k);
      rect(ex, ey+2, 14, 9, coat.k);
      rect(ex+2, ey+2, 10, 9, coat.w);
      rect(ex+5, ey+2, 7, 9, coat.i);
      rect(ex+6, ey+3, 2, 2, '#fff');
    }
  }
  ctx.restore();
}

const bowlX = 82;
const meal = { jump: 1, run: 1.55, eat: 2.45, home: 4.45, end: 6 };
const biteDuration = (meal.home - meal.eat) / 2;
// Overlapping staggered rows fit inside the bowl's 38-pixel opening.
const kibble = [];
for (const [row, count] of [8, 7, 5, 3].entries()) {
  for (let i = 0; i < count; i++) {
    const col = i % 2 === 0 ? Math.floor(i / 2) : count - 1 - Math.floor(i / 2);
    kibble.push({
      x: bowlX - 2 + (col - (count - 1) / 2) * 4,
      y: floor + 7 - row * 2 - (col % 3 === 1 ? 1 : 0)
    });
  }
}

function foodBowl(age) {
  const rim = floor + 7;
  rect(bowlX-22,rim,44,5,'#c38e91');
  rect(bowlX-19,rim+1,38,4,'#805d61');
  // Clear the whole mound as the muzzle reaches the bowl on the second dip.
  if (age >= 0 && age < meal.eat + 1.5 * biteDuration) {
    for (let i = 0; i < kibble.length; i++) {
      const fall = Math.min(1, (age - i * .027) / .32);
      if (fall < 0) break;
      const grain = kibble[i];
      const x = grain.x + (1 - fall) * (bowlX - grain.x - 3 + i % 5);
      const y = grain.y - (1 - fall * fall) * 32;
      const px = Math.round(x / 2) * 2, py = Math.round(y / 2) * 2;
      rect(px, py, 6, 4, '#633b2c');
      rect(px, py, 4, 4, i % 2 ? '#975f3b' : '#855033');
      rect(px, py, 2, 2, '#c58a56');
    }
  }
  rect(bowlX-22,rim+4,44,4,'#f1ccce');
  rect(bowlX-24,rim+8,48,5,'#d7a5a7');
  rect(bowlX-25,rim+13,50,3,'#b17f82');
}

function roomScene(now) {
  const t = now / 1000, age = (now - changed)/1000;
  backdrop();
  dogBed(false);
  const standingX = width / 2, standingY = floor + 22;
  let x = standingX, y = standingY, pose = 'idle', direction = 1;
  if (mood === 'sleep') {
    x = 383; y = floor+1; pose = 'sleep';
  } else if (mood === 'feed' && age < meal.end) {
    const atBowl = bowlX + 39;
    direction = -1;
    if (age < meal.jump) {
      pose = 'watch';
    } else if (age < meal.run) {
      pose = 'wide';
      const progress = (age - meal.jump) / (meal.run - meal.jump);
      y -= 28 * 4 * progress * (1 - progress);
    } else if (age < meal.eat) {
      pose = 'run';
      x += (atBowl - standingX) * (age - meal.run) / (meal.eat - meal.run);
    } else if (age < meal.home) {
      pose = 'eat';
      x = atBowl;
    } else {
      pose = 'walk';
      direction = 1;
      x = atBowl + (standingX - atBowl) * (age - meal.home) / (meal.end - meal.home);
    }
  }
  if (now < petUntil && pose === 'idle') pose = 'pet';
  foodBowl(mood === 'feed' ? age : -1);
  if (pose === 'sleep') sleepingPatrick(x,y,t);
  else drawPatrick(x,y,pose,t,direction,3,age - meal.eat);
  dogBed(true);
  hitbox = {x, y};
  if (pose === 'sleep') {
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#49494d';
    ctx.fillText('z Z', x+14, y-48-Math.floor(t%2)*2);
  }
  if (now < petUntil) {
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#d63a48';
    ctx.fillText('♥', x-16, y-78-Math.floor((1.1-(petUntil-now)/1000)*9));
  }
}

const startHint = matchMedia('(pointer: coarse)').matches
  ? 'Коснитесь экрана, чтобы прыгнуть' : 'Нажмите пробел, чтобы прыгнуть';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Build an opaque pixel mask first so the outline follows each letter.
function pixelLetters(text, fontSize) {
  const mask = document.createElement('canvas');
  const ink = mask.getContext('2d');
  const font = `bold ${fontSize}px system-ui, sans-serif`;
  ink.font = font;
  mask.width = Math.ceil(ink.measureText(text).width) + 2;
  mask.height = fontSize + 6;
  ink.font = font;
  ink.fillText(text, 1, fontSize);
  const pixels = ink.getImageData(0, 0, mask.width, mask.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i + 3] = pixels.data[i + 3] >= 100 ? 255 : 0;
  }
  ink.putImageData(pixels, 0, 0);
  ink.globalCompositeOperation = 'source-in';
  ink.fillStyle = '#30232b';
  ink.fillRect(0, 0, mask.width, mask.height);

  const stamp = document.createElement('canvas');
  const pad = 3, w = mask.width * 2, h = mask.height * 2;
  stamp.width = w + pad * 2;
  stamp.height = h + pad * 2;
  const brush = stamp.getContext('2d');
  brush.imageSmoothingEnabled = false;
  for (let dy = -pad; dy <= pad; dy++) {
    for (let dx = -pad; dx <= pad; dx++) {
      if (dx * dx + dy * dy <= 10) brush.drawImage(mask, pad + dx, pad + dy, w, h);
    }
  }
  ink.fillStyle = '#fff';
  ink.fillRect(0, 0, mask.width, mask.height);
  brush.drawImage(mask, pad, pad, w, h);
  return stamp;
}

const [startAction, startPurpose] = startHint.split(', ');
const startLettering = [pixelLetters(startAction + ',', 13), pixelLetters(startPurpose, 13)];
const crashLettering = [pixelLetters('Упс!', 18)];

function drawRunSign(ready, now) {
  ctx.imageSmoothingEnabled = false;
  if (ready && !reducedMotion.matches) {
    ctx.globalAlpha = .9 + .1 * Math.cos((now - game.opened) * Math.PI / 800);
  }
  const lines = ready ? startLettering : crashLettering;
  let y = ready ? 21 : 42;
  for (const line of lines) {
    ctx.drawImage(line, Math.round((width - line.width) / 2), y);
    y += line.height - 11;
  }
}

function jump() {
  if (!game || game.returnAt || game.height > 0) return;
  if (game.ready) {
    game.ready = false;
    canvas.setAttribute('aria-label','Перепрыгнуть препятствие');
  }
  game.velocity = 372;
}

const retryScore = room.querySelector('#retry-score');
const walkButton = actions.querySelector('[data-action="walk"]');
const walkTable = document.querySelector('#walk-table');
const scorePrefix = `patrick.walk.${encodeURIComponent(room.dataset.player)}:`;
const pendingScores = new Map();
let saving = false;

function restoreScores() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(scorePrefix)) continue;
      const run = key.slice(scorePrefix.length);
      const value = localStorage.getItem(key);
      if (run && value !== null && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) {
        pendingScores.set(run, Number(value));
      }
    }
  } catch {
    // The game can still retry in this tab when browser storage is unavailable.
  }
}

function updateRanking(html, version) {
  if (Number(version) > Number(walkTable.dataset.version)) {
    walkTable.innerHTML = html;
    walkTable.dataset.version = version;
  }
}

async function saveScores() {
  if (saving || !pendingScores.size) return;
  saving = true;
  walkButton.disabled = true;
  retryScore.hidden = true;
  let message = '';
  try {
    for (const [run, score] of pendingScores) {
      const response = await fetch('/magic/walk/finish', {
        keepalive: true, method: 'POST', headers: {'Content-Type':'application/json','X-CSRF-Token':room.dataset.token},
        body: JSON.stringify({run, score})
      });
      if ([401, 403].includes(response.status)) { location.reload(); return; }
      if (response.ok) {
        updateRanking(await response.text(), response.headers.get('X-Ranking-Version'));
      } else if ([400, 404, 409, 410].includes(response.status)) {
        message = 'Этот результат больше нельзя сохранить. Можно начать новую прогулку.';
      } else {
        throw Error();
      }
      pendingScores.delete(run);
      try { localStorage.removeItem(scorePrefix + run); } catch { /* Storage may be disabled. */ }
    }
    statusLine.textContent = message;
  } catch {
    statusLine.textContent = 'Не удалось сохранить результат прогулки.';
    retryScore.hidden = false;
  } finally {
    saving = false;
    walkButton.disabled = busy || pendingScores.size > 0;
  }
}
retryScore.addEventListener('click', saveScores);
window.addEventListener('online', saveScores);

function finishWalk(now) {
  canvas.setAttribute('aria-label','Упс! Столкновение с препятствием');
  game.returnAt = now + 1500;
  const score = Math.floor(game.distance / walkRules.distancePerPoint);
  pendingScores.set(game.run, score);
  try { localStorage.setItem(scorePrefix + game.run, String(score)); } catch { /* Retry in memory. */ }
  statusLine.textContent = '';
  saveScores();
}

function runFrame(dt, now) {
  if (game.returnAt && now >= game.returnAt) {
    game = null;
    actions.hidden = false;
    canvas.setAttribute('aria-label','Погладить Патрика');
    return;
  }
  if (!game.ready && !game.returnAt) advanceRun(dt);
  drawRun(now);
  if (game.ready || game.returnAt) return;
  if (game.obstacles.some(hitsPatrick)) finishWalk(now);
}

function advanceRun(dt) {
  game.time += dt;
  game.height = Math.max(0, game.height + game.velocity*dt);
  game.velocity = game.height > 0 ? game.velocity - 1550*dt : 0;
  const {initialSpeed, acceleration, maxSpeed = Infinity} = walkRules;
  const accelerating = Math.min(game.time, (maxSpeed - initialSpeed) / acceleration);
  const speed = initialSpeed + acceleration * accelerating;
  const distance = (initialSpeed + speed) / 2 * accelerating + speed * (game.time - accelerating);
  for (const obstacle of game.obstacles) obstacle.x -= distance - game.distance;
  if (game.obstacles[0].x + game.obstacles[0].shape.width < 0) game.obstacles.shift();
  const last = game.obstacles[game.obstacles.length - 1];
  if (last.x <= width) {
    const choices = roadObstacles.filter(shape => shape.minSpeed <= speed);
    const shape = choices[Math.floor(Math.random() * choices.length)];
    // Narrow the time between jumps as the run speeds up.
    const pace = (speed - initialSpeed) / (maxSpeed - initialSpeed);
    const gap = speed * (.78 - .20 * pace + Math.random() * (.34 - .10 * pace));
    game.obstacles.push({x: last.x + last.shape.width + gap, shape});
  }
  game.distance = distance;
}

function drawRun(now) {
  street(game.distance);
  for (const {x, shape} of game.obstacles) {
    for (const [left, top, w, h, color] of shape.parts) rect(x+left, floor-top, w, h, color);
  }
  drawPatrick(78, floor-game.height, game.ready ? 'idle' : game.height ? 'jump' : 'run', game.distance / walkRules.initialSpeed);
  ctx.save();
  ctx.fillStyle = outline;
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.floor(game.distance / walkRules.distancePerPoint)).padStart(5, '0'), width - 12, 22);
  if (game.ready || game.returnAt) drawRunSign(game.ready, now);
  ctx.restore();
}

function frame(now) {
  if (game) runFrame(Math.min((now-lastFrame)/1000, .04), now);
  else if (mood !== 'sleep' || now >= nextSleepFrame) {
    roomScene(now);
    nextSleepFrame = mood === 'sleep' ? now + 100 : 0;
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}

function interact() {
  if (game) return jump();
  petUntil = performance.now()+1100;
}

canvas.addEventListener('pointerdown', event => {
  if (game) return jump();
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX-bounds.left)*width/bounds.width;
  const y = (event.clientY-bounds.top)*height/bounds.height;
  if (hitbox && Math.abs(x-hitbox.x)<46 && y>hitbox.y-(mood === 'sleep' ? 39 : 75) && y<hitbox.y+3) interact();
});
canvas.addEventListener('keydown', event => {
  if (['Space', 'Enter'].includes(event.code)) {
    event.preventDefault();
    if (!event.repeat) interact();
  }
});

const offlineMessage = 'Нет связи с сервером. Попробуй ещё раз.';
async function sync(action) {
  const current = ++revision;
  const options = action ? {
    method: 'POST', headers: {'Content-Type':'application/json','X-CSRF-Token':room.dataset.token},
    body: JSON.stringify({mood: action})
  } : {};
  try {
    const version = walkTable.dataset.version;
    const url = action ? '/magic/patrick' : '/magic/patrick?ranking=' + encodeURIComponent(version);
    const response = await fetch(url, options);
    if ([401, 403].includes(response.status)) { location.reload(); return false; }
    if (!response.ok) throw Error();
    const state = await response.json();
    if (state.player !== room.dataset.player) { location.reload(); return false; }
    if (current !== revision) return false;
    if (statusLine.textContent === offlineMessage) statusLine.textContent = '';
    if (state.table) updateRanking(state.table, state.ranking);
    mood = state.mood;
    sleepButton.textContent = mood === 'sleep' ? 'Разбудить' : 'Уложить спать';
    sleepButton.dataset.action = mood === 'sleep' ? 'idle' : 'sleep';
    changed = performance.now() - state.age*1000;
    return state;
  } catch {
    if (current === revision && !pendingScores.size) statusLine.textContent = offlineMessage;
    return false;
  }
}

actions.addEventListener('click', async event => {
  const action = event.target.closest('button')?.dataset.action;
  if (!action || busy) return;
  busy = true;
  const buttons = actions.querySelectorAll('button');
  buttons.forEach(button => button.disabled = true);
  const state = await sync(action);
  if (state) {
    petUntil = 0;
    if (action === 'walk') {
      game = {ready:true, opened:performance.now(), run:state.run, height:0, velocity:0, time:0, distance:0, obstacles:[{x:width-40, shape:roadObstacles[0]}]};
      actions.hidden = true;
      canvas.setAttribute('aria-label', startHint);
      canvas.focus();
      statusLine.textContent = '';
    } else {
      statusLine.textContent = '';
    }
  }
  buttons.forEach(button => button.disabled = pendingScores.size > 0 && button.dataset.action === 'walk');
  busy = false;
});
async function pollRoom() {
  if (!document.hidden && !busy && !game) await sync();
  setTimeout(pollRoom, 4000);
}
restoreScores();
saveScores();
pollRoom();
requestAnimationFrame(frame);
