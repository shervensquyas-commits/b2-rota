# B2 Rota

App de gestão de entregas para a **Bárbara e a Beatriz Amorim**, em Três Lagoas/MS. É um PWA instalável e funciona offline.

> Menos quilómetros. Mais resultados.

## O que faz

- **Entregas.** Cadastro pela foto da etiqueta, que preenche nome, morada, CEP, telefone, produto e rastreio. Lê etiquetas Shopee/SPX, TikTok Shop, Total Express, Amazon e Correios. Também aceita busca de morada ou CEP e importação de CSV.
  - Com internet, a leitura usa IA de visão (`/api/label`).
  - Sem internet, usa OCR no próprio telemóvel (Tesseract).
- **Rota inteligente.** Mapa real (OpenStreetMap / OpenFreeMap) com a ordem mais curta: vizinho mais próximo seguido de 2-opt.
  - Usa distâncias pelas ruas (OSRM) e divide em viagens pela capacidade do carro.
  - Sem internet, faz a estimativa em linha reta × fator de desvio.
- **Navegação.** Cartão da próxima entrega com botões para Waze, Google Maps, ligar e WhatsApp com mensagem pronta. Regista prova por foto ou assinatura e marca "não entregue" com reagendamento.
- **Mapa offline.** Baixa Três Lagoas inteira (tiles vetoriais, fontes e ícones) para o cache.
- **Plano do dia.** Indica quantas entregas cabem e onde começar e terminar, com tempo, km, combustível, viagens e lembretes (véspera, checklist, saída, fim).
- **Vale a pena?** Compara cenários, por exemplo 60 contra 70 entregas, e mostra o resultado por dia, semana e mês, além de quantas entregas cabem em 2h, 4h ou no dia.
- **Financeiro.**
  - Ganhos por fornecedor, combustível pelos km do hodômetro, reserva de manutenção por km, despesas, perdas e contas a pagar (incluindo mensais).
  - Metas, teto de gastos e divisão do lucro entre as irmãs.
  - Relatório mensal para MEI/IR, com exportação em CSV e PDF.
- **Carro.** Modelo 3D (three.js) para marcar danos, checklist diário, manutenções e alerta de revisão por km.
- **B2-Bot.** Assistente que só fala do app. Online usa IA (`/api/assistant`); offline usa a base de perguntas frequentes.
- **Jornada.** Regista km inicial e final, hora de início e fim e pausas.
- **Layout responsivo.** Telemóvel (barra inferior), tablet e computador (menu lateral) e ecrã da central multimédia do carro (paisagem baixa, com botões grandes).

Tudo começa vazio: não há dados de exemplo.

## Arquitetura

| Parte | Tecnologia |
|---|---|
| Interface | React 18 + Vite + TypeScript; CSS próprio com tokens claro/escuro |
| Offline | IndexedDB (Dexie) como fonte local, Service Worker (Workbox via vite-plugin-pwa) |
| Sincronização | Supabase: tabela `records` (jsonb) com fila de envio, puxa por `server_updated_at` e usa Realtime |
| Equipe | `teams` e `team_members` com RLS; a primeira cria a equipe e a outra entra com código de convite |
| Fotos de prova | Supabase Storage, bucket privado `provas/<team_id>/…` |
| Mapa | MapLibre GL + OpenFreeMap (estilo *liberty*) |
| Geocodificação | Photon (autocompletar), Nominatim (moradas) e ViaCEP (CEP) |
| Rotas | OSRM (matriz e geometria) com recurso offline |
| IA | Funções Vercel `api/label.ts` e `api/assistant.ts`, via Vercel AI Gateway (OIDC automático) ou `ANTHROPIC_API_KEY` |

As atualizações não derrubam o app. A nova versão é baixada em segundo plano e só entra quando a pessoa toca em **Atualizar**, por isso nada se perde a meio de uma rota.

## Correr localmente

```bash
npm install
npm run dev
```

Sem `VITE_SUPABASE_*`, o app funciona no modo "só neste aparelho".

## Supabase

1. Aplicar `supabase/schema.sql` no SQL Editor do projeto.
2. Definir `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. A chave publicável já está em `.env.production`.
3. Em Authentication → URL Configuration, pôr o domínio do app em *Site URL*. É para lá que vai o link de recuperação de senha.

## Vercel

- Framework: Vite. Build: `npm run build`. Saída: `dist`.
- IA: ativar o AI Gateway no projeto (usa OIDC, sem chave) **ou** definir `ANTHROPIC_API_KEY`. `AI_MODEL` é opcional.
