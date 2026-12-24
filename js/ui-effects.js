// Small visual effects kept out of main.js so UI code can split cleanly.
const CONFETTI_COLORS = ['#ffe082', '#d9a441', '#81c784', '#64b5f6', '#f48fb1', '#fff8e1'];

export function burstConfetti(container, count = 24) {
  if (!container) return;
  container.replaceChildren();
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    const angle = (i / count) * Math.PI * 2;
    const distance = 34 + (i % 5) * 10;
    piece.style.setProperty('--x', `${Math.cos(angle) * distance}px`);
    piece.style.setProperty('--y', `${Math.sin(angle) * distance - 26}px`);
    piece.style.setProperty('--r', `${(i * 47) % 360}deg`);
    piece.style.setProperty('--delay', `${(i % 6) * 35}ms`);
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    container.append(piece);
  }
  setTimeout(() => container.replaceChildren(), 1700);
}
