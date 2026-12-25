# WeChatGames — Game Prototypes

Сборник быстрых веб/мобайл прототипов (Vite + TypeScript + HTML5 Canvas) с прицелом на WeChat Mini Games, Яндекс Игры и дальнейшее масштабирование в Steam.

## Онлайн-демо (GitHub Pages)
После каждого пуша в `main` хаб прототипов автоматически деплоится сюда:
- **https://keshbel.github.io/WeChatGames/**

## Структура
- `prototypes/` — единый хаб-лаунчер (`index.html`) и 5 прототипов:
  - `flail-arena.html` — **Flail Core** (*Hammerfight × Brotato*, физическая булава на цепи)
  - `pulse-sweep.html` — **Pulse Sweep** (*Nodebuster × SCRAPSCRAP*, 25с арена + дерево навыков)
  - `shard-ricochet.html` — **Shard Ricochet** (*BALL x PIT × Brotato*, арканоид со слиянием шаров)
  - `tile-bastion.html` — **Tile Bastion** (*Drop Duchy × Thronefall*, тетрис-оборона)
  - `deep-bore.html` — **Deep Bore** (*Digging A Hole × Wall World*, extraction-копатель)
- `src/` — ранний прототип **Fever Corridor**
- `rust-to-brass/` — ранний прототип **Rust to Brass**

## Локальный запуск
```bash
cd prototypes
npm install
npm run dev
```
