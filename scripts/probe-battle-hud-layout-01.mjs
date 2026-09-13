// Supervisor-owned: page.evaluate(probeBattleHud, { limits, expectedCards }).
// Observe a real production page in NORMAL HUD state. No state or DOM mutation.
export function probeBattleHud({ limits, expectedCards }) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const rect = (node) => {
    const r = node.getBoundingClientRect();
    return { x:r.x, y:r.y, width:r.width, height:r.height, right:r.right, bottom:r.bottom };
  };
  const visible = (node) => node && node.getBoundingClientRect().width > 0 && getComputedStyle(node).visibility !== "hidden";
  const inside = (r) => r.x >= 0 && r.y >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5;
  const overlap = (a,b) => Math.min(a.right,b.right) - Math.max(a.x,b.x) > .5 && Math.min(a.bottom,b.bottom) - Math.max(a.y,b.y) > .5;
  const cards = [...document.querySelectorAll(".battle-ui-slot-card")].filter(visible);
  const strip = document.querySelector(".battle-ui-slots");
  const buttons = [...document.querySelectorAll(".battle-ui-draw-entry button, .battle-ui-lingji > button")].filter(visible);
  check(cards.length === expectedCards, "Unexpected card count");
  check(buttons.length === 2, "Missing primary control");
  check(!visible(document.querySelector(".battle-ui-menu")) && !visible(document.querySelector(".battle-ui-draw-overlay")), "Probe requires normal HUD state");
  const portrait = innerHeight > innerWidth && innerWidth <= 640;
  const cardRects = cards.map(rect);
  for (const [i,r] of cardRects.entries()) {
    check(inside(r), "Card outside viewport " + i);
    if (portrait) {
      check(r.height <= limits.maxCardHeight, "Card too tall " + i);
      check(r.height / r.width >= limits.minCardHeightWidthRatio, "Card lost vertical proportion " + i);
    }
    check(cards[i].scrollWidth <= cards[i].clientWidth + 1 && cards[i].scrollHeight <= cards[i].clientHeight + 1, "Card text overflow " + i);
  }
  const controls = buttons.map((button) => {
    const r = rect(button), hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
    check(inside(r), "Control outside viewport");
    check(r.width >= limits.minControlHitSize && r.height >= limits.minControlHitSize, "Control hitbox too small");
    check(hit === button || button.contains(hit), "Control center occluded");
    return { ...r, disabled:button.disabled, text:button.textContent, accessibleName:button.getAttribute("aria-label") };
  });
  const lingji = document.querySelector(".battle-ui-lingji > button");
  if (visible(lingji)) {
    const r = rect(lingji);
    check(r.width <= limits.maxLingjiSize && r.height <= limits.maxLingjiSize, "Lingji oversized");
  }
  const dots = [...document.querySelectorAll(".battle-ui-lingji-dots > span")].map(rect);
  for(const r of dots) check(r.width <= limits.maxDotsDiameter && r.height <= limits.maxDotsDiameter,"Lingji dot oversized");
  const top = [...document.querySelectorAll(".battle-ui-intel,.infinite-run-session")].filter(visible).map(rect);
  const topAreaRatio = top.reduce((sum,r)=>sum+r.width*r.height,0)/(innerWidth*innerHeight);
  check(topAreaRatio <= limits.maxTopHudAreaRatio, "Top HUD oversized");
  const normalRects = [...cardRects,...controls,...top];
  for(let i=0;i<normalRects.length;i++)for(let j=i+1;j<normalRects.length;j++)check(!overlap(normalRects[i],normalRects[j]),"Normal HUD overlap "+i+"/"+j);
  if(portrait && strip && controls.length===2) {
    const r=rect(strip);
    check(r.width <= limits.maxThreeCardWidth,"Strip oversized");
    check(Math.min(...controls.map(c=>c.y))-r.bottom >= limits.minCardActionGap-.5,"Cards/actions gap too small");
  }
  const canvas=document.querySelector("#game-canvas"), gl=canvas?.getContext("webgl2");
  check(!!gl,"WebGL2 unavailable");
  const ext=gl?.getExtension("WEBGL_debug_renderer_info");
  const renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
  check(!/swiftshader|llvmpipe|softpipe/i.test(renderer??""),"Software renderer");
  return {pass:failures.length===0,failures,viewport:[innerWidth,innerHeight],cards:cardRects,controls,dots,topAreaRatio,renderer,projectedBattlefieldOcclusion:"SEPARATE_PIXEL_AND_PROJECTION_REVIEW_REQUIRED"};
}
