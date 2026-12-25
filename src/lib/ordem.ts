// Ordem das paradas. Índice 0 é o ponto de partida (fixo); `m` pode ser assimétrica (mão única).
// Até 15 paradas: conta exata. Acima: busca local com variações em O(1) + "pontapés" locais (ILS).
// Medido em 25/12/2026 com tempos reais de rua de Três Lagoas: ver qa/ordem.test.mjs.

/** Programação dinâmica (Held-Karp): a melhor ordem possível, sem margem. */
function exata(m: number[][], fim: number[]): number[] {
  const k = m.length - 1, S = 1 << k, D = new Float64Array(S * k).fill(Infinity), P = new Int8Array(S * k).fill(-1);
  for (let j = 0; j < k; j++) D[(1 << j) * k + j] = m[0][j + 1];
  for (let s = 1; s < S; s++) for (let j = 0; j < k; j++) {
    const d = D[s * k + j]; if (d === Infinity) continue;
    for (let q = 0; q < k; q++) { if (s & (1 << q)) continue; const t = (s | (1 << q)) * k + q, c = d + m[j + 1][q + 1]; if (c < D[t]) { D[t] = c; P[t] = j; } }
  }
  let b = 0, bc = Infinity; for (let j = 0; j < k; j++) { const c = D[(S - 1) * k + j] + fim[j + 1]; if (c < bc) { bc = c; b = j; } }
  const o: number[] = []; let s = S - 1; while (b >= 0) { o.push(b + 1); const a = P[s * k + b]; s ^= 1 << b; b = a; }
  return [0, ...o.reverse()];
}

export function solveOrder(m: number[][], closed: boolean, budgetMs = 900): number[] {
  const n = m.length; if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const fim = m.map(r => (closed ? r[0] : 0)); if (n <= 16) return exata(m, fim);
  // nó n = chegada (volta ao início, ou livre). Matriz plana para ser rápida no celular.
  const L = n + 1, w = new Float64Array(L * L).fill(1e9); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) w[i * L + j] = m[i][j]; w[i * L + n] = fim[i]; }
  const c = (a: number, b: number) => w[a * L + b];
  const F = new Float64Array(L), B = new Float64Array(L), pos = new Int32Array(L); let p = new Int32Array(L);
  // só interessa ligar cada parada às vizinhas mais próximas (e à chegada)
  const K = Math.min(9, n - 1), perto = (f: (y: number) => number, x: number, de: number, ate: number) => { const v: number[] = []; for (let y = de; y <= ate; y++) if (y !== x) v.push(y); return v.sort((a, b) => f(a) - f(b)).slice(0, K); };
  const sai = Array.from({ length: L }, (_, x) => { if (x === n) return []; const v = perto(y => c(x, y), x, 1, n); if (!v.includes(n)) v.push(n); return v; }), entra = Array.from({ length: L }, (_, x) => (x === 0 ? [] : perto(y => c(y, x), x, 0, n - 1)));
  /** Refaz as somas da posição `i` até à `k` (o resto só desloca, por isso segue até ao fim). */
  const conta = (i = 0) => { if (i < 1) { F[0] = B[0] = 0; pos[p[0]] = 0; i = 1; } for (; i <= n; i++) { F[i] = F[i - 1] + c(p[i - 1], p[i]); B[i] = B[i - 1] + (i < n ? c(p[i], p[i - 1]) : 0); pos[p[i]] = i; } return F[n]; };
  const inverte = (i: number, k: number) => { while (i < k) { const t = p[i]; p[i] = p[k]; p[k] = t; i++; k--; } };
  const EPS = 1e-9; const fila: number[] = [], dentro = new Uint8Array(L); let best = 0, bt = 0, b1 = 0, b2 = 0, b3 = 0;
  const suja = (i: number) => { if (i < 0 || i > n) return; const x = p[i]; if (!dentro[x]) { dentro[x] = 1; fila.push(x); } };
  // 2-opt: inverte p[i..k]
  const inv = (i: number, k: number) => { if (i < 1 || k >= n || i >= k) return; const a = p[i - 1], b = p[i], e = p[k], g = p[k + 1], d = c(a, e) + (B[k] - B[i]) + c(b, g) - c(a, b) - (F[k] - F[i]) - c(e, g); if (d < best) { best = d; bt = 1; b1 = i; b2 = k; } };
  // or-opt: leva p[i..k] para entre p[j] e p[j+1], direito ou invertido
  const leva = (i: number, k: number, j: number) => {
    if (i < 1 || k >= n || j < 0 || j >= n || (j >= i - 1 && j <= k)) return;
    const a = p[j], b = p[j + 1], x = p[i], y = p[k], base = c(p[i - 1], p[k + 1]) - c(p[i - 1], x) - c(y, p[k + 1]) - c(a, b);
    const d = base + c(a, x) + c(y, b); if (d < best) { best = d; bt = 2; b1 = i; b2 = k; b3 = j; }
    if (i < k) { const e = base + c(a, y) + (B[k] - B[i]) - (F[k] - F[i]) + c(x, b); if (e < best) { best = e; bt = 3; b1 = i; b2 = k; b3 = j; } }
  };
  /** Só revê as paradas "sujas" (perto do que mudou), até não haver melhoria. */
  const local = () => {
    let custo = F[n];
    while (fila.length) {
      const x = fila.pop()!; dentro[x] = 0; const at = pos[x]; best = -EPS; bt = 0;
      for (const y of sai[x]) { const q = pos[y]; inv(at + 1, q); inv(at, q - 1); for (let t = 0; t < 4; t++) { leva(q, q + t, at); if (t) leva(q - t, q, at); leva(at - t, at, q - 1); if (t) leva(at, at + t, q - 1); } }
      for (const y of entra[x]) { const q = pos[y]; inv(q + 1, at); inv(q, at - 1); for (let t = 0; t < 4; t++) { leva(at, at + t, q); if (t) leva(at - t, at, q); leva(q - t, q, at - 1); if (t) leva(q, q + t, at - 1); } }
      if (!bt) continue;
      if (bt === 1) { inverte(b1, b2); custo = conta(b1); suja(b1 - 1); suja(b1); suja(b2); suja(b2 + 1); }
      else { // troca o trecho com o que está entre ele e o destino (três inversões, sem criar listas)
        const z = b2 - b1 + 1, frente = b3 > b2, i = frente ? b1 : b3 + 1, k = frente ? b3 : b2; inverte(i, k);
        if (frente) { inverte(i, k - z); if (bt === 2) inverte(k - z + 1, k); } else { inverte(i + z, k); if (bt === 2) inverte(i, i + z - 1); }
        custo = conta(i); suja(i - 1); suja(i); suja(k); suja(k + 1); const meio = frente ? k - z : i + z - 1; suja(meio); suja(meio + 1);
      }
      suja(pos[x]);
    }
    return custo;
  };
  // partidas: vizinho mais próximo e inserção mais barata
  const viz = () => { const o = [0], v = new Uint8Array(n); v[0] = 1; for (let k = 1; k < n; k++) { const a = o[k - 1]; let b = -1; for (let j = 1; j < n; j++) if (!v[j] && (b < 0 || c(a, j) < c(a, b))) b = j; v[b] = 1; o.push(b); } o.push(n); return o; };
  const ins = () => { const o = [0, n], falta = new Set(Array.from({ length: n - 1 }, (_, i) => i + 1)); while (falta.size) { let bj = 0, bi = 0, bd = Infinity; for (const j of falta) for (let i = 1; i < o.length; i++) { const d = c(o[i - 1], j) + c(j, o[i]) - c(o[i - 1], o[i]); if (d < bd) { bd = d; bj = j; bi = i; } } o.splice(bi, 0, bj); falta.delete(bj); } return o; };
  const t0 = Date.now(); let bestP = new Int32Array(L), bestC = Infinity, curC = Infinity; const cur = new Int32Array(L);
  for (const f of [viz, ins]) { p.set(f()); conta(); for (let i = 0; i <= n; i++) suja(i); const q = local(); if (q < bestC) { bestC = q; bestP.set(p); } }
  // semente fixa e nº fixo de tentativas: o mesmo pedido dá sempre a mesma rota (o relógio é só um travão)
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); const M = Math.min(30, Math.floor(n / 3)), acabou = () => Date.now() - t0 > budgetMs;
  // Várias rodadas: a 1ª parte da melhor ordem; as outras, de ordens baralhadas, para não ficar presa numa "quase boa".
  const RODADAS = n <= 30 ? 10 : 6, TOT = (n <= 45 ? 90 : 140) * n;
  for (let ro = 0; ro < RODADAS && !acabou(); ro++) {
    if (ro % 3 === 0) p.set(bestP); else { p.set(bestP); for (let i = n - 1; i > 1; i--) { const k = ro % 3 === 1 ? 1 + Math.floor(rnd() * i) : Math.max(1, i - Math.floor(rnd() * 6)), x = p[i]; p[i] = p[k]; p[k] = x; } }
    conta(); for (let i = 0; i <= n; i++) suja(i); curC = local(); cur.set(p); let rP = new Int32Array(cur), rC = curC;
    const T0 = ro % 3 === 0 ? .004 : .009;
    for (let it = 1; it <= TOT; it++) {
      if ((it & 31) === 0 && acabou()) break;
      // troca dois trechos vizinhos (double-bridge); de vez em quando, trechos longos
      const lim = it % 7 ? M : Math.floor(n / 2), l1 = 1 + Math.floor(rnd() * lim), l2 = 1 + Math.floor(rnd() * lim); if (l1 + l2 > n - 1) continue; const a = 1 + Math.floor(rnd() * (n - l1 - l2)), k = a + l1 + l2 - 1;
      p.set(cur); inverte(a, k); inverte(a, a + l2 - 1); inverte(a + l2, k); conta(); suja(a - 1); suja(a); suja(a + l2 - 1); suja(a + l2); suja(k); suja(k + 1);
      const q = local();
      if (q < curC + rC * T0 * (1 - it / TOT)) { cur.set(p); curC = q; }
      if (q < rC - EPS) { rC = q; rP.set(p); } else if (it % (25 * n) === 0) { cur.set(rP); curC = rC; }
    }
    if (rC < bestC - EPS) { bestC = rC; bestP.set(rP); }
  }
  return Array.from(bestP.subarray(0, n));
}
